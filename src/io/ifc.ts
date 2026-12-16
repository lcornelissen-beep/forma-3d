/**
 * IFC4 export (ReferenceView): every body is written with its exact CAD-kernel mesh as an
 * IfcTriangulatedFaceSet and classified by what it is: walls, slabs, roofs, stairs, doors,
 * windows, everything else as IfcBuildingElementProxy. Elements are contained in their storey.
 * Coordinates: FORMA world (x, y up, z = plan y) → IFC (x, −z, y), metres.
 */
import { storeyAt, storeysOf, type FormaDocument } from '../core/model';
import { rebuild } from '../core/rebuild';
import { openingOutline } from '../core/walls';
import type { MeshData } from '../kernel/occ';

const GUID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** 22 character IFC GlobalId (random, first character 0–3 like a compressed 128 bit GUID). */
export function ifcGuid(rand: () => number = Math.random): string {
  let s = GUID_CHARS[Math.floor(rand() * 4)];
  for (let i = 1; i < 22; i++) s += GUID_CHARS[Math.floor(rand() * 64)];
  return s;
}

const str = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`)}'`;
const num = (v: number) => {
  const r = Math.round(v * 1e6) / 1e6;
  return Number.isInteger(r) ? `${r}.` : `${r}`;
};

export interface IfcOptions {
  name: string;
  date?: Date;
  rand?: () => number;
}

