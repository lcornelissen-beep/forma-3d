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

describe('assistant tools', () => {
  it('describes every tool with an object schema', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(['update_feature', 'add_features', 'delete_features', 'set_variable', 'run_command']);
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
          create: async (body: { messages: BetaMessageParam[]; model: string; fallbacks: unknown; output_config: unknown }) => {
            expect(body.model).toBe('claude-opus-5-5');
            expect(body.fallbacks).toBe('default');
            expect(body.output_config).toEqual({ effort: 'medium' });
            calls.push({ messages: structuredClone(body.messages) });
            return replies.shift();
          },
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

  it('reports a refusal', async () => {
    const client = { beta: { messages: { create: async () => ({ stop_reason: 'refusal', content: [] }) } } } as unknown as Anthropic;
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
