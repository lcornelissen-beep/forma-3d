import { describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { applyTool, runTurn, stateText, TOOLS, type ChatEntry } from './assistant';
import { emptyDocument, type FormaDocument } from '../core/model';

function house(): FormaDocument {
  const doc = emptyDocument('Test');
  doc.features = [
    { id: 'w1', type: 'wall', name: 'Wand 1', points: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }], closed: true, thickness: 0.3, height: 2.75, justify: 'left' },
    { id: 'o1', type: 'opening', name: 'Fenster 1', target: 'w1', kind: 'window', segment: 0, offset: 3, width: 1, height: 1.2, sill: 0.9 },
  ];
  return doc;
}

/** The app streams answers: wraps a fake `create` into the stream interface (text events are not needed here). */
function streamOf<B>(create: (body: B) => Promise<unknown> | unknown) {
  return (body: B) => {
    const reply = Promise.resolve(create(body));
    const s = { on: () => s, finalMessage: () => reply };
    return s;
  };
}

describe('assistant tools', () => {
  it('describes every tool with an object schema', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(['update_feature', 'add_features', 'delete_features', 'set_variable', 'define_parts', 'strength_check', 'build_machine', 'add_components', 'set_joint', 'set_sequence', 'show_plan', 'ask_choice', 'read_knowledge', 'set_simulation', 'add_standard_part', 'run_command']);
    for (const t of TOOLS) expect(t.input_schema.type).toBe('object');
  });

  it('changes a field and keeps everything else', () => {
    const out = applyTool(house(), 'update_feature', { id: 'o1', changes: { width: 1.2, type: 'door', id: 'x' } });
    expect(out.isError).toBe(false);
    const o = out.doc!.features.find((f) => f.id === 'o1')!;
    expect(o).toMatchObject({ type: 'opening', kind: 'window', width: 1.2, height: 1.2 });
    expect(out.result).toContain('without new errors');
    expect(out.select).toEqual(['o1']);
  });

  it('rejects an invalid change and unknown ids', () => {
    expect(applyTool(house(), 'update_feature', { id: 'o1', changes: { kind: 'hatch' } }).isError).toBe(true);
    expect(applyTool(house(), 'update_feature', { id: 'nope', changes: {} }).isError).toBe(true);
    expect(applyTool(house(), 'update_feature', { id: 'o1', changes: 'width=2' }).isError).toBe(true);
  });

  it('drops the formula of a field that is set directly', () => {
    const doc = house();
    doc.variables = [{ id: 'v', name: 'fb', expr: '1', unit: 'm' }];
    (doc.features[1] as { params?: unknown }).params = { width: { expr: 'fb', unit: 'm' } };
    const out = applyTool(doc, 'update_feature', { id: 'o1', changes: { width: 1.5 } });
    expect(out.doc!.features[1]).not.toHaveProperty('params');
    expect((out.doc!.features[1] as { width: number }).width).toBe(1.5);
  });

  it('adds a sketch and its push/pull in one call', () => {
    const out = applyTool(emptyDocument(), 'add_features', {
      features: [
        { id: 'r1', type: 'rect', name: 'Platte', x: 0, y: 0, w: 0.2, h: 0.1 },
        { id: 'p1', type: 'pushpull', name: 'Platte hoch', target: 'r1', distance: 0.01 },
      ],
    });
    expect(out.isError).toBe(false);
    expect(out.doc!.features.map((f) => f.id)).toEqual(['r1', 'p1']);
    expect(out.summary).toBe('Platte, Platte hoch');
  });

  it('gives missing ids a fresh one and refuses duplicates and dangling references', () => {
    const ok = applyTool(emptyDocument(), 'add_features', { features: [{ type: 'circle', name: 'K', cx: 0, cy: 0, r: 1 }] });
    expect(ok.doc!.features[0].id).toMatch(/^circle_/);
    expect(applyTool(house(), 'add_features', { features: [{ id: 'w1', type: 'circle', name: 'K', cx: 0, cy: 0, r: 1 }] }).isError).toBe(true);
    expect(applyTool(house(), 'add_features', { features: [{ id: 'p', type: 'pushpull', name: 'P', target: 'ghost', distance: 1 }] }).isError).toBe(true);
    expect(applyTool(house(), 'add_features', { features: [{ id: 'p', type: 'rect', name: 'R' }] }).isError).toBe(true);
  });

  it('deletes with dependents', () => {
    const out = applyTool(house(), 'delete_features', { ids: ['w1'] });
    expect(out.doc!.features).toEqual([]);
    expect(out.summary).toBe('Wand 1, Fenster 1');
  });

  it('sets variables and updates linked fields', () => {
    const doc = house();
    (doc.features[1] as { params?: unknown }).params = { width: { expr: 'fb * 2', unit: 'm' } };
    const out = applyTool(doc, 'set_variable', { name: 'fb', expr: '70', unit: 'cm' });
    expect(out.isError).toBe(false);
    expect((out.doc!.features[1] as { width: number }).width).toBeCloseTo(1.4);
    expect(applyTool(doc, 'set_variable', { name: '1x', expr: '1', unit: 'm' }).isError).toBe(true);
    expect(applyTool(doc, 'set_variable', { name: 'a', expr: 'zz +', unit: 'm' }).isError).toBe(true);
  });

  it('only runs allowed commands', () => {
    expect(applyTool(house(), 'run_command', { id: 'view.iso' })).toMatchObject({ command: 'view.iso', isError: false });
    expect(applyTool(house(), 'run_command', { id: 'open' }).isError).toBe(true);
    expect(applyTool(house(), 'nonsense', {}).isError).toBe(true);
  });

  it('puts model, unit, selection and errors into the state text', () => {
    const doc = house();
    doc.features.push({ id: 'pp', type: 'pushpull', name: 'P', target: 'ghost', distance: 1 });
    const s = stateText({ doc, selection: ['o1'], workspace: 'arch', displayUnit: 'cm', lang: 'de', kernelErrors: {} });
    expect(s).toContain('display unit: cm');
    expect(s).toContain('selected: o1');
    expect(s).toContain('pp: missing-target');
    expect(s).toContain('"Fenster 1"');
  });
});

