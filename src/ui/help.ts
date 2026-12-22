import type { AppState } from '../core/store';
import type { MessageKey } from '../i18n';

/** Help center: articles grouped by category, searchable; interactive tutorials that check the model. */

export type HelpCategory = 'basics' | 'cad' | 'arch' | 'freeform' | 'render' | 'output';

export interface HelpTopic {
  id: string;
  cat: HelpCategory;
  title: MessageKey;
  text: MessageKey;
  /** related command to try it right away */
  command?: string;
  /** three pictures from the app with a line each (help.strip.<name>.1 … 3), made by tools/help-pictures.mjs */
  strip?: HelpStrip;
}

export const HELP_STRIPS = ['input', 'pull', 'hole', 'round', 'combine', 'pattern', 'house', 'turn', 'material'] as const;
export type HelpStrip = (typeof HELP_STRIPS)[number];

export const HELP_CATEGORIES: HelpCategory[] = ['basics', 'cad', 'arch', 'freeform', 'render', 'output'];

export const HELP_TOPICS: HelpTopic[] = [
  { id: 'input', cat: 'basics', title: 'help.input', text: 'help.inputText', strip: 'input' },
  { id: 'interface', cat: 'basics', title: 'help.interface', text: 'help.interfaceText', command: 'togglePanels' },
  { id: 'level', cat: 'basics', title: 'help.level.title', text: 'help.level.body', command: 'level' },
  { id: 'assistant', cat: 'basics', title: 'help.assistant', text: 'help.assistantText', command: 'assistant' },
  { id: 'share', cat: 'output', title: 'help.share', text: 'help.shareText', command: 'shareLink' },
  { id: 'faces', cat: 'basics', title: 'help.faces', text: 'help.facesText' },
  { id: 'pull', cat: 'basics', title: 'help.pull.title', text: 'help.pull.body', command: 'tool.pushpull', strip: 'pull' },
  { id: 'dims', cat: 'basics', title: 'help.dims', text: 'help.dimsText' },
  { id: 'vars', cat: 'basics', title: 'help.vars', text: 'help.varsText', command: 'addVariable' },
  { id: 'layers', cat: 'basics', title: 'help.layers', text: 'help.layersText' },
  { id: 'trim', cat: 'basics', title: 'help.trim', text: 'help.trimText', command: 'tool.trim' },
  { id: 'pdfPlan', cat: 'arch', title: 'help.pdf', text: 'help.pdfText', command: 'importPdf' },
  { id: 'ifcImport', cat: 'arch', title: 'help.ifcImport', text: 'help.ifcImportText', command: 'importIfc' },
  { id: 'archSheet', cat: 'arch', title: 'help.archSheet', text: 'help.archSheetText', command: 'archSheet' },
  { id: 'room', cat: 'arch', title: 'help.room', text: 'help.roomText', command: 'tool.room' },
  { id: 'sketchPlane', cat: 'basics', title: 'help.plane', text: 'help.planeText', command: 'plane.front' },
  { id: 'sideFaces', cat: 'basics', title: 'help.face', text: 'help.faceText', command: 'tool.rect' },
  { id: 'hole', cat: 'cad', title: 'help.hole', text: 'help.holeText', command: 'tool.hole', strip: 'hole' },
  { id: 'constraints', cat: 'cad', title: 'help.constraints', text: 'help.constraintsText' },
  { id: 'cad', cat: 'cad', title: 'help.cad', text: 'help.cadText', strip: 'round' },
  { id: 'boolean', cat: 'cad', title: 'help.boolean', text: 'help.booleanText', strip: 'combine' },
  { id: 'pattern', cat: 'cad', title: 'help.pattern', text: 'help.patternText', strip: 'pattern' },
  { id: 'sheet', cat: 'cad', title: 'help.sheet', text: 'help.sheetText', command: 'sheetMetal' },
  { id: 'frame', cat: 'cad', title: 'help.frame', text: 'help.frameText', command: 'frame' },
  { id: 'fem', cat: 'cad', title: 'help.fem', text: 'help.femText', command: 'simulate' },
  { id: 'parts', cat: 'cad', title: 'help.parts', text: 'help.partsText', command: 'bom' },
  { id: 'arch', cat: 'arch', title: 'help.arch', text: 'help.archText', strip: 'house' },
  { id: 'storeys', cat: 'arch', title: 'help.storeys', text: 'help.storeysText' },
  { id: 'arch2', cat: 'arch', title: 'help.arch2', text: 'help.arch2Text' },
  { id: 'section', cat: 'arch', title: 'help.section', text: 'help.sectionText', command: 'section' },
  { id: 'freeform', cat: 'freeform', title: 'help.freeform', text: 'help.freeformText', strip: 'turn' },
  { id: 'spline', cat: 'freeform', title: 'help.spline', text: 'help.splineText' },
  { id: 'subd', cat: 'freeform', title: 'help.subd', text: 'help.subdText', command: 'zebra' },
  { id: 'render', cat: 'render', title: 'help.render', text: 'help.renderText', command: 'sun', strip: 'material' },
  { id: 'photo', cat: 'render', title: 'help.photo', text: 'help.photoText', command: 'photo' },
  { id: 'tour', cat: 'render', title: 'help.tour', text: 'help.tourText', command: 'saveView' },
  { id: 'drawing', cat: 'output', title: 'help.drawing', text: 'help.drawingText', command: 'drawing' },
  { id: 'dxf', cat: 'output', title: 'help.dxf', text: 'help.dxfText' },
  { id: 'measure', cat: 'cad', title: 'help.measure', text: 'help.measureText', command: 'tool.measure' },
  { id: 'sketchShapes', cat: 'cad', title: 'help.sketchShapes.title', text: 'help.sketchShapes.body', command: 'tool.slot' },
  { id: 'refPlanes', cat: 'cad', title: 'help.refPlanes.title', text: 'help.refPlanes.body', command: 'plane.front' },
  { id: 'pathPattern', cat: 'cad', title: 'help.pathPattern.title', text: 'help.pathPattern.body', command: 'curvePattern' },
  { id: 'draftAnalysis', cat: 'cad', title: 'help.draft.title', text: 'help.draft.body', command: 'draftAnalysis' },
  { id: 'surface', cat: 'freeform', title: 'help.surface.title', text: 'help.surface.body', command: 'surface' },
  { id: 'cam', cat: 'cad', title: 'help.cam.title', text: 'help.cam.body', command: 'cam' },
  { id: 'sketchops', cat: 'cad', title: 'help.sketchops.title', text: 'help.sketchops.body', command: 'mirrorSketch' },
  { id: 'macros', cat: 'cad', title: 'help.macros.title', text: 'help.macros.body', command: 'macros' },
  { id: 'versions', cat: 'cad', title: 'help.versions.title', text: 'help.versions.body', command: 'saveVersion' },
  { id: 'offline', cat: 'basics', title: 'help.offline.title', text: 'help.offline.body', command: 'installApp' },
  { id: 'print3d', cat: 'cad', title: 'help.print.title', text: 'help.print.body', command: 'print3d' },
  { id: 'mold', cat: 'cad', title: 'help.mold.title', text: 'help.mold.body', command: 'mold' },
  { id: 'split', cat: 'cad', title: 'help.split.title', text: 'help.split.body', command: 'split' },
  { id: 'sweepTwist', cat: 'cad', title: 'help.sweepTwist.title', text: 'help.sweepTwist.body', command: 'sweep' },
  { id: 'moveFace', cat: 'cad', title: 'help.moveFace.title', text: 'help.moveFace.body', command: 'pick.face' },
  { id: 'upTo', cat: 'cad', title: 'help.upTo.title', text: 'help.upTo.body', command: 'tool.pushpull' },
  { id: 'collisions', cat: 'cad', title: 'help.collisions.title', text: 'help.collisions.body', command: 'collisions' },
  { id: 'stdParts', cat: 'cad', title: 'help.stdParts.title', text: 'help.stdParts.body', command: 'stdParts' },
  { id: 'mates', cat: 'cad', title: 'help.mates.title', text: 'help.mates.body', command: 'addPart' },
  { id: 'variableFillet', cat: 'cad', title: 'help.variableFillet.title', text: 'help.variableFillet.body', command: 'fillet' },
  { id: 'pickFilter', cat: 'basics', title: 'help.pickFilter.title', text: 'help.pickFilter.body', command: 'pick.edge' },
  { id: 'navigate', cat: 'basics', title: 'help.navigate.title', text: 'help.navigate.body', command: 'nav.forma' },
  { id: 'extrudeOptions', cat: 'cad', title: 'help.extrudeOptions.title', text: 'help.extrudeOptions.body' },
  { id: 'ribDome', cat: 'cad', title: 'help.ribDome.title', text: 'help.ribDome.body', command: 'rib' },
  { id: 'tree', cat: 'cad', title: 'help.tree', text: 'help.treeText', command: 'rollbackHere' },
  { id: 'cadImport', cat: 'output', title: 'help.cadImport', text: 'help.cadImportText', command: 'importCad' },
];

