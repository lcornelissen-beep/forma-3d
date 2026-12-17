import { describe, expect, it } from 'vitest';
import { EXAMPLE_MACROS, runMacro } from './macro';
import { emptyDocument } from './model';
import { rebuild } from './rebuild';

describe('macros', () => {
  it('builds a block in mm and names the steps', () => {
    const r = runMacro(emptyDocument(), `const b = forma.box(200, 80, 10, { x: 5, z: 20, name: 'Platte' }); forma.log('id', b);`);
    expect(r.error).toBeUndefined();
    expect(r.changes).toBe(2);
    const [s, p] = r.doc.features;
    expect(s).toMatchObject({ type: 'rect', name: 'Rechteck 1', x: 0.005, w: 0.2, h: 0.08, elevation: 0.02 });
    expect(p).toMatchObject({ type: 'pushpull', name: 'Platte', target: s.id, distance: 0.01 });
    expect(r.logs[0]).toBe(`id ${p.id}`);
  });

  it('keeps the original document untouched and stops at the first error', () => {
    const doc = emptyDocument();
    const r = runMacro(doc, `forma.box(10, 10, 10);\nforma.box(-1, 10, 10);\nforma.box(5, 5, 5);`);
    expect(doc.features).toHaveLength(0);
    expect(r.error).toMatch(/größer als 0/);
    expect(r.doc.features).toHaveLength(2);
  });

  it('reports the line of a script error', () => {
    const r = runMacro(emptyDocument(), `forma.box(10, 10, 10);\n\nundefinedThing();`);
    expect(r.error).toMatch(/undefinedThing/);
    expect(r.line).toBe(3);
  });

  it('finds steps by name, changes and removes them', () => {
    const r = runMacro(
      emptyDocument(),
      `const b = forma.box(10, 10, 10, { name: 'A' });
       forma.update(forma.find('A'), { distance: 0.05 });
       const c = forma.cylinder(2, 10);
       forma.remove(c);
       forma.log(forma.get('A').distance, forma.features().length);`,
    );
    expect(r.error).toBeUndefined();
    expect(r.logs).toEqual(['0.05 3']); // the circle sketch stays
  });

  it('rejects invalid raw steps and unknown targets', () => {
    expect(runMacro(emptyDocument(), `forma.add({ type: 'rect', x: 0 })`).error).toMatch(/nicht gültig/);
    expect(runMacro(emptyDocument(), `forma.fillet('nope', 2)`).error).toMatch(/nicht gefunden/);
    expect(runMacro(emptyDocument(), `const s = forma.rect(10, 10); forma.shell(s, 1)`).error).toMatch(/kein Körper/);
  });

  it('sets variables', () => {
    const r = runMacro(emptyDocument(), `forma.variable('breite', 800); forma.variable('tiefe', 'breite / 2', 'mm');`);
    expect(r.doc.variables?.map((v) => `${v.name}=${v.expr}`)).toEqual(['breite=800', 'tiefe=breite / 2']);
    expect(runMacro(emptyDocument(), `forma.variable('x', 'nix + 1')`).error).toMatch(/berechnen/);
  });

  it('runs every example without errors and the model rebuilds', () => {
    for (const lang of ['de', 'en'] as const) {
      for (const m of EXAMPLE_MACROS[lang]) {
        const r = runMacro(emptyDocument(), m.code, lang);
        expect(r.error, m.name).toBeUndefined();
        expect(rebuild(r.doc).errors, m.name).toEqual([]);
      }
    }
  });
});