function plates(): FormaDocument {
  const out = applyTool(emptyDocument(), 'add_features', {
    features: [
      { id: 'r1', type: 'rect', name: 'Grundplatte', x: 0, y: 0, w: 0.2, h: 0.1 },
      { id: 'p1', type: 'pushpull', name: 'Grundplatte', target: 'r1', distance: 0.01 },
      { id: 'r2', type: 'rect', name: 'Steg', x: 0, y: 0.04, w: 0.2, h: 0.01, elevation: 0.01 },
      { id: 'p2', type: 'pushpull', name: 'Steg', target: 'r2', distance: 0.1 },
    ],
  });
  return out.doc!;
}

describe('constructor tools', () => {
  it('groups bodies into named parts, sets materials and leaves the names to mouse-over', () => {
    const out = applyTool(plates(), 'define_parts', {
      parts: [
        { name: 'Grundplatte', bodies: ['p1'], material: 'steel' },
        { name: 'Steg', bodies: ['p2'], qty: 2, material: 'aluminium' },
      ],
    });
    expect(out.isError).toBe(false);
    expect(out.labels).toBe(false);
    expect(out.doc!.parts!.map((p) => [p.name, p.bodies, p.qty])).toEqual([['Grundplatte', ['p1'], undefined], ['Steg', ['p2'], 2]]);
    expect(out.doc!.features.find((f) => f.id === 'p2')).toMatchObject({ material: 'aluminium' });
    expect(out.result).toContain('Defined 2 parts');
    // a part with the same name keeps its id and placement
    const moved = { ...out.doc!, parts: out.doc!.parts!.map((p) => (p.name === 'Steg' ? { ...p, move: [0.1, 0, 0] as [number, number, number] } : p)) };
    const again = applyTool(moved, 'define_parts', { parts: [{ name: 'Steg', bodies: ['p2'] }], show_labels: false });
    expect(again.doc!.parts![0]).toMatchObject({ id: out.doc!.parts![1].id, move: [0.1, 0, 0] });
    expect(again.labels).toBe(false);
  });

  it('refuses sketches, unknown bodies, a body in two parts and unknown materials', () => {
    expect(applyTool(plates(), 'define_parts', { parts: [{ name: 'A', bodies: ['r1'] }] }).result).toContain('not a body');
    expect(applyTool(plates(), 'define_parts', { parts: [{ name: 'A', bodies: ['p1'] }, { name: 'B', bodies: ['p1'] }] }).result).toContain('two parts');
    expect(applyTool(plates(), 'define_parts', { parts: [{ name: 'A', bodies: ['p1'], material: 'unobtainium' }] }).isError).toBe(true);
    expect(applyTool(plates(), 'define_parts', { parts: [] }).isError).toBe(true);
  });

  it('lets labels be switched by command', () => {
    expect(applyTool(plates(), 'run_command', { id: 'labels' }).command).toBe('labels');
  });
});

