/** Ready models for the start card: something to turn, take apart and change right away. */
import { addKit, buildMachine } from './machineKit';
import { emptyDocument, type Feature, type FormaDocument, type Vec2 } from './model';

export type ExampleId = 'bearing' | 'house' | 'vase' | 'cell';

export const EXAMPLES: { id: ExampleId; area: 'model' | 'arch' }[] = [
  { id: 'bearing', area: 'model' },
  { id: 'house', area: 'arch' },
  { id: 'vase', area: 'model' },
  { id: 'cell', area: 'model' },
];

type Lang = 'de' | 'en';

function bearing(de: boolean): Feature[] {
  const up = { x: 0, y: 1, z: 0 };
  const plate = 0.018;
  const top = 0.058;
  const screw = (i: number, x: number, z: number): Feature => ({
    id: `ex_s${i}`, type: 'hole', name: `${de ? 'Schraube' : 'Screw'} M8 ${i}`, target: 'ex_plate', point: { x, y: plate, z }, normal: up,
    kind: 'counterbore', diameter: 0.009, headDiameter: 0.015, headDepth: 0.0086, thread: 'M8',
  });
  return [
    { id: 'ex_r', type: 'rect', name: de ? 'Grundriss Platte' : 'Plate outline', x: -0.08, y: -0.055, w: 0.16, h: 0.11 },
    { id: 'ex_plate', type: 'pushpull', name: de ? 'Grundplatte' : 'Base plate', target: 'ex_r', distance: plate, material: 'aluminium' },
    { id: 'ex_c', type: 'circle', name: de ? 'Kreis Nabe' : 'Hub circle', cx: 0, cy: 0, r: 0.034, elevation: plate },
    { id: 'ex_hub', type: 'pushpull', name: de ? 'Nabe' : 'Hub', target: 'ex_c', distance: top - plate, material: 'aluminium' },
    { id: 'ex_u', type: 'boolean', name: de ? 'Verbinden' : 'Join', op: 'union', target: 'ex_plate', tool: 'ex_hub' },
    { id: 'ex_f', type: 'fillet', name: de ? 'Ecken rund' : 'Round corners', target: 'ex_plate', radius: 0.014, edges: 'vertical', mode: 'round' },
    { id: 'ex_b', type: 'hole', name: de ? 'Lagersitz Ø 47 H7' : 'Bearing seat Ø 47 H7', target: 'ex_plate', point: { x: 0, y: top, z: 0 }, normal: up, kind: 'counterbore', diameter: 0.03, headDiameter: 0.047, headDepth: 0.014 },
    screw(1, -0.062, -0.037),
    screw(2, 0.062, -0.037),
    screw(3, 0.062, 0.037),
    screw(4, -0.062, 0.037),
  ];
}

function house(de: boolean): Feature[] {
  const win = (i: number, segment: number, offset: number, width = 1.26): Feature => ({ id: `ex_w${i}`, type: 'opening', name: `${de ? 'Fenster' : 'Window'} ${i}`, target: 'ex_walls', kind: 'window', segment, offset, width, height: 1.385, sill: 0.9 });
  return [
    { id: 'ex_walls', type: 'wall', name: de ? 'Außenwände' : 'Outer walls', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }], closed: true, thickness: 0.365, height: 2.75, justify: 'right', material: 'plaster' },
    { id: 'ex_door', type: 'opening', name: de ? 'Haustür' : 'Front door', target: 'ex_walls', kind: 'door', segment: 2, offset: 5, width: 1.26, height: 2.135, sill: 0 },
    win(1, 2, 2.2),
    win(2, 2, 7.8),
    win(3, 1, 2.4, 1.76),
    win(4, 1, 5.6, 1.76),
    win(5, 0, 3),
    win(6, 0, 7),
    win(7, 3, 4, 1.76),
    { id: 'ex_floor', type: 'slab', name: de ? 'Bodenplatte' : 'Floor slab', target: 'ex_walls', kind: 'floor', thickness: 0.25, material: 'concrete' },
    { id: 'ex_ceiling', type: 'slab', name: de ? 'Decke' : 'Ceiling', target: 'ex_walls', kind: 'ceiling', thickness: 0.2, material: 'concrete' },
    { id: 'ex_roof', type: 'roof', name: de ? 'Satteldach 38°' : 'Gable roof 38°', target: 'ex_walls', kind: 'gable', pitch: 38, overhang: 0.6, thickness: 0.28, ridge: 'x', material: 'roofTiles' },
  ];
}

function vase(de: boolean): Feature[] {
  // half section: belly and lip are one arc each, outside up and inside down again (wall 5 mm);
  // plan y points down the page, so heights are negative
  const points: Vec2[] = [
    { x: 0, y: 0 }, { x: 0.042, y: 0 }, { x: 0.038, y: -0.19 }, { x: 0.052, y: -0.24 },
    { x: 0.047, y: -0.24 }, { x: 0.033, y: -0.19 }, { x: 0.0375, y: -0.006 }, { x: 0, y: -0.006 },
  ];
  const bulges = [0, -0.38, 0.22, 0, -0.22, 0.39, 0, 0];
  return [
    { id: 'ex_p', type: 'polyline', name: de ? 'Profil' : 'Profile', points, bulges, closed: true },
    { id: 'ex_vase', type: 'revolve', name: 'Vase', target: 'ex_p', angle: 360, axisEdge: 'left', material: 'glazeBlue' },
  ];
}

export function exampleDocument(id: ExampleId, lang: Lang): FormaDocument {
  const de = lang === 'de';
  const names: Record<ExampleId, [string, string]> = { bearing: ['Lagerbock', 'Bearing block'], house: ['Einfamilienhaus', 'Family house'], vase: ['Vase', 'Vase'], cell: ['Pick-and-Place-Zelle', 'Pick-and-place cell'] };
  const doc = emptyDocument(names[id][de ? 0 : 1]);
  if (id === 'cell') return addKit(doc, buildMachine('pick_place', { mass: 5, cycle: 4 }, lang));
  if (id === 'house') return { ...doc, storeys: [{ id: 's0', name: de ? 'Erdgeschoss' : 'Ground floor', height: 2.75 }], features: house(de) };
  return { ...doc, features: id === 'bearing' ? bearing(de) : vase(de) };
}