/** Lower case without accents, ß → ss, so "groesse" finds "Größe" and "flache" finds "Fläche". */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

const FILLER = new Set(
  'wie mache macht machen ich man kann können eine einen einem einer ein der die das den dem des was wo welche welcher wann warum ist sind mit in im zu zum zur auf an von für bitte geht gehe how do does i can you a an the to make what where which is are with in on of for please'.split(' '),
);

/** A question ("wie mache ich eine Bohrung?") reduced to its search words ("bohrung"). */
export function questionWords(query: string): string {
  const words = query.toLowerCase().replace(/[?!.,]/g, ' ').split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => !FILLER.has(w));
  return (kept.length ? kept : words).join(' ');
}

/** Topics whose title or text contain every word of the query; title hits first. */
export function searchHelp(query: string, tr: (k: MessageKey) => string, topics = HELP_TOPICS): HelpTopic[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return topics;
  const scored = topics
    .map((tp) => {
      const title = fold(tr(tp.title));
      const text = fold(tr(tp.text));
      if (!words.every((w) => title.includes(w) || text.includes(w))) return null;
      return { tp, score: words.filter((w) => title.includes(w)).length };
    })
    .filter((x): x is { tp: HelpTopic; score: number } => !!x);
  return scored.sort((a, b) => b.score - a.score).map((x) => x.tp);
}