describe('assistant turn', () => {
  it('runs tools, sends results back and ends with the answer', async () => {
    let doc = house();
    const calls: { messages: BetaMessageParam[] }[] = [];
    const replies = [
      { stop_reason: 'tool_use', content: [{ type: 'text', text: 'Ich mache das Fenster breiter.' }, { type: 'tool_use', id: 't1', name: 'update_feature', input: { id: 'o1', changes: { width: 1.2 } } }] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Fertig: Fenster 1 ist jetzt 120 cm breit.' }] },
    ];
    const client = {
      beta: {
        messages: {
          stream: streamOf(async (body: { messages: BetaMessageParam[]; model: string; fallbacks: unknown; output_config: unknown }) => {
            expect(body.model).toBe('claude-opus-5-5');
            expect(body.fallbacks).toBe('default');
            expect(body.output_config).toEqual({ effort: 'medium' });
            calls.push({ messages: structuredClone(body.messages) });
            return replies.shift();
          }),
        },
      },
    } as unknown as Anthropic;
    const out: ChatEntry[] = [];
    const commits: string[][] = [];
    const history: BetaMessageParam[] = [];
    await runTurn(client, history, 'Mach das Fenster 20 cm breiter', {
      snapshot: () => ({ doc, selection: [], workspace: 'arch', displayUnit: 'cm', lang: 'de', kernelErrors: {} }),
      commit: (d, sel) => {
        doc = d;
        commits.push(sel ?? []);
      },
      runCommand: () => {},
      emit: (e) => out.push(e),
    });
    expect((doc.features[1] as { width: number }).width).toBe(1.2);
    expect(commits).toEqual([['o1']]);
    expect(out.map((e) => e.role)).toEqual(['assistant', 'action', 'assistant']);
    expect(calls).toHaveLength(2);
    const second = calls[1].messages;
    expect(second[1].role).toBe('assistant');
    expect(second[2]).toMatchObject({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1' }] });
    // the conversation is kept for the next turn
    expect(history).toHaveLength(4);
  });

  it('sends the expert knowledge as a cached second system block', async () => {
    let system: { text: string; cache_control?: unknown }[] = [];
    const client = {
      beta: {
        messages: {
          stream: streamOf(async (body: { system: typeof system }) => {
            system = body.system;
            return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] };
          }),
        },
      },
    } as unknown as Anthropic;
    await runTurn(client, [], 'x', {
      snapshot: () => ({ doc: house(), selection: [], workspace: 'arch', displayUnit: 'cm', lang: 'de', kernelErrors: {} }),
      commit: () => {},
      runCommand: () => {},
      emit: () => {},
    });
    expect(system).toHaveLength(2);
    expect(system[0].cache_control).toBeUndefined();
    expect(system[1].cache_control).toEqual({ type: 'ephemeral' });
    for (const term of ['first-angle', 'DIN 1356', 'Rohbaumaße', 'Kehlbalkendach', 'Regeldachneigung', 'ISO 4762', 'constructor mode', 'EN ISO 12100', 'EN ISO 13857', '2023/1230', 'Slitter rewinder', 'L10', 'Reading any technical drawing', 'ISO 7519', 'ISO 2553', 'ISO 21920', 'Holzliste', 'Lauflinie', 'Dachaufsicht', 'inspection balloons', 'Modelling recipes in FORMA', 'PCD', 'read_knowledge moulds_cnc', 'read_knowledge'])
      expect(system.map((b) => b.text).join('\n')).toContain(term);
    // the deep chapters come from the library on demand
    const lib = applyTool(house(), 'read_knowledge', { topic: 'moulds_cnc' }).result;
    for (const term of ['Mould making for plastic casting', 'Abdrückschrauben', 'poka-yoke', 'gun drilling', 'tapered end mill']) expect(lib).toContain(term);
  });

  it('runs the strength check through the app and reports its numbers', async () => {
    const doc = plates();
    const replies = [
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'strength_check', input: { body: 'p2', fixed: ['bottom'], load_side: 'top', force_n: 490, direction: 'down' } }] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sicherheit 4,2.' }] },
    ];
    const sent: BetaMessageParam[][] = [];
    const client = { beta: { messages: { stream: streamOf(async (b: { messages: BetaMessageParam[] }) => (sent.push(structuredClone(b.messages)), replies.shift())) } } } as unknown as Anthropic;
    const asked: Record<string, unknown>[] = [];
    const after: string[] = [];
    const out: ChatEntry[] = [];
    await runTurn(client, [], 'Prüfe den Steg', {
      snapshot: () => ({ doc, selection: [], workspace: 'model', displayUnit: 'mm', lang: 'de', kernelErrors: {} }),
      commit: () => {},
      runCommand: () => {},
      strengthCheck: async (input) => {
        asked.push(input);
        return { summary: 'Steg: 12 MPa, S = 4.2', result: 'Steg: max 12 MPa von Mises, safety 4.20', isError: false };
      },
      afterTool: (name) => after.push(name),
      emit: (e) => out.push(e),
    });
    expect(asked).toEqual([{ body: 'p2', fixed: ['bottom'], load_side: 'top', force_n: 490, direction: 'down' }]);
    expect(after).toEqual(['strength_check']);
    expect(JSON.stringify(sent[1][2])).toContain('safety 4.20');
    expect(out.find((e) => e.role === 'action')).toMatchObject({ tool: 'strength_check', ok: true });
  });

  it('reports a refusal', async () => {
    const client = { beta: { messages: { stream: streamOf(async () => ({ stop_reason: 'refusal', content: [] })) } } } as unknown as Anthropic;
    const out: ChatEntry[] = [];
    await runTurn(client, [], 'x', {
      snapshot: () => ({ doc: house(), selection: [], workspace: 'model', displayUnit: 'mm', lang: 'de', kernelErrors: {} }),
      commit: () => {},
      runCommand: () => {},
      emit: (e) => out.push(e),
    });
    expect(out).toEqual([{ role: 'error', text: 'refusal' }]);
  });
});