export function exportIfc(doc: FormaDocument, meshes: Map<string, MeshData>, opts: IfcOptions): string {
  const rand = opts.rand ?? Math.random;
  const lines: string[] = [];
  let n = 0;
  const add = (e: string) => {
    lines.push(`#${++n}=${e};`);
    return `#${n}`;
  };

  const origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
  const zDir = add('IFCDIRECTION((0.,0.,1.))');
  const xDir = add('IFCDIRECTION((1.,0.,0.))');
  const world = add(`IFCAXIS2PLACEMENT3D(${origin},${zDir},${xDir})`);
  const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${world},$)`);
  const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${context},$,.MODEL_VIEW.,$)`);
  const units = [
    add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'),
    add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
    add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'),
    add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)'),
  ];
  const unitAssign = add(`IFCUNITASSIGNMENT((${units.join(',')}))`);
  const project = add(`IFCPROJECT('${ifcGuid(rand)}',$,${str(opts.name)},$,$,$,$,(${context}),${unitAssign})`);
  const sitePlace = add(`IFCLOCALPLACEMENT($,${world})`);
  const site = add(`IFCSITE('${ifcGuid(rand)}',$,'Site',$,$,${sitePlace},$,$,.ELEMENT.,$,$,$,$,$)`);
  const buildingPlace = add(`IFCLOCALPLACEMENT(${sitePlace},${world})`);
  const building = add(`IFCBUILDING('${ifcGuid(rand)}',$,${str(opts.name)},$,$,${buildingPlace},$,$,.ELEMENT.,$,$,$)`);
  add(`IFCRELAGGREGATES('${ifcGuid(rand)}',$,$,$,${project},(${site}))`);
  add(`IFCRELAGGREGATES('${ifcGuid(rand)}',$,$,$,${site},(${building}))`);

  // storeys: placed at their elevation; element geometry stays in absolute coordinates via the storey placement offset
  const storeys = storeysOf(doc);
  const storeyRef = new Map<string, { ref: string; place: string; elevation: number; items: string[] }>();
  for (const st of storeys) {
    const p = add(`IFCCARTESIANPOINT((0.,0.,${num(st.elevation)}))`);
    const ax = add(`IFCAXIS2PLACEMENT3D(${p},${zDir},${xDir})`);
    const place = add(`IFCLOCALPLACEMENT(${buildingPlace},${ax})`);
    const ref = add(`IFCBUILDINGSTOREY('${ifcGuid(rand)}',$,${str(st.name || 'Erdgeschoss')},$,$,${place},$,$,.ELEMENT.,${num(st.elevation)})`);
    storeyRef.set(st.id, { ref, place, elevation: st.elevation, items: [] });
  }
  add(`IFCRELAGGREGATES('${ifcGuid(rand)}',$,$,$,${building},(${[...storeyRef.values()].map((s) => s.ref).join(',')}))`);

  /** triangle mesh (three.js world) → IfcTriangulatedFaceSet, relative to the storey elevation */
  const shape = (positions: ArrayLike<number>, indices: ArrayLike<number>, elevation: number) => {
    const pts: string[] = [];
    for (let i = 0; i < positions.length; i += 3) pts.push(`(${num(positions[i])},${num(-positions[i + 2])},${num(positions[i + 1] - elevation)})`);
    const tris: string[] = [];
    for (let i = 0; i < indices.length; i += 3) tris.push(`(${indices[i] + 1},${indices[i + 1] + 1},${indices[i + 2] + 1})`);
    const list = add(`IFCCARTESIANPOINTLIST3D((${pts.join(',')}),$)`);
    const set = add(`IFCTRIANGULATEDFACESET(${list},$,.T.,(${tris.join(',')}),$)`);
    const rep = add(`IFCSHAPEREPRESENTATION(${body},'Body','Tessellation',(${set}))`);
    return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`);
  };
  const placeIn = (st: { place: string }) => add(`IFCLOCALPLACEMENT(${st.place},${world})`);

  const res = rebuild(doc);
  for (const solid of res.solids) {
    const m = meshes.get(solid.id);
    if (!m) continue;
    const st = storeyRef.get(storeyAt(doc, solid.y0 + 1e-3).id)!;
    const f = doc.features.find((x) => x.id === solid.id) ?? doc.features.find((x) => x.id === solid.id.split(':')[0]);
    const name = str(f?.name ?? 'Element');
    const geo = shape(m.positions, m.indices, st.elevation);
    const place = placeIn(st);
    const g = `'${ifcGuid(rand)}'`;
    let e: string;
    if (f?.type === 'wall' || (f?.type === 'roof' && solid.id.includes(':fill'))) e = add(`IFCWALL(${g},$,${name},$,$,${place},${geo},$,.STANDARD.)`);
    else if (f?.type === 'slab') e = add(`IFCSLAB(${g},$,${name},$,$,${place},${geo},$,${f.kind === 'floor' ? '.BASESLAB.' : '.FLOOR.'})`);
    else if (f?.type === 'roof') e = add(`IFCROOF(${g},$,${name},$,$,${place},${geo},$,${f.kind === 'gable' ? '.GABLE_ROOF.' : f.kind === 'shed' ? '.SHED_ROOF.' : '.FLAT_ROOF.'})`);
    else if (f?.type === 'stair') e = add(`IFCSTAIR(${g},$,${name},$,$,${place},${geo},$,.STRAIGHT_RUN_STAIR.)`);
    else e = add(`IFCBUILDINGELEMENTPROXY(${g},$,${name},$,$,${place},${geo},$,.ELEMENT.)`);
    st.items.push(e);
  }

  // doors and windows: a box filling the opening, with overall sizes
  for (const o of doc.features) {
    if (o.type !== 'opening') continue;
    const w = doc.features.find((x) => x.id === o.target);
    if (w?.type !== 'wall') continue;
    const rect = openingOutline(w, o);
    if (!rect) continue;
    const e0 = (w.elevation ?? 0) + o.sill;
    const e1 = e0 + o.height;
    const positions: number[] = [];
    for (const y of [e0, e1]) for (const p of rect) positions.push(p.x, y, p.y);
    const idx = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    const st = storeyRef.get(storeyAt(doc, w.elevation ?? 0).id)!;
    const geo = shape(positions, idx, st.elevation);
    const place = placeIn(st);
    const g = `'${ifcGuid(rand)}'`;
    st.items.push(
      o.kind === 'door'
        ? add(`IFCDOOR(${g},$,${str(o.name)},$,$,${place},${geo},$,${num(o.height)},${num(o.width)},.DOOR.,.SINGLE_SWING_LEFT.,$)`)
        : add(`IFCWINDOW(${g},$,${str(o.name)},$,$,${place},${geo},$,${num(o.height)},${num(o.width)},.WINDOW.,.SINGLE_PANEL.,$)`),
    );
  }
  for (const st of storeyRef.values()) {
    if (st.items.length) add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${ifcGuid(rand)}',$,$,$,(${st.items.join(',')}),${st.ref})`);
  }

  const date = (opts.date ?? new Date()).toISOString().slice(0, 19);
  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME(${str(opts.name + '.ifc')},'${date}',(''),(''),'FORMA','FORMA','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
}