export interface TutorialDef {
  id: string;
  title: MessageKey;
  intro: MessageKey;
  /** text of every step; the last one is the closing message */
  steps: MessageKey[];
  /** checks for every step but the last one */
  done: ((s: AppState) => boolean)[];
}

const has = (s: AppState, pred: (f: AppState['doc']['features'][number]) => boolean) => s.doc.features.some(pred);

export const TUTORIALS: TutorialDef[] = [
  {
    id: 'basics',
    title: 'tutorial.title',
    intro: 'tutorials.basics.intro',
    steps: ['tutorial.1', 'tutorial.2', 'tutorial.3', 'tutorial.4', 'tutorial.5'],
    done: [(s) => s.tool === 'rect', (s) => has(s, (f) => f.type === 'rect'), (s) => has(s, (f) => f.type === 'pushpull'), (s) => s.editedParameter],
  },
  {
    id: 'house',
    title: 'tutorials.house.title',
    intro: 'tutorials.house.intro',
    steps: ['tutorials.house.1', 'tutorials.house.2', 'tutorials.house.3', 'tutorials.house.4', 'tutorials.house.5', 'tutorials.house.6'],
    done: [
      (s) => s.tool === 'line' && s.wallMode,
      (s) => has(s, (f) => f.type === 'wall' && f.closed),
      (s) => has(s, (f) => f.type === 'opening' && f.kind === 'door'),
      (s) => has(s, (f) => f.type === 'opening' && f.kind === 'window'),
      (s) => has(s, (f) => f.type === 'roof'),
    ],
  },
  {
    id: 'part',
    title: 'tutorials.part.title',
    intro: 'tutorials.part.intro',
    steps: ['tutorials.part.1', 'tutorials.part.2', 'tutorials.part.3', 'tutorials.part.4', 'tutorials.part.5', 'tutorials.part.6'],
    done: [
      (s) => has(s, (f) => f.type === 'pushpull' && f.distance > 0),
      (s) => has(s, (f) => f.type === 'circle' && (f.elevation ?? 0) > 0),
      (s) => has(s, (f) => f.type === 'pushpull' && f.distance < 0),
      (s) => has(s, (f) => f.type === 'fillet'),
      (s) => s.drawingSheet !== null,
    ],
  },
  {
    id: 'sketchFace',
    title: 'tutorials.sketchFace.title',
    intro: 'tutorials.sketchFace.intro',
    steps: ['tutorials.sketchFace.1', 'tutorials.sketchFace.2', 'tutorials.sketchFace.3', 'tutorials.sketchFace.4', 'tutorials.sketchFace.5', 'tutorials.sketchFace.6'],
    done: [
      (s) => has(s, (f) => f.type === 'rect'),
      (s) => has(s, (f) => f.type === 'pushpull' && f.distance > 0),
      (s) => !!(s.sketchOn?.face || s.sketchOn?.y !== undefined),
      (s) => has(s, (f) => f.type === 'circle' && (!!f.face || (f.elevation ?? 0) > 0)),
      (s) => has(s, (f) => f.type === 'pushpull' && f.distance < 0 && s.doc.features.some((c) => c.id === f.target && c.type === 'circle' && (!!c.face || (c.elevation ?? 0) > 0))),
    ],
  },
  {
    id: 'organic',
    title: 'tutorials.organic.title',
    intro: 'tutorials.organic.intro',
    steps: ['tutorials.organic.1', 'tutorials.organic.2', 'tutorials.organic.3', 'tutorials.organic.4'],
    done: [
      (s) => has(s, (f) => f.type === 'pushpull' && f.distance > 0),
      (s) => has(s, (f) => f.type === 'pushpull' && (f.subd?.levels ?? 0) > 0),
      (s) => s.zebra,
    ],
  },
];

export function tutorialById(id: string): TutorialDef {
  return TUTORIALS.find((t) => t.id === id) ?? TUTORIALS[0];
}