describe('machine designer tools', () => {
  it('builds a machine with notes, then sets a joint and a sequence', () => {
    const empty = { ...house(), features: [] };
    const out = applyTool(empty, 'build_machine', { template: 'slitter_rewinder', slit_width_mm: 25, speed_m_min: 300 }, 'de');
    expect(out.isError).toBe(false);
    expect(out.notes!.join(' ')).toMatch(/Bahnen à 25 mm/);
    expect(out.result).toMatch(/Sequence cycle/);
    const doc = out.doc!;
    expect(doc.parts!.every((p) => p.fixed)).toBe(true);
    const j = applyTool(doc, 'set_joint', { part: 'Schaltschrank', kind: 'slider', origin: [0, 0, 0], axis: [1, 0, 0], stroke: 0.2, period_s: 2, fixed: false }, 'de');
    expect(j.isError).toBe(false);
    const cab = j.doc!.parts!.find((p) => p.name.startsWith('Schaltschrank'))!;
    expect(cab.joint).toMatchObject({ kind: 'slider', drive: { mode: 'stroke', amp: 0.2, period: 2 } });
    expect(cab.fixed).toBeUndefined();
    const seq = applyTool(j.doc!, 'set_sequence', { steps: [{ name: 'Tür auf', start: 0, duration: 3, parts: ['Schaltschrank'] }] }, 'de');
    expect(seq.isError).toBe(false);
    expect(seq.doc!.motionSteps).toHaveLength(1);
    expect(applyTool(j.doc!, 'set_sequence', { steps: [{ name: 'x', start: 0, duration: 1, parts: ['gibt es nicht'] }] }).isError).toBe(true);
  });

  it('shows a plan and a question with answers to click', () => {
    const plan = applyTool(house(), 'show_plan', { title: 'Klebeband', steps: [{ text: 'Lastenheft', state: 'done' }, { text: 'Layout', state: 'doing' }] });
    expect(plan.plan).toEqual({ title: 'Klebeband', steps: [{ text: 'Lastenheft', state: 'done' }, { text: 'Layout', state: 'doing' }] });
    const q = applyTool(house(), 'ask_choice', { question: 'Wie viele Rollen pro Stunde?', options: ['1000', '3000'], recommended: 1 });
    expect(q.choice).toEqual({ question: 'Wie viele Rollen pro Stunde?', options: ['1000', '3000'], recommended: 1 });
    expect(applyTool(house(), 'ask_choice', { question: 'x', options: ['nur eine'] }).isError).toBe(true);
  });

  it('reads a chapter of the expert library and names the topics for an unknown one', () => {
    const r = applyTool(house(), 'read_knowledge', { topic: 'electrical' });
    expect(r.isError).toBe(false);
    expect(r.result).toContain('EN 60204-1');
    expect(r.result).toContain('STO');
    const bad = applyTool(house(), 'read_knowledge', { topic: 'astrology' });
    expect(bad.isError).toBe(true);
    expect(bad.result).toContain('web_handling');
  });

  it('simulates a web line and a material flow, stores both and opens the panel', () => {
    const web = {
      material: 'pet', thickness: 50, width: 1000, speed: 200,
      elements: [
        { kind: 'unwind', name: 'Abwickler', diameter: 800, tension: 1000, span: 1 },
        { kind: 'idler', name: 'Leitwalze', diameter: 100, wrap: 90, span: 1 },
        { kind: 'nip', name: 'Zugwerk', diameter: 200, wrap: 180, draw: 0.2, span: 2 },
        { kind: 'winder', name: 'Aufwickler', diameter: 160, tension: 900, taper: 30 },
      ],
    };
    const w = applyTool(house(), 'set_simulation', { web }, 'de');
    expect(w.isError).toBe(false);
    expect(w.command).toBe('webTension');
    expect(w.doc!.web!.elements).toHaveLength(4);
    expect(w.result).toContain('Spans');
    const flow = { product: 'Spender', unit: 'Stk', hours: 8, demand: 1500, stations: [
      { kind: 'source', name: 'Blech', cycle: 0 },
      { kind: 'process', name: 'Laser', cycle: 8, buffer: 10 },
      { kind: 'process', name: 'Kanten', cycle: 20, buffer: 10 },
      { kind: 'assembly', name: 'Montage', cycle: 15 },
      { kind: 'sink', name: 'Versand', cycle: 0 },
    ] };
    const f = applyTool(w.doc!, 'set_simulation', { flow }, 'de');
    expect(f.isError).toBe(false);
    expect(f.command).toBe('flowSim');
    expect(f.doc!.web).toBeDefined();
    expect(f.result).toContain('Kanten [BOTTLENECK]');
    expect(f.result).toContain('demand NOT met');
    expect(applyTool(house(), 'set_simulation', {}).isError).toBe(true);
    expect(applyTool(house(), 'set_simulation', { web: { material: 'gold' } }).isError).toBe(true);
  });

  it('inserts standard parts from the library by id or words, with sizes snapped to the catalogue', () => {
    const a = applyTool(house(), 'add_standard_part', { item: 'iso4762', size: 'M8', params: { l: 33 }, at: [1, 2], lift: 0.1, qty: 4 }, 'de');
    expect(a.isError).toBe(false);
    const part = a.doc!.parts!.at(-1)!;
    expect(part.name).toBe('Zylinderschraube mit Innensechskant ISO 4762 – M8 × 35');
    expect(part.qty).toBe(4);
    expect(part.move).toEqual([0, 0.1, 0]);
    expect(a.result).toContain('head ⌀ 13 mm');
    const b = applyTool(house(), 'add_standard_part', { item: 'Rillenkugellager 6205' }, 'de');
    expect(b.isError).toBe(false);
    expect(b.doc!.parts!.at(-1)!.name).toContain('6205');
    expect(applyTool(house(), 'add_standard_part', { item: 'iso4762', size: 'M7' }).isError).toBe(true);
    expect(applyTool(house(), 'read_knowledge', { topic: 'standard_parts' }).result).toContain('iso15-62');
  });
});
