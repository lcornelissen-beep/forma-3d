import { applyPmiFits, pmiSheetNotes } from '../core/pmi';
import { applyThreadNotes } from '../core/threads';
import { collisionFinding, designCheck, matGroup, MIN_WALL, minWall, wallFinding, type Finding } from '../core/designCheck';
import { tbItem } from '../core/toolbox/catalog';
import { devicesOf, signalCsv } from '../core/electric';
import { schematic } from '../core/schematic';
import { buildCabinet } from '../core/cabinet';
import { cableCsv } from '../core/cables';
import { designPlant, lineListCsv, pidSheets } from '../core/piping';
import { addKit } from '../core/machineKit';
import { translate, type MessageKey } from '../i18n';
import { saveFile } from './files';
import { questionWords } from '../ui/help';
import { type RecentEntry, recentList, rememberRecent } from '../io/recent';
import { listVersions, saveVersion } from '../io/versions';
import { openMacros } from './macros';
import { installApp } from './pwa';
import { serialize } from '../core/persistence';
import * as store from '../core/store';
import { EXAMPLES, type ExampleId } from '../core/examples';
import { faceAt } from '../core/model';
import { allRoofFaces, roofFacesText } from '../core/roofFaces';
import { exportDxf } from '../io/dxf';
import { exportPlanSvg } from '../io/plan';
import { exportIfc } from '../io/ifc';
import { decodeDoc, encodeDoc, SHARE_MAX, sharedCode, shareUrl } from '../io/share';
import { bodySpec } from '../kernel/spec';
import { needsKernel, rebuild } from '../core/rebuild';
import { subdMeshData } from '../core/subd';
import { meshesToStl } from '../io/stl';
import { export3mf, openPrint } from './print';
import { camResults } from '../core/camDoc';
import { camGcode } from '../core/cam';
import { placeMesh, placementMatrix } from '../core/placement';
import { buildSheet } from '../io/drawing';
import { dxfBytes, sheetToDxf } from '../io/sheetDxf';
import { flatPatternSvg } from '../io/flatPattern';
import { cutList, cutListCsv } from '../core/frames';
import { buildArchSheet } from '../io/elevations';
import { drawingAxes } from '../core/axes';
import { bomCsv, bomRows, liveParts, solidBox, type BomRow } from '../core/bom';
import type { SolidShape } from '../core/rebuild';
import type { MeshData } from '../kernel/occ';
import { newId, storeysOf } from '../core/model';
import { formatLength } from '../core/units';
import { kernel } from '../kernel/client';
import type { Viewport, ViewName } from '../viewport/Viewport';

let viewport: Viewport | null = null;
export function registerViewport(v: Viewport | null) {
  viewport = v;
}

export interface Command {
  id: string;
  title: MessageKey;
  /** synonyms from other programs, so users find tools by the name they know */
  keywords: string;
  shortcut?: string;
  run: () => void;
}

function download(data: string | ArrayBuffer, name: string, type = 'application/json') {
  saveFile(data, name, type);
}

function fileBase() {
  return (store.getState().doc.name || 'forma').replace(/[^\w\-äöüÄÖÜß ]+/g, '').trim() || 'forma';
}

/** G-code of all milling operations (.nc). */
export function exportGcode(): boolean {
  const doc = store.getState().doc;
  const ok = camResults(doc).filter((e) => !e.missing && !e.res.error && e.res.paths.length);
  if (!ok.length) {
    store.toast(store.t('toast.cam.none'), 'error');
    return false;
  }
  const name = `${fileBase()}.nc`;
  download(camGcode(ok, doc.name || 'FORMA'), name, 'text/plain');
  store.toast(store.t('toast.exportedCad', { name }));
  return true;
}

export function openFileDialog() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.forma,.json,.dxf,.step,.stp,.stl,application/json';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    if (/\.(step|stp|stl)$/i.test(f.name)) void importCadFile(f);
    else if (/\.dxf$/i.test(f.name)) {
      if (store.importDxfText(await f.text(), f.name)) setTimeout(() => viewport?.zoomToFit(), 50);
    } else {
      const text = await f.text();
      if (store.loadDocumentText(text, f.name)) rememberRecent(f.name, text);
    }
  };
  input.click();
}

async function contentHash(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return Array.from(d.slice(0, 10), (b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** STEP or STL from another CAD program → body in the model (drill, fillet, combine, export like any other). */
export async function importCadFile(f: File): Promise<boolean> {
  const format = /\.stl$/i.test(f.name) ? 'stl' : 'step';
  if (f.size > 25 * 1024 * 1024) {
    store.toast(store.t('cad.tooLarge', { name: f.name }), 'error');
    return false;
  }
  store.toast(store.t('cad.reading', { name: f.name }));
  const bytes = new Uint8Array(await f.arrayBuffer());
  const data = format === 'step' ? new TextDecoder().decode(bytes) : toBase64(bytes);
  const hash = await contentHash(bytes);
  try {
    const info = await kernel.inspect({ format, hash, payload: data });
    const size = info.max.map((v, i) => v - info.min[i]);
    if (!size.every((v) => Number.isFinite(v)) || Math.max(...size) <= 0) throw new Error('empty');
    store.addImport({ format, data, hash, file: f.name, box: { min: info.min, max: info.max } });
    store.toast(store.t('cad.done', { name: f.name, size: size.map((v) => formatLength(v, store.getState().displayUnit, store.getState().lang)).join(' × ') }));
    setTimeout(() => viewport?.zoomToFit(), 50);
    return true;
  } catch {
    store.toast(store.t('cad.failed', { name: f.name }), 'error');
    return false;
  }
}

export function importCadDialog() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.step,.stp,.stl';
  input.onchange = () => {
    const f = input.files?.[0];
    if (f) void importCadFile(f);
  };
  input.click();
}

/** IFC model (Revit, ArchiCAD, Vectorworks …) → editable FORMA walls, openings, slabs and roofs. */
export function importIfcFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.ifc';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    store.toast(store.t('ifc.reading', { name: f.name }));
    try {
      const [{ readIfc, featuresFromIfc }, wasm] = await Promise.all([import('../io/ifcImport'), import('web-ifc/web-ifc.wasm?url')]);
      const elements = await readIfc(new Uint8Array(await f.arrayBuffer()), { url: wasm.default });
      const doc = store.getState().doc;
      const label = { wall: 'feature.wall', slab: 'feature.slab.ceiling', roof: 'feature.roof', door: 'feature.door', window: 'feature.window', part: 'feature.ifcPart', sketch: 'feature.polyline' } as const;
      const type = { wall: 'wall', slab: 'pushpull', roof: 'roof', door: 'opening', window: 'opening', part: 'pushpull', sketch: 'polyline' } as const;
      const res = featuresFromIfc(elements, {
        newId: (p) => newId(p),
        name: (k, n) => `${store.t(label[k])} ${n + (k === 'door' || k === 'window' ? doc.features.filter((x) => x.type === 'opening' && x.kind === k).length : doc.features.filter((x) => x.type === type[k]).length)}`,
      });
      if (store.addIfcModel(res.features, res.storeys, res.counts, f.name)) setTimeout(() => viewport?.zoomToFit(), 50);
    } catch (e) {
      store.toast(store.t('ifc.failed', { msg: e instanceof Error ? e.message : String(e) }), 'error');
    }
  };
  input.click();
}

/** Architect's floor plan as PDF → walls (opens the import dialog). */
export function openPdfDialog() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.pdf,application/pdf';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    store.setWorkspace('arch');
    store.setState({ pdfPlan: { name: f.name, data: await f.arrayBuffer() } });
  };
  input.click();
}

/** Before the model is replaced: keeps it as a version and under "Recent". True when it is in the recent list. */
async function keepOldModel(): Promise<boolean> {
  const doc = store.getState().doc;
  if (doc.features.length) {
    const data = serialize(doc);
    const model = doc.name || 'forma';
    let version: { model: string; id: string } | undefined;
    try {
      const id = newId('ver');
      const n = (await listVersions(model)).length + 1;
      await saveVersion({ id, model, name: store.t('versions.default', { n }), at: Date.now(), data, steps: doc.features.length });
      version = { model, id };
    } catch {
      /* no IndexedDB: the recent list (small models) and undo still keep it */
    }
    rememberRecent(`${fileBase()}.forma`, data, Date.now(), version);
  }
  return doc.features.length > 0 && recentList().some((r) => r.name === `${fileBase()}.forma`);
}

/**
 * Starts an empty part. The part on screen goes into the "Recent" list of the start card (which the
 * empty part shows), into the numbered versions of its name, and stays one undo step away, so nothing
 * needs a confirm dialog.
 */
export async function newPartKeepingOld() {
  const doc = store.getState().doc;
  const inRecent = await keepOldModel();
  store.newProject();
  store.toast(store.t(!doc.features.length ? 'toast.newPart' : inRecent ? 'toast.newPartRecent' : 'toast.newPartKept', { name: doc.name || 'forma' }));
}

async function openExampleKeepingOld(id: ExampleId) {
  await keepOldModel();
  store.openExample(id);
}

/** Opens an entry of the start card's "Recent" list (big models come from their saved version). */
export async function openRecent(r: RecentEntry) {
  let text = r.data;
  if (!text && r.version) text = (await listVersions(r.version.model).catch(() => [])).find((v) => v.id === r.version!.id)?.data ?? '';
  if (!text) return store.toast(store.t('start.recentGone', { name: r.name.replace(/\.forma$/, '') }), 'error');
  store.loadDocumentText(text, r.name);
}

/** Copies a link that contains the whole model (nothing is uploaded). */
/** Saves the current model as the next numbered version (same as the Save button in the Versions list). */
export async function saveVersionNow() {
  const doc = store.getState().doc;
  const model = doc.name || 'forma';
  try {
    const n = (await listVersions(model)).length + 1;
    const name = store.t('versions.default', { n });
    await saveVersion({ id: newId('ver'), model, name, at: Date.now(), data: serialize(doc), steps: doc.features.length });
    store.toast(store.t('versions.saved', { name }));
  } catch {
    store.toast(store.t('versions.failed'), 'error');
  }
}

export async function copyShareLink() {
  const doc = store.getState().doc;
  if (!doc.features.length) return store.toast(store.t('share.empty'), 'error');
  const url = shareUrl(location.href, await encodeDoc(doc));
  if (url.length > SHARE_MAX) return store.toast(store.t('share.tooBig'), 'error');
  try {
    await navigator.clipboard.writeText(url);
    store.toast(store.t(url.length > 30_000 ? 'share.copiedLong' : 'share.copied'));
  } catch {
    // no clipboard (e.g. not https): put the link into the address bar to copy by hand
    history.replaceState(null, '', url);
    store.toast(store.t('share.inAddressBar'));
  }
}

/** Opens a model that came with the page address (#m=…) and cleans the address afterwards. */
export async function openSharedFromUrl() {
  const code = sharedCode(location.hash);
  if (!code) return;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const doc = await decodeDoc(code);
    store.commit(doc, { selection: [], draft: null, fitRequest: store.getState().fitRequest + 1 });
    store.toast(store.t('share.opened', { name: doc.name }));
  } catch (e) {
    store.toast(store.t((e as Error).message), 'error');
  }
}

async function exportIfcFile() {
  const doc = store.getState().doc;
  const solids = rebuild(doc).solids;
  if (!solids.length) {
    store.toast(store.t('toast.exportEmpty'), 'error');
    return;
  }
  store.toast(store.t('toast.exportingCad'));
  try {
    const meshes = new Map<string, MeshData>();
    for (const s of solids) {
      if (s.subd && !needsKernel(s)) {
        meshes.set(s.id, subdMeshData(s.outline, s.y0, s.y1, s.subd));
        continue;
      }
      const spec = bodySpec(doc, s);
      const res = spec ? await kernel.meshNow(spec) : null;
      if (res?.mesh) meshes.set(s.id, res.mesh);
    }
    const name = `${fileBase()}.ifc`;
    download(exportIfc(doc, meshes, { name: doc.name || 'FORMA' }), name, 'application/x-step');
    store.toast(store.t('toast.exportedCad', { name }));
  } catch (e) {
    store.toast(store.t('toast.exportFailed', { msg: e instanceof Error ? e.message : String(e) }), 'error');
  }
}

async function exportCad(format: 'step' | 'stl') {
  const doc = store.getState().doc;
  const solids = rebuild(doc).solids;
  const smooth = solids.filter((s) => s.subd && !needsKernel(s));
  if (smooth.length && format === 'stl') {
    // smoothed (SubD) bodies are meshes: build the STL here from all bodies' triangles
    store.toast(store.t('toast.exportingCad'));
    try {
      const meshes = [];
      for (const s of solids) {
        let mesh = null;
        if (s.subd && !needsKernel(s)) mesh = subdMeshData(s.outline, s.y0, s.y1, s.subd);
        else {
          const spec = bodySpec(doc, s);
          const res = spec ? await kernel.meshNow(spec) : null;
          if (res?.mesh) mesh = { ...res.mesh, positions: res.mesh.positions.slice(), normals: res.mesh.normals.slice() };
        }
        if (!mesh) continue;
        if (s.place) placeMesh(placementMatrix(s.place), mesh.positions, mesh.normals);
        meshes.push(mesh);
      }
      const name = `${fileBase()}.stl`;
      download(meshesToStl(meshes), name, 'model/stl');
      store.toast(store.t('toast.exportedCad', { name }));
    } catch (e) {
      store.toast(store.t('toast.exportFailed', { msg: e instanceof Error ? e.message : String(e) }), 'error');
    }
    return;
  }
  // smooth (SubD) bodies go into STEP as faceted solids made of their fine triangle mesh
  const specs = solids
    .map((s) => {
      const spec = bodySpec(doc, s);
      if (!spec || !(s.subd && !needsKernel(s))) return spec;
      const m = subdMeshData(s.outline, s.y0, s.y1, s.subd);
      return { ...spec, mesh: { positions: Array.from(m.positions), indices: Array.from(m.indices) } };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);
  if (!specs.length) {
    store.toast(store.t('toast.exportEmpty'), 'error');
    return;
  }
  store.toast(store.t('toast.exportingCad'));
  try {
    const data = await kernel.export(specs, format);
    const name = `${fileBase()}.${format}`;
    download(data, name, format === 'step' ? 'application/step' : 'model/stl');
    store.toast(store.t('toast.exportedCad', { name }));
  } catch (e) {
    store.toast(store.t('toast.exportFailed', { msg: e instanceof Error ? e.message : String(e) }), 'error');
  }
}

function triVolume(m: { positions: ArrayLike<number>; indices: ArrayLike<number> }): number {
  const p = m.positions;
  let v = 0;
  for (let i = 0; i + 2 < m.indices.length; i += 3) {
    const [a, b, c] = [m.indices[i] * 3, m.indices[i + 1] * 3, m.indices[i + 2] * 3];
    v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
  }
  // float32 meshes: round to 1 cm³ so 8 m³ stays 8 m³
  return Math.round(Math.abs(v) * 1e6) / 1e6;
}

/** Exact volume of every body (CAD kernel; SubD bodies from their smooth mesh). */
async function bodyVolumes(solids: SolidShape[]): Promise<Map<string, number>> {
  const doc = store.getState().doc;
  const out = new Map<string, number>();
  for (const s of solids) {
    if (s.subd && !needsKernel(s)) {
      out.set(s.id, triVolume(subdMeshData(s.outline, s.y0, s.y1, s.subd)));
      continue;
    }
    const spec = bodySpec(doc, s);
    const res = spec ? await kernel.meshNow(spec) : null;
    if (res?.mesh) out.set(s.id, triVolume(res.mesh));
  }
  return out;
}

async function currentBom(): Promise<BomRow[]> {
  const doc = store.getState().doc;
  const solids = rebuild(doc).solids;
  return bomRows(doc, solids, await bodyVolumes(solids));
}

/** Collision check over all bodies as placed: overlapping pairs are listed and selected. */
export async function checkCollisions() {
  const doc = store.getState().doc;
  const solids = rebuild(doc).solids.filter((s) => !(s.subd && !needsKernel(s)));
  const specs = solids.map((s) => bodySpec(doc, s)).filter((s): s is NonNullable<typeof s> => s !== null);
  if (specs.length < 2) {
    store.toast(store.t('collisions.few'), 'error');
    return;
  }
  store.toast(store.t('collisions.working'));
  const found = await kernel.interference(specs);
  store.setState({ collisions: found.map((c) => ({ a: c.a, b: c.b, volume: c.volume })), selection: [...new Set(found.flatMap((c) => [c.a, c.b]).map((id) => id.replace(/~\d+$/, '')))] });
  store.toast(found.length ? store.t('collisions.found', { n: found.length }) : store.t('collisions.none'), found.length ? 'error' : undefined);
}

/** Design check before release: rules on the history right away, then wall thickness and collisions from the kernel. */
let checkRun = 0;
export async function runDesignCheck() {
  const run = ++checkRun;
  const st = store.getState();
  const doc = st.doc;
  const res = rebuild(doc);
  const sync = designCheck(doc, res.solids, res.errors, st.kernelErrors);
  store.openCheck();
  store.setState({ check: { ...store.getState().check, open: true, running: true, findings: sync, focus: null } });
  const extra: Finding[] = [];
  const name = (id: string) => doc.features.find((f) => f.id === id)?.name ?? id;
  const stdPart = (id: string) => (doc.parts ?? []).find((p) => p.std && p.bodies.includes(id));
  try {
    // wall thickness: own bodies (not standard parts), threads drawn cosmetic so crests do not count as walls
    const bodies = res.solids.filter((s) => !s.copyOf && !stdPart(s.id) && MIN_WALL[matGroup(s.material)] !== undefined && !(s.subd && !needsKernel(s))).slice(0, 30);
    for (const s of bodies) {
      const spec = bodySpec(doc, s);
      if (!spec) continue;
      const plain = { ...spec, extThreads: undefined, holes: spec.holes?.map((h) => ({ ...h, threadGeo: undefined })) };
      const r = await kernel.meshNow(plain);
      if (run !== checkRun) return;
      if (!r.mesh) continue;
      const f = wallFinding(s.id, name(s.id), s.material, minWall(r.mesh.positions, r.mesh.indices));
      if (f) extra.push(f);
    }
    // collisions between parts; screws in tapped holes overlap on purpose (thread engagement)
    const parts = liveParts(doc, res.solids);
    if (parts.length >= 2 && res.solids.length <= 80) {
      const specs = res.solids.filter((s) => !(s.subd && !needsKernel(s))).map((s) => bodySpec(doc, s)).filter((s): s is NonNullable<typeof s> => s !== null);
      const found = await kernel.interference(specs);
      if (run !== checkRun) return;
      const fastener = (id: string) => {
        const p = stdPart(id);
        const cat = p?.std ? tbItem(p.std.item)?.cat : undefined;
        return cat === 'screws' || cat === 'pins';
      };
      for (const c of found) {
        const a = c.a.replace(/~\d+$/, '');
        const b = c.b.replace(/~\d+$/, '');
        if (fastener(a) || fastener(b)) continue;
        extra.push(collisionFinding(a, b, name(a), name(b), c.volume));
      }
    }
  } catch {
    // the rules above still stand without the kernel
  }
  if (run !== checkRun) return;
  const rank = { error: 0, warn: 1, info: 2 } as const;
  const findings = [...sync, ...extra].sort((a, b) => rank[a.level] - rank[b.level]);
  store.setState({ check: { ...store.getState().check, running: false, findings } });
  const n = (l: Finding['level']) => findings.filter((f) => f.level === l).length;
  store.toast(store.t('check.done', { e: n('error'), w: n('warn'), i: n('info') }), n('error') ? 'error' : undefined);
}

/** Selects what a finding is about and turns the view to it. */
export function showFinding(f: Finding) {
  const st = store.getState();
  const ids = new Set(st.doc.features.map((x) => x.id));
  store.setState({ selection: (f.select ?? []).filter((id) => ids.has(id)), subSel: [], check: { ...st.check, focus: f.id } });
  viewport?.focusOn(f.at ?? null, f.select ?? []);
}

/** Release: a named version once the check has no errors. */
export async function releaseVersion() {
  const st = store.getState();
  if (st.check.findings?.some((f) => f.level === 'error')) return;
  const doc = st.doc;
  const model = doc.name || 'forma';
  const date = new Date().toLocaleDateString(st.lang === 'de' ? 'de-DE' : 'en-GB');
  const name = store.t('check.releaseName', { date });
  try {
    await saveVersion({ id: newId('ver'), model, name, at: Date.now(), data: serialize(doc), steps: doc.features.length });
    store.toast(store.t('check.released', { name }));
  } catch {
    store.toast(store.t('versions.failed'), 'error');
  }
}

/** All sheets of the circuit diagram of the current machine. */
export function currentSchematic() {
  const st = store.getState();
  return schematic(st.doc, st.lang === 'en' ? 'en' : 'de');
}

/** Lays out and builds the control cabinet next to the machine (from its circuit diagram). */
export function placeCabinet() {
  const st = store.getState();
  if (!(st.doc.parts ?? []).some((p) => p.joint?.drive)) return store.toast(store.t('plc.empty'));
  const { result, plan, doc } = buildCabinet(st.doc, st.lang === 'en' ? 'en' : 'de');
  store.commit(addKit(doc, result), { selection: [] });
  store.setState({ cabinetNotes: plan.notes });
  setTimeout(() => viewport?.zoomToFit(), 50);
  return plan;
}

function openSchematic() {
  if (!(store.getState().doc.parts ?? []).some((p) => p.joint?.drive)) return store.toast(store.t('plc.empty'));
  store.setState({ schematic: { open: true, sheet: 0, kind: 'electric' } });
}

/** Sheets of the dialog: the circuit diagram or the P&ID of the process plant. */
export function currentSheets(): { title: string; svg: string }[] {
  const st = store.getState();
  const lang = st.lang === 'en' ? 'en' : 'de';
  if (st.schematic.kind === 'pid') return st.doc.plant ? pidSheets(designPlant(st.doc.plant, [0, 0, 0], lang), st.doc.name || (lang === 'de' ? 'Anlage' : 'Plant'), lang) : [];
  return currentSchematic().sheets;
}

/** The shown sheet (circuit diagram or P&ID) as SVG. */
export function downloadSchematic() {
  const st = store.getState();
  const s = currentSheets();
  if (!s.length) return;
  const n = Math.min(st.schematic.sheet, s.length - 1);
  const name = `${fileBase()}-${st.schematic.kind === 'pid' ? 'ri-fliessschema' : 'stromlaufplan'}-blatt${n + 1}.svg`;
  download(s[n].svg, name, 'image/svg+xml');
  store.toast(store.t('toast.exportedCad', { name }));
}

/** All sheets to the printer (A3 landscape, also "save as PDF"). */
export function printSchematic() {
  printSvgs(currentSheets().map((s) => s.svg));
}

/** Cable list of the machine as CSV (for ordering and cable assembly). */
export function exportCableCsv() {
  const st = store.getState();
  const lang = st.lang === 'en' ? 'en' : 'de';
  const name = `${fileBase()}-kabelliste.csv`;
  download(cableCsv(currentSchematic().cables, lang), name, 'text/csv');
  store.toast(store.t('toast.exportedCad', { name }));
}

/** Line list of the process plant as CSV. */
export function exportLineList() {
  const st = store.getState();
  if (!st.doc.plant) return;
  const lang = st.lang === 'en' ? 'en' : 'de';
  const name = `${fileBase()}-rohrleitungsliste.csv`;
  download(lineListCsv(designPlant(st.doc.plant, [0, 0, 0], lang), lang), name, 'text/csv');
  store.toast(store.t('toast.exportedCad', { name }));
}

function openPid() {
  if (!store.getState().doc.plant) return store.setState({ plantOpen: true });
  store.setState({ schematic: { open: true, sheet: 0, kind: 'pid' } });
}

export function exportSignalCsv() {
  const st = store.getState();
  const lang = st.lang === 'en' ? 'en' : 'de';
  const name = `${fileBase()}-signalliste.csv`;
  download(signalCsv(devicesOf(st.doc, lang), lang), name, 'text/csv');
  store.toast(store.t('toast.exportedCad', { name }));
}

async function showBom() {
  if (!rebuild(store.getState().doc).solids.length) {
    store.toast(store.t('drawing.empty'), 'error');
    return;
  }
  store.setState({ bom: await currentBom() });
}

export function exportBomCsv() {
  const rows = store.getState().bom;
  if (!rows) return;
  const lang = store.getState().lang;
  const name = `${fileBase()}-stueckliste.csv`;
  download(bomCsv(rows, lang, (id) => store.materialName(id)), name, 'text/csv');
  store.toast(store.t('toast.exportedCad', { name }));
}

/** Last computed views of the technical drawing: title block edits only re-lay the sheet. */
type DrawingPage = { name: string; views: Awaited<ReturnType<typeof kernel.project>>; meta: Parameters<typeof buildSheet>[1] };
let lastDrawing: { pages: DrawingPage[]; section: boolean } | null = null;

function pageSheet(i: number) {
  const doc = store.getState().doc;
  const { pages } = lastDrawing!;
  const pg = pages[i];
  const title = i === 0 ? doc.name || 'FORMA' : pg.name;
  return buildSheet(pg.views, { ...pg.meta, title, info: doc.sheet, ...(pages.length > 1 ? { page: { index: i, of: pages.length } } : {}) });
}

/** Rebuilds the open sheet from the stored projection (after title block, dimension or tolerance changes). */
export function refreshDrawing(page?: number) {
  if (!lastDrawing) return;
  const n = lastDrawing.pages.length;
  const i = Math.min(n - 1, Math.max(0, page ?? store.getState().drawingSheet?.page ?? 0));
  const sheet = pageSheet(i);
  store.setState({
    drawingSheet: {
      svg: sheet.svg,
      scale: sheet.scaleLabel,
      snaps: sheet.snaps,
      ...(lastDrawing.section ? { section: true } : {}),
      ...(n > 1 ? { page: i, pages: lastDrawing.pages.map((p) => p.name) } : {}),
    },
  });
}

/** Every sheet of the open drawing as SVG (printing). */
function allDrawingSvgs(): string[] {
  const sheet = store.getState().drawingSheet;
  if (!sheet) return [];
  if (!lastDrawing || sheet.kind === 'arch' || lastDrawing.pages.length < 2) return [sheet.svg];
  return lastDrawing.pages.map((_, i) => pageSheet(i).svg);
}

/**
 * Technical drawing; with `section` the front view becomes section A-A through the middle (hatched).
 * With two or more parts: sheet 1 shows the assembly with its parts list, then one sheet per part.
 */
export async function makeDrawing(section = false) {
  const doc = store.getState().doc;
  const solids = rebuild(doc).solids;
  const smooth = solids.filter((s) => s.subd && !needsKernel(s));
  const kept = solids.filter((s) => !smooth.includes(s));
  const specOf = (list: typeof kept) => list.map((s) => bodySpec(doc, s)).filter((s): s is NonNullable<typeof s> => s !== null);
  const specs = specOf(kept);
  if (!specs.length) {
    store.toast(store.t('drawing.empty'), 'error');
    return;
  }
  store.toast(store.t('drawing.working'));
  try {
    const midOf = (list: typeof kept) => {
      const boxes = list.map(solidBox);
      return (Math.min(...boxes.map((b) => b.min[2])) + Math.max(...boxes.map((b) => b.max[2]))) / 2;
    };
    const project = (sp: typeof specs, list: typeof kept) => {
      const pos = midOf(list);
      return section ? kernel.project(sp, ['section', 'top', 'left', 'iso'], { axis: 'z', pos }) : kernel.project(sp);
    };
    const lang = store.getState().lang;
    const date = new Date().toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB');
    const parts = liveParts(doc, solids);
    const bom = parts.length ? await currentBom() : undefined;
    const base = { title: doc.name || 'FORMA', date, lang, materialName: (id: string) => store.materialName(id) };
    const pages: DrawingPage[] = [];
    const views = await project(specs, kept);
    const axesOf = (list: typeof kept) =>
      applyThreadNotes(doc, list, applyPmiFits(doc, list, drawingAxes(doc, list), (a) => ({ center: a.center, dir: a.dir, r: a.r, from: a.from, to: a.to, note: { d: a.d, fit: a.fit } })), (a) => ({ center: a.center, dir: a.dir, r: a.r, from: a.from, to: a.to, note: { d: a.d, thread: a.thread } }));
    const pmiOf = (list: typeof kept) => {
      const notes = pmiSheetNotes(doc, list);
      return notes.length ? { pmi: notes } : {};
    };
    pages.push({ name: doc.name || store.t('drawing.sheet.assembly'), views, meta: { ...base, skipped: smooth.length, bom, axes: axesOf(kept), ...pmiOf(kept), ...(section ? { section: { pos: midOf(kept) } } : {}) } });
    if (parts.length >= 2) {
      for (const p of parts) {
        const mine = kept.filter((s) => p.bodies.includes(s.id));
        const sp = specOf(mine);
        if (!sp.length) continue;
        pages.push({ name: p.name, views: await project(sp, mine), meta: { ...base, axes: axesOf(mine), ...pmiOf(mine), ...(section ? { section: { pos: midOf(mine) } } : {}) } });
      }
    }
    lastDrawing = { pages, section };
    refreshDrawing(0);
  } catch (e) {
    store.toast(store.t('toast.exportFailed', { msg: e instanceof Error ? e.message : String(e) }), 'error');
  }
}

/** Architectural sheet: four elevations, section A-A (store section plane or through the middle) and key plan. */
async function makeArchSheet() {
  const st = store.getState();
  const doc = st.doc;
  const solids = rebuild(doc).solids.filter((s) => !(s.subd && !needsKernel(s)));
  const specs = solids.map((s) => bodySpec(doc, s)).filter((s): s is NonNullable<typeof s> => s !== null);
  if (!specs.length) {
    store.toast(store.t('drawing.empty'), 'error');
    return;
  }
  const sec = st.section;
  let cut: { axis: 'x' | 'z'; pos: number };
  if (sec && sec.axis !== 'y') cut = { axis: sec.axis, pos: sec.pos };
  else {
    // through the middle, across the longer side (shows the gable of a roof whose ridge runs lengthwise)
    const boxes = solids.map(solidBox);
    const x0 = Math.min(...boxes.map((b) => b.min[0]));
    const x1 = Math.max(...boxes.map((b) => b.max[0]));
    const z0 = Math.min(...boxes.map((b) => b.min[2]));
    const z1 = Math.max(...boxes.map((b) => b.max[2]));
    cut = x1 - x0 >= z1 - z0 ? { axis: 'x', pos: (x0 + x1) / 2 } : { axis: 'z', pos: (z0 + z1) / 2 };
  }
  store.toast(store.t('drawing.working'));
  try {
    const views = await kernel.project(specs, ['front', 'right', 'back', 'left', 'section', 'top'], cut);
    const lang = st.lang;
    const date = new Date().toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB');
    const levels = storeysOf(doc).map((s) => s.elevation);
    const sheet = buildArchSheet(views, { title: doc.name || 'FORMA', date, lang, levels, cut });
    store.setState({ drawingSheet: { svg: sheet.svg, scale: sheet.scaleLabel, kind: 'arch' } });
  } catch (e) {
    store.toast(store.t('toast.exportFailed', { msg: e instanceof Error ? e.message : String(e) }), 'error');
  }
}

export function downloadDrawing() {
  const sheet = store.getState().drawingSheet;
  if (!sheet) return;
  const name = `${fileBase()}-${sheet.kind === 'arch' ? 'ansichten-schnitt' : 'zeichnung'}${sheet.pages ? `-blatt${(sheet.page ?? 0) + 1}` : ''}.svg`;
  download(sheet.svg, name, 'image/svg+xml');
  store.toast(store.t('toast.exportedCad', { name }));
}

/** The drawing sheet as DXF (paper mm, layers per line type) for CAD programs and the workshop. */
export function downloadDrawingDxf() {
  const sheet = store.getState().drawingSheet;
  if (!sheet) return;
  const name = `${fileBase()}-${sheet.kind === 'arch' ? 'ansichten-schnitt' : 'zeichnung'}${sheet.pages ? `-blatt${(sheet.page ?? 0) + 1}` : ''}.dxf`;
  download(dxfBytes(sheetToDxf(sheet.svg)).buffer as ArrayBuffer, name, 'application/dxf');
  store.toast(store.t('toast.exportedCad', { name }));
}

/** Flat pattern of the selected sheet-metal part (or the only one) as DXF at 1:1 for the laser / the bending shop. */
export function downloadFlatPattern(): boolean {
  const st = store.getState();
  const sheets = rebuild(st.doc).solids.filter((x) => x.sheet);
  const solid = sheets.find((x) => st.selection.includes(x.id) || st.selection.includes(x.profileId)) ?? (sheets.length === 1 ? sheets[0] : undefined);
  if (!solid) {
    store.toast(store.t(sheets.length ? 'toast.sheet.pick' : 'toast.sheet.none'), 'error');
    return false;
  }
  const f = st.doc.features.find((x) => x.id === solid.id);
  const label = f?.name ?? 'Blech';
  const svg = flatPatternSvg(solid, label, st.lang);
  if (!svg) return false;
  const name = `${fileBase()}-${label.replace(/[^\w\-äöüÄÖÜß ]+/g, '').trim() || 'blech'}-abwicklung.dxf`;
  download(dxfBytes(sheetToDxf(svg)).buffer as ArrayBuffer, name, 'application/dxf');
  store.toast(store.t('toast.exportedCad', { name }));
  return true;
}

/** Cut list of all weldments (or the selected one) as CSV: section, quantity, length, mitre angles, weight. */
export function downloadCutList(): boolean {
  const st = store.getState();
  const frames = rebuild(st.doc).solids.filter((x) => x.frame);
  const picked = frames.filter((x) => st.selection.includes(x.id));
  const use = picked.length ? picked : frames;
  if (!use.length) {
    store.toast(store.t('toast.frame.none'), 'error');
    return false;
  }
  const csv = cutListCsv(cutList(use.map((x) => x.frame!), st.lang), st.lang);
  const name = `${fileBase()}-zuschnittsliste.csv`;
  download('\ufeff' + csv, name, 'text/csv');
  store.toast(store.t('toast.exportedCad', { name }));
  return true;
}

/** Prints the sheet (the browser's print dialog also saves PDF). */
export function printDrawing() {
  const sheet = store.getState().drawingSheet;
  if (!sheet) return;
  printSvgs(allDrawingSvgs());
}

function printSvgs(list: string[]) {
  const svgs = list.map((x) => x.replace(/^<\?xml[^>]*>\s*/, ''));
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const d = frame.contentDocument!;
  d.open();
  d.write(`<!doctype html><title>${fileBase()}</title><style>@page{size:A3 landscape;margin:0}html,body{margin:0}svg{width:420mm;height:297mm;display:block;break-after:page}svg:last-child{break-after:auto}</style>${svgs.join('')}`);
  d.close();
  setTimeout(() => {
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  }, 100);
}

async function playTour() {
  const views = store.getState().doc.views ?? [];
  if (views.length < 2) return store.toast(store.t('views.needTwo'));
  await viewport?.playTour(views);
}

async function exportVideo() {
  const views = store.getState().doc.views ?? [];
  if (views.length < 2) return store.toast(store.t('views.needTwo'));
  const name = `${fileBase()}.webm`;
  store.toast(store.t('views.recording'));
  const ok = await viewport?.recordTour(views, name);
  store.toast(store.t(ok ? 'toast.videoExported' : 'views.noVideo', { name }));
}

export function flyToView(id: string) {
  const v = (store.getState().doc.views ?? []).find((x) => x.id === id);
  if (v) viewport?.flyTo(v);
}

const view = (v: ViewName) => () => viewport?.setView(v);
/** choose the sketch plane and look straight at it (like "Normal auf" in SolidWorks) */
const plane = (p: store.WorkPlane) => () => {
  store.setWorkPlane(p);
  if (p !== 'auto') viewport?.setView(p);
};

/**
 * Sketch mode like "Skizze" in SolidWorks: on a main plane, or on a flat face of a body. The view turns
 * to look straight at it and the rectangle tool starts; every sketch goes on this plane until Esc.
 */
export function startSketch(target: Exclude<store.WorkPlane, 'auto'> | { body: string; point: [number, number, number]; normal: [number, number, number] }): boolean {
  if (typeof target === 'string') {
    store.setTool('rect');
    store.setState({ workPlane: target, planeOffset: 0, planeAngle: 0, sketchOn: { plane: target }, selection: [], subSel: [], hint: 'hint.sketchOn' });
    viewport?.setView(target);
    return true;
  }
  const [nx, ny, nz] = target.normal;
  const len = Math.hypot(nx, ny, nz) || 1;
  const n = { x: nx / len, y: ny / len, z: nz / len };
  const p = { x: target.point[0], y: target.point[1], z: target.point[2] };
  const level = Math.abs(n.y) > 0.995;
  const face = level ? null : faceAt(p, n, target.body);
  if (!level && !face) return false;
  store.setTool('rect');
  store.setState({ workPlane: 'auto', sketchOn: { face, y: level ? p.y : 0, body: target.body }, selection: [], subSel: [], pickFilter: 'body', hint: 'hint.sketchOn' });
  viewport?.lookAtFace(target.point, [n.x, n.y, n.z]);
  return true;
}

/** "Sketch" on what is picked: a flat face (face filter), or where the selected body was clicked. */
function sketchHere() {
  const s = store.getState();
  const f = s.subSel.find((x) => x.kind === 'face');
  if (f) {
    if (!f.normal || !f.center) return store.toast(store.t('toast.sketch.curved'), 'error');
    startSketch({ body: f.body, point: f.center, normal: f.normal });
    return;
  }
  const lf = s.lastFace;
  if (lf && s.selection.length === 1 && (s.selection[0] === lf.body || store.bodyIdOf(s.doc, s.selection[0]) === lf.body) && startSketch(lf)) return;
  store.toast(store.t('toast.sketch.pick'));
  store.setState({ showPlanes: true });
}

export const commands: Command[] = [
  { id: 'sketch', title: 'cmd.sketch', keywords: 'skizze erstellen neue skizze sketch new sketch zeichnen auf fläche ebene normal auf skizzieren 2d', run: sketchHere },
  { id: 'sketch.top', title: 'cmd.sketchTop', keywords: 'skizze ebene oben draufsicht sketch top plane', run: () => startSketch('top') },
  { id: 'sketch.front', title: 'cmd.sketchFront', keywords: 'skizze ebene vorne vorderansicht sketch front plane', run: () => startSketch('front') },
  { id: 'sketch.right', title: 'cmd.sketchRight', keywords: 'skizze ebene rechts seitenansicht sketch right plane', run: () => startSketch('right') },
  { id: 'showPlanes', title: 'cmd.showPlanes', keywords: 'ebenen zeigen hauptebenen oben vorne rechts referenzebenen planes show front top right', run: () => store.setState({ showPlanes: !store.getState().showPlanes }) },
  { id: 'tool.select', title: 'tool.select', keywords: 'select auswahl pointer zeiger', shortcut: 'V', run: () => store.setTool('select') },
  { id: 'allFunctions', title: 'cmd.allFunctions', keywords: 'alle funktionen übersicht was kann ich machen menü liste werkzeuge befehle all functions overview menu list tools what can i do', run: () => store.setState({ paletteOpen: true }) },
  { id: 'pick.body', title: 'cmd.pick.body', keywords: 'auswahlfilter körper ganzer körper bauteil body filter select whole', run: () => store.setPickFilter('body') },
  { id: 'pick.face', title: 'cmd.pick.face', keywords: 'auswahlfilter fläche flächen auswählen seite oberfläche face faces select surface', run: () => store.setPickFilter('face') },
  { id: 'pick.edge', title: 'cmd.pick.edge', keywords: 'auswahlfilter kante kanten auswählen linie linien eines körpers edge edges select line', run: () => store.setPickFilter('edge') },
  { id: 'pick.vertex', title: 'cmd.pick.vertex', keywords: 'auswahlfilter ecke ecken eckpunkt eckpunkte punkt punkte auswählen vertex vertices corner point select', run: () => store.setPickFilter('vertex') },
  { id: 'tool.line', title: 'tool.line', keywords: 'line linie polylinie polyline linienzug strecke zeichnen pline', shortcut: 'L', run: () => store.setTool('line') },
  { id: 'tool.arc', title: 'tool.arc', keywords: 'arc bogen kreisbogen tangential rundung curve', shortcut: 'A', run: () => store.setTool('line', 'arc') },
  { id: 'tool.rect', title: 'tool.rect', keywords: 'rectangle rechteck box skizze sketch rect', shortcut: 'R', run: () => store.setTool('rect') },
  { id: 'tool.circle', title: 'tool.circle', keywords: 'circle kreis rund radius', shortcut: 'C', run: () => store.setTool('circle') },
  { id: 'tool.polygon', title: 'cmd.polygon', keywords: 'vieleck polygon sechskant sechseck hexagon achteck octagon mehreck n-eck regelmäßig', run: () => { store.setWorkspace('model'); store.setTool('circle'); store.setState({ circleShape: 'polygon' }); } },
  { id: 'tool.ellipse', title: 'cmd.ellipse', keywords: 'ellipse oval elliptisch ellipsis', run: () => { store.setWorkspace('model'); store.setTool('circle'); store.setState({ circleShape: 'ellipse' }); } },
  { id: 'mirrorSketch', title: 'cmd.mirrorSketch', keywords: 'skizze spiegeln spiegelung mirror entities symmetrisch mittellinie achse', run: () => void store.mirrorSelectedSketches() },
  { id: 'convertEntities', title: 'cmd.convertEntities', keywords: 'elemente übernehmen kontur übernehmen kante projizieren convert entities project outline umriss fläche', run: () => void store.convertEntities() },
  { id: 'tool.slot', title: 'cmd.slot', keywords: 'langloch slot nut schlitz langlochbohrung straight slot', run: () => { store.setWorkspace('model'); store.setTool('circle'); store.setState({ circleShape: 'slot' }); } },
  { id: 'tool.rectCenter', title: 'cmd.rectCenter', keywords: 'rechteck mitte mittelpunkt center rectangle zentriert', run: () => { store.setWorkspace('model'); store.setTool('rect'); store.setState({ rectMode: 'center' }); } },
  { id: 'tool.construction', title: 'cmd.construction', keywords: 'hilfslinie construction line konstruktionslinie mittellinie centerline achse gestrichelt', run: () => { store.setWorkspace('model'); store.setTool('line'); store.setState({ construction: true }); } },
  { id: 'tool.dim', title: 'cmd.smartDim', keywords: 'bemaßen bemaßung intelligente bemaßung smart dimension maß vermaßen skizze maßlinie abstand lage position durchmesser länge dimension', shortcut: 'B', run: () => { store.setWorkspace('model'); store.setTool('dim'); } },
  { id: 'tool.measure', title: 'tool.measure', keywords: 'messen measure abstand distance winkel angle wandstärke dicke lineal ruler prüfen', shortcut: 'M', run: () => store.setTool('measure') },
  { id: 'massProps', title: 'cmd.massProps', keywords: 'masseeigenschaften mass properties gewicht masse schwerpunkt trägheit trägheitsmoment volumen oberfläche center of gravity inertia', run: () => store.setTool('measure') },
  { id: 'tool.hole', title: 'tool.hole', keywords: 'bohrung hole bohren loch gewinde senkung senkbohrung flachsenkung countersink counterbore thread bohrungsassistent hole wizard', shortcut: 'H', run: () => store.setTool('hole') },
  { id: 'tool.trim', title: 'tool.trim', keywords: 'trimmen trim stutzen abschneiden kürzen power trim löschen teilstück', shortcut: 'X', run: () => store.setTool('trim') },
  { id: 'tool.offset', title: 'tool.offset', keywords: 'offset versetzen versatz parallel abstand wandstärke kontur aufmaß', shortcut: 'O', run: () => store.setTool('offset') },
  { id: 'tool.wall', title: 'cmd.wall', keywords: 'wand wall mauer wände raum grundriss architektur revit archicad', shortcut: 'W', run: () => store.setTool('line', 'line', true) },
  { id: 'tool.room', title: 'cmd.room', keywords: 'raum room zimmer fläche grundfläche bodenplatte decke beton architektur', shortcut: 'G', run: () => store.setTool('rect', 'line', false, false, true) },
  { id: 'foil', title: 'cmd.foil', keywords: 'dachfolie folie roiguard rollguard dachbahn membran fläche zeigen roof membrane foil show', run: () => { store.setWorkspace('arch'); const faces = allRoofFaces(store.getState().doc); store.setState({ foil: !store.getState().foil }); if (faces.length && store.getState().foil) store.toast(store.t('foil.legend', { n: faces.length, a: (Math.round(faces.reduce((a, f) => a + f.area, 0) * 10) / 10).toLocaleString(store.getState().lang === 'de' ? 'de-DE' : 'en-US') })); } },
  { id: 'roiguard', title: 'cmd.roiguard', keywords: 'roiguard rollguard flächengenerator dachflächen dachbahn vorkonfektion bestellen traufe sparren', run: () => { store.setWorkspace('arch'); const faces = allRoofFaces(store.getState().doc); if (!faces.length) return store.toast(store.t('roiguard.empty')); void navigator.clipboard?.writeText(roofFacesText(faces, (s) => store.t(`roiguard.side.${s}`))).then(() => store.toast(store.t('roiguard.copied')), () => store.toast(store.t('roiguard.copyFailed'), 'error')); } },
  { id: 'importIfc', title: 'cmd.importIfc', keywords: 'ifc import öffnen laden revit archicad vectorworks allplan bim modell gebäude building model open', run: importIfcFile },
  { id: 'importPdf', title: 'cmd.importPdf', keywords: 'pdf grundriss plan architekt importieren hochladen upload haus erzeugen floor plan import', run: openPdfDialog },
  { id: 'tool.door', title: 'cmd.door', keywords: 'tür door öffnung eingang architektur', shortcut: 'D', run: () => store.setTool('door') },
  { id: 'tool.window', title: 'cmd.window', keywords: 'fenster window öffnung verglasung architektur', shortcut: 'N', run: () => store.setTool('window') },
  { id: 'addStorey', title: 'cmd.addStorey', keywords: 'geschoss etage stockwerk ebene obergeschoss storey level floor', run: () => void store.addStorey() },
  { id: 'floorSlab', title: 'cmd.floorSlab', keywords: 'bodenplatte boden platte fundament slab floor', run: () => store.addSlab('floor') },
  { id: 'ceilingSlab', title: 'cmd.ceilingSlab', keywords: 'decke geschossdecke platte slab ceiling', run: () => store.addSlab('ceiling') },
  { id: 'tool.pushpull', title: 'tool.pushpull', keywords: 'extrude extrudieren austragung linear aushebung push pull ziehen pad boss höhe', shortcut: 'P', run: () => store.setTool('pushpull') },
  { id: 'fillet', title: 'cmd.fillet', keywords: 'fillet abrunden verrunden rundung runden kante kanten radius', run: () => store.addFillet('round') },
  { id: 'chamfer', title: 'cmd.chamfer', keywords: 'chamfer fase fasen anfasen kante kanten abschrägen', run: () => store.addFillet('chamfer') },
  { id: 'union', title: 'cmd.union', keywords: 'union vereinen verschmelzen addieren kombinieren combine join boolean bool plus', run: () => store.combineBodies('union') },
  { id: 'subtract', title: 'cmd.subtract', keywords: 'subtract abziehen subtrahieren differenz minus cut ausschneiden boolean bool', run: () => store.combineBodies('subtract') },
  { id: 'intersect', title: 'cmd.intersect', keywords: 'intersect schnittmenge durchdringung common gemeinsam boolean bool', run: () => store.combineBodies('intersect') },
  { id: 'roundCorners', title: 'cmd.roundCorners', keywords: 'ecken abrunden eckenradius skizzenverrundung sketch fillet corner radius rund', run: () => store.roundSketchCorners() },
  { id: 'dome', title: 'cmd.dome', keywords: 'kuppel dome wölbung gewölbt kugelig rund oben deckel bombiert', run: () => store.addDome() },
  { id: 'rib', title: 'cmd.rib', keywords: 'rippe rib versteifung steg verstärkung stütze knotenblech', run: () => store.addRib() },
  { id: 'shell', title: 'cmd.shell', keywords: 'shell aushöhlen wandstärke hohl schale gefäß wand', run: () => store.addShell() },
  { id: 'mirror', title: 'cmd.mirror', keywords: 'mirror spiegeln spiegelung symmetrie symmetrisch', run: () => store.addPattern('mirror') },
  { id: 'linearPattern', title: 'cmd.linearPattern', keywords: 'pattern muster reihe linear array anordnung kopieren vervielfältigen rechteckmuster', run: () => store.addPattern('linear') },
  { id: 'pointPattern', title: 'cmd.pointPattern', keywords: 'muster punkte skizzenpunkte punktmuster an punkten kopieren pattern sketch points driven', run: () => store.addPathPattern('points') },
  { id: 'moveFace', title: 'cmd.moveFace', keywords: 'fläche verschieben fläche bewegen direkt bearbeiten versetzen fläche ziehen move face offset face direct edit push pull face', run: () => store.moveFacePicked() },
  { id: 'mold', title: 'cmd.mold', keywords: 'form formenbau gussform spritzguss werkzeug kern kavität formnest trennebene negativ abformen gießen mould mold core cavity parting injection casting tooling', run: () => store.addMold() },
  { id: 'split', title: 'cmd.split', keywords: 'teilen körper teilen trennen schneiden aufteilen zerschneiden halbieren schnitt split body cut plane divide trim', run: () => store.addSplit() },
  { id: 'curvePattern', title: 'cmd.curvePattern', keywords: 'muster kurve entlang kurve linie pfad kurvenmuster kopieren pattern along curve path', run: () => store.addPathPattern('curve') },
  { id: 'circularPattern', title: 'cmd.circularPattern', keywords: 'pattern muster kreis kreismuster polar circular array rund kopieren drehen', run: () => store.addPattern('circular') },
  { id: 'addLayer', title: 'cmd.addLayer', keywords: 'layer ebene ebenen folie schicht neu', run: () => void store.addLayer() },
  { id: 'addVariable', title: 'cmd.addVariable', keywords: 'variable variablen parameter formel formula gleichung equation global maß', run: () => void store.addVariable() },
  { id: 'undo', title: 'cmd.undo', keywords: 'undo rückgängig zurück', shortcut: 'Ctrl+Z', run: store.undo },
  { id: 'redo', title: 'cmd.redo', keywords: 'redo wiederherstellen vor', shortcut: 'Ctrl+Shift+Z', run: store.redo },
  { id: 'delete', title: 'cmd.delete', keywords: 'delete löschen entfernen erase', shortcut: 'Entf', run: store.deleteSelection },
  { id: 'selectAll', title: 'cmd.selectAll', keywords: 'select all alles', shortcut: 'Ctrl+A', run: store.selectAll },
  { id: 'view.top', title: 'cmd.viewTop', keywords: 'top oben draufsicht grundriss plan', run: view('top') },
  { id: 'view.front', title: 'cmd.viewFront', keywords: 'front vorne vorderansicht', run: view('front') },
  { id: 'view.right', title: 'cmd.viewRight', keywords: 'right rechts seitenansicht', run: view('right') },
  { id: 'plane.auto', title: 'plane.auto.title', keywords: 'ebene skizzenebene automatisch fläche plane auto face', run: plane('auto') },
  { id: 'plane.top', title: 'plane.top.title', keywords: 'ebene skizzenebene oben draufsicht boden xz top plane', run: plane('top') },
  { id: 'plane.front', title: 'plane.front.title', keywords: 'ebene skizzenebene vorne vorderansicht xy front plane', run: plane('front') },
  { id: 'plane.right', title: 'plane.right.title', keywords: 'ebene skizzenebene rechts seitenansicht yz right plane', run: plane('right') },
  { id: 'view.iso', title: 'cmd.viewIso', keywords: 'iso isometrisch perspektive home', run: view('iso') },
  { id: 'zoomFit', title: 'cmd.zoomFit', keywords: 'zoom fit extents alles zeigen einpassen', shortcut: 'F', run: () => viewport?.zoomToFit() },
  { id: 'new', title: 'cmd.new', keywords: 'new neu neues teil leeren leer anfangen start blank part', shortcut: 'Ctrl+Alt+N', run: () => void newPartKeepingOld() },
  { id: 'open', title: 'cmd.open', keywords: 'open öffnen laden import', shortcut: 'Ctrl+O', run: openFileDialog },
  {
    id: 'save', title: 'cmd.save', keywords: 'save speichern sichern download', shortcut: 'Ctrl+S',
    run: () => {
      const name = `${fileBase()}.forma`;
      const data = serialize(store.getState().doc);
      download(data, name);
      rememberRecent(name, data);
      store.toast(store.t('toast.saved', { name }));
    },
  },
  {
    id: 'exportGlb', title: 'cmd.exportGlb', keywords: 'export glb gltf 3d ar',
    run: () => {
      viewport?.exportGlb(`${fileBase()}.glb`);
      store.toast(store.t('toast.exported'));
    },
  },
  {
    id: 'exportDxf', title: 'cmd.exportDxf', keywords: 'export dxf dwg autocad grundriss 2d plan zeichnung',
    run: () => {
      const name = `${fileBase()}.dxf`;
      download(exportDxf(store.getState().doc), name, 'image/vnd.dxf');
      store.toast(store.t('toast.saved', { name }));
    },
  },
  {
    id: 'exportPlan', title: 'cmd.exportPlan', keywords: 'grundriss plan floor plan svg zeichnung drucken print 1:100 architektur',
    run: () => {
      const s = store.getState();
      const st = storeysOf(s.doc).find((x) => x.id === s.activeStorey) ?? storeysOf(s.doc)[0];
      const stName = st.name || store.t('storey.ground');
      const name = `${fileBase()}-${stName}.svg`.replace(/\s+/g, '-');
      const svg = exportPlanSvg(s.doc, st.id, {
        title: s.doc.name || store.t('app.untitled'),
        storey: `${store.t('plan.floorPlan')} ${stName}`,
        scale: 'M 1:100',
        date: new Date().toLocaleDateString(s.lang === 'de' ? 'de-DE' : 'en-GB'),
        area: (m2) => `${s.lang === 'de' ? m2.replace('.', ',') : m2} m²`,
        length: (m) => formatLength(m, 'm', s.lang),
      });
      download(svg, name, 'image/svg+xml');
      store.toast(store.t('toast.saved', { name }));
    },
  },
  { id: 'box', title: 'cmd.box', keywords: 'quader würfel kiste box block klotz kasten grundkörper körper cube cuboid primitive', run: () => void store.addPrimitive('box') },
  { id: 'cylinder', title: 'cmd.cylinder', keywords: 'zylinder rundstab stange säule scheibe dose walze grundkörper körper cylinder rod disc column primitive', run: () => void store.addPrimitive('cylinder') },
  { id: 'sphere', title: 'cmd.sphere', keywords: 'kugel ball globus grundkörper körper sphere primitive', run: () => void store.addPrimitive('sphere') },
  { id: 'cone', title: 'cmd.cone', keywords: 'kegel konus spitze trichter grundkörper körper cone primitive', run: () => void store.addPrimitive('cone') },
  ...EXAMPLES.map((e) => ({ id: `example.${e.id}`, title: `cmd.example.${e.id}` as MessageKey, keywords: 'beispiel beispiele vorlage muster demo zeigen fertig modell example sample template', run: () => void openExampleKeepingOld(e.id) })),
  { id: 'revolve', title: 'cmd.revolve', keywords: 'drehen drehkörper revolve lathe rotation drehteil rotationskörper vase', run: () => void store.addRevolve() },
  { id: 'tool.spline', title: 'cmd.spline', keywords: 'spline kurve curve bezier nurbs freiform glatt smooth', shortcut: 'S', run: () => store.setTool('line', 'line', false, true) },
  { id: 'sheetMetal', title: 'cmd.sheetMetal', keywords: 'blech blechteil kantteil abkanten biegen winkel profil sheet metal bend flange flansch bracket halter', run: () => void store.addSheetMetal() },
  { id: 'sheetFlange', title: 'cmd.sheetFlange', keywords: 'lasche kantenlasche flansch abkanten kante umbiegen bördeln edge flange tab sheet metal blech', run: () => void store.addSheetFlange() },
  { id: 'flatPattern', title: 'cmd.flatPattern', keywords: 'abwicklung zuschnitt laser biegelinie flat pattern unfold blank dxf blech', run: () => void downloadFlatPattern() },
  { id: 'frame', title: 'cmd.frame', keywords: 'schweißkonstruktion schweissen rahmen gestell profil stahlbau rohr vierkantrohr ipe träger winkel weldment frame structure member tube beam', run: () => void store.addFrame() },
  { id: 'cutList', title: 'cmd.cutList', keywords: 'zuschnittsliste zuschnitt sägeliste schnittliste cut list stückliste profile länge gehrung', run: () => void downloadCutList() },
  { id: 'simulate', title: 'cmd.simulate', keywords: 'festigkeit fem simulation statik spannung belastung durchbiegung verformung sicherheit tragfähigkeit eigenfrequenz eigenform schwingung resonanz modalanalyse stress analysis strength load deflection safety factor natural frequency modal vibration resonance', run: () => void store.openStudy() },
  { id: 'sweep', title: 'cmd.sweep', keywords: 'sweep pfad path rohr pipe handlauf gesims extrude along entlang', run: () => void store.addSweep() },
  { id: 'surface', title: 'cmd.surface', keywords: 'fläche begrenzungsfläche freiformfläche verdicken schale dachfläche gekrümmt zwischen zwei linien boundary surface thicken shell curved panel', run: () => void store.addLoft() },
  { id: 'loft', title: 'cmd.loft', keywords: 'loft ausformen ausformung übergang skin blend verbinden', run: () => void store.addLoft() },
  { id: 'roof', title: 'cmd.roof', keywords: 'dach roof satteldach pultdach flachdach giebel gable', run: () => store.addRoof('gable') },
  { id: 'dormer', title: 'cmd.dormer', keywords: 'gaube gauben dormer schleppgaube satteldachgaube giebelgaube walmgaube flachdachgaube dachgaube', run: () => { store.setWorkspace('arch'); store.addDormer(); } },
  { id: 'tool.stair', title: 'cmd.stair', keywords: 'treppe stair stairs stufen steps aufgang', shortcut: 'T', run: () => store.setTool('stair') },
  {
    id: 'suppress', title: 'cmd.suppress', keywords: 'unterdrücken ausschalten deaktivieren suppress disable feature schritt aus ein',
    run: () => store.toggleSuppress(store.getState().selection),
  },
  {
    id: 'rollbackHere', title: 'cmd.rollbackHere', keywords: 'zurückrollen rollback zeitleiste baum feature tree früherer stand einfügen',
    run: () => {
      const id = store.getState().selection[0];
      if (id) store.rollbackAfter(id);
    },
  },
  { id: 'rollForward', title: 'cmd.rollForward', keywords: 'vorrollen rollback ende zeitleiste alles zeigen roll forward', run: () => store.setRollback(null) },
  { id: 'importDxf', title: 'cmd.importDxf', keywords: 'import dxf dwg autocad grundriss einlesen laden 2d plan', run: openFileDialog },
  {
    id: 'exportImage', title: 'cmd.exportImage', keywords: 'bild image png rendering foto screenshot export visualisierung',
    run: () => {
      const name = `${fileBase()}.png`;
      void viewport?.exportImage(name, 2).then(() => store.toast(store.t('toast.imageExported', { name })));
    },
  },
  { id: 'archSheet', title: 'cmd.archSheet', keywords: 'ansichten schnitt fassade ansicht süd nord ost west schnitt a-a höhenkoten bauplan eingabeplan elevations section facade', run: () => void makeArchSheet() },
  { id: 'drawingSection', title: 'cmd.drawingSection', keywords: 'schnitt a-a schnittansicht schraffur zeichnung section view hatching drawing', run: () => void makeDrawing(true) },
  { id: 'drawing', title: 'cmd.drawing', keywords: 'zeichnung technische zeichnung werkstattzeichnung ansichten blatt drawing sheet blueprint 2d drucken pdf vorderansicht draufsicht', run: () => void makeDrawing() },
  { id: 'addPart', title: 'cmd.addPart', keywords: 'bauteil baugruppe part assembly gruppe group komponente component zusammenfassen', run: () => void store.addPart() },
  { id: 'partCopy', title: 'cmd.partCopy', keywords: 'kopie kopieren instanz instanzen bauteil vervielfältigen duplizieren baugruppe copy instance duplicate part assembly', run: () => {
    const st = store.getState();
    const part = (st.doc.parts ?? []).find((p) => p.bodies.some((b) => st.selection.includes(b)));
    if (part) store.addPartCopy(part.id);
    else store.toast(store.t('parts.copy.none'), 'error');
  } },
  { id: 'stdParts', title: 'cmd.stdParts', keywords: 'normteile normteil schraube schrauben mutter muttern scheibe unterlegscheibe zylinderschraube sechskant din iso 4017 4762 4032 7089 m8 toolbox standard parts bolt screw nut washer library normteil-bibliothek werkzeugbank bibliothek katalog lager kugellager wälzlager zahnrad kettenrad riemenscheibe passfeder sicherungsring stift bolzen o-ring dichtung flansch rohr profil hutschiene klemme motor zylinder bearing gear sprocket pulley key circlip pin seal flange pipe rail', run: () => store.setState({ stdParts: true }) },
  { id: 'roofFrame', title: 'cmd.roofFrame', keywords: 'dachstuhl dachkonstruktion zimmerer zimmerei abbund sparren pfette pfetten fußpfette mittelpfette firstpfette pfettendach walmdach satteldach gratsparren schifter kehlbalken zange zangen stiel kopfband holzliste roof frame timber framing rafter rafters purlin ridge hip roof jack rafter collar tie post knee brace timber list carpenter', run: () => store.setState({ roofFrameOpen: true }) },
  { id: 'plant', title: 'cmd.plant', keywords: 'anlagenbau rohrleitung rohrleitungen rohr pumpe behälter tank kreislauf kühlwasser umfüllen wärmetauscher wärmeübertrager armatur ventil kugelhahn flansch dn pn nennweite druckverlust förderhöhe npsh process plant piping pipe pump tank vessel cooling circuit transfer heat exchanger valve flange pressure drop head', run: () => store.setState({ plantOpen: true }) },
  { id: 'pid', title: 'cmd.pid', keywords: 'r&i ri fließschema rohrleitungs und instrumentenfließschema pid p&id iso 10628 rohrleitungsliste messstellen instrumente iec 62424 piping and instrumentation diagram line list', run: openPid },
  { id: 'cabinet', title: 'cmd.cabinet', keywords: 'schaltschrank schrank elektro elektrik montageplatte hutschiene kabelkanal klemmen klemmleiste bestückung aufbau wärme verlustleistung lüfter kühlgerät en 61439 control cabinet enclosure panel layout din rail wire duct terminals heat losses cooling', run: () => void placeCabinet() },
  { id: 'schematic', title: 'cmd.schematic', keywords: 'stromlaufplan schaltplan elektroplan elektrik elektro eplan iec 60617 81346 hauptstromkreis motor schütz motorschutz not-halt sicherheitsschaltgerät sps karte klemmen betriebsmittelliste circuit diagram wiring diagram schematic electrical main circuit contactor emergency stop device list', run: openSchematic },
  { id: 'plc', title: 'cmd.plc', keywords: 'sps plc steuerung elektrik elektro signale signalliste ein ausgänge e/a io zuordnungsliste grafcet ablaufsteuerung schrittkette bmk betriebsmittelkennzeichen iec 81346 sensor ventil schütz taster not-halt virtuelle inbetriebnahme signals inputs outputs sequence step chain electrical virtual commissioning', run: () => store.openPlc() },
  { id: 'calc', title: 'cmd.calc', keywords: 'rechner berechnen berechnung maßkette toleranzkette toleranzrechnung schraube schraubenberechnung vdi 2230 vorspannkraft anziehdrehmoment lager lebensdauer l10 iso 281 welle wellenberechnung torsion biegung festigkeit calculator tolerance stack bolt preload torque bearing life shaft strength', run: () => store.openCalc() },
  { id: 'designCheck', title: 'cmd.designCheck', keywords: 'konstruktion prüfen konstruktionsprüfung prüfung freigabe design checker dfm fertigungsgerecht wandstärke randabstand kernloch einschraubtiefe gewinde bohrung kollision fehler check design review release manufacturability wall thickness edge distance tap drill thread engagement', run: () => void runDesignCheck() },
  { id: 'collisions', title: 'cmd.collisions', keywords: 'kollision kollisionen prüfen überschneidung durchdringung interferenz überlappen collision interference clash check baugruppe', run: () => void checkCollisions() },
  { id: 'bom', title: 'cmd.bom', keywords: 'stückliste bom bill of materials teileliste masse gewicht volumen mengen liste csv excel', run: () => void showBom() },
  {
    id: 'explode', title: 'cmd.explode', keywords: 'explosionsansicht explode exploded view auseinander baugruppe',
    run: () => store.setState({ explode: store.getState().explode > 0 ? 0 : 0.6 }),
  },
  { id: 'macros', title: 'cmd.macros', keywords: 'makro makros skript script programmieren api code javascript automatisieren schleife macro automation', run: () => openMacros() },
  { id: 'installApp', title: 'cmd.installApp', keywords: 'installieren app offline desktop startmenü dock ohne internet install pwa standalone', run: () => void installApp() },
  { id: 'saveVersion', title: 'cmd.saveVersion', keywords: 'version speichern stand revision freigabe sichern snapshot release revision save checkpoint', run: () => void saveVersionNow() },
  { id: 'saveView', title: 'cmd.saveView', keywords: 'ansicht speichern kamera view save station szene scene bookmark', run: () => { if (viewport) store.addView(viewport.cameraView()); } },
  { id: 'playTour', title: 'cmd.playTour', keywords: 'kamerafahrt abspielen tour flug animation flythrough walkthrough play', run: () => void playTour() },
  { id: 'exportVideo', title: 'cmd.exportVideo', keywords: 'video export film kamerafahrt webm mp4 animation flythrough aufnehmen record', run: () => void exportVideo() },
  { id: 'webTension', title: 'cmd.webTension', keywords: 'bahnzug bahnspannung zugspannung bahn folie papier band coil wickler abwickler tänzer walzen dehnung verstreckung schlupf zugzonen bahnlauf web tension film strip winder unwinder dancer rollers strain draw slip tension zones', run: () => store.openWeb() },
  { id: 'flowSim', title: 'cmd.flowSim', keywords: 'materialfluss taktzeit takt engpass puffer durchsatz ausbringung stückzahl schicht oee durchlaufzeit wip produktion ablauf simulation fertigung linie material flow takt bottleneck buffer throughput output shift lead time production line simulation', run: () => store.openFlow() },
  { id: 'motion', title: 'cmd.motion', keywords: 'bewegung bewegungsstudie simulation simulieren animation abspielen ablauf takt taktzeit gelenke drehen kinematik motion study play animate sequence cycle time kinematics', run: () => store.openMotion() },
  { id: 'machine', title: 'cmd.machine', keywords: 'maschine vorlage maschinenbau anlage linie klebeband rollenschneider umwickler fertigung produktion layout halle machine template slitter rewinder tape line production plant', run: () => store.setState({ machineOpen: true }) },
  { id: 'fixPart', title: 'cmd.fixPart', keywords: 'fixieren lösen festsetzen sperren verschieben verhindern bauteil fix float lock unlock part', run: () => void store.toggleFixed() },
  { id: 'stickyTool', title: 'cmd.stickyTool', keywords: 'werkzeug aktiv lassen beibehalten zurück auswählen einstellungen keep tool sticky select after', run: () => { store.setStickyTool(!store.getState().stickyTool); store.toast(store.t(store.getState().stickyTool ? 'toast.stickyOn' : 'toast.stickyOff')); } },
  { id: 'labels', title: 'cmd.labels', keywords: 'beschriftung bauteilnamen namen schilder etiketten positionsnummern hinweislinien callouts labels part names tags annotate', run: () => store.setState({ labels: !store.getState().labels }) },
  { id: 'zebra', title: 'cmd.zebra', keywords: 'zebra streifen krümmung curvature analyse analysis stetigkeit continuity glatt', run: () => store.setState({ zebra: !store.getState().zebra, analysis: null }) },
  { id: 'draftAnalysis', title: 'cmd.draftAnalysis', keywords: 'formschräge entformung entformbar hinterschnitt spritzguss guss form auszugsschräge draft analysis undercut mould mold injection', run: () => store.toggleAnalysis('draft') },
  { id: 'curvatureAnalysis', title: 'cmd.curvatureAnalysis', keywords: 'krümmung radius krümmungsanalyse farben kurvatur curvature analysis radius colour', run: () => store.toggleAnalysis('curvature') },
  {
    id: 'subd', title: 'cmd.subd', keywords: 'subd unterteilung glätten smooth subdivision catmull organisch weich freiform',
    run: () => {
      const doc = store.getState().doc;
      const id = store.bodyIdOf(doc, store.getState().selection[0] ?? '');
      const f = id ? doc.features.find((x) => x.id === id) : undefined;
      if (f?.type !== 'pushpull') return store.toast(store.t('subd.select'));
      store.editFeature(f.id, { subd: f.subd ? undefined : { levels: 3, crease: true } });
    },
  },
  { id: 'photo', title: 'cmd.photo', keywords: 'rendern render fotorealistisch raytracing pathtracing vray enscape lumion twinmotion keyshot foto', run: () => store.setPhoto(!store.getState().photo) },
  { id: 'sun', title: 'cmd.sun', keywords: 'sonne sun licht schatten uhrzeit light shadow tageszeit', run: () => store.setState({ sunHour: store.getState().sunHour === null ? 14 : null }) },
  {
    id: 'section', title: 'cmd.section', keywords: 'schnitt section clip schnittebene grundriss ansicht cut',
    run: () => store.setState({ section: store.getState().section ? null : { axis: 'y', pos: Math.round((store.activeElevation() + 1) * 100) / 100 } }),
  },
  { id: 'shareLink', title: 'cmd.shareLink', keywords: 'teilen share link url senden schicken kollaboration zusammenarbeit kunde kollegen', run: () => void copyShareLink() },
  { id: 'exportIfc', title: 'cmd.exportIfc', keywords: 'ifc bim export revit archicad allplan vectorworks austausch openbim', run: () => void exportIfcFile() },
  { id: 'exportStep', title: 'cmd.exportStep', keywords: 'export step stp cad solidworks fusion inventor austausch', run: () => void exportCad('step') },
  { id: 'exportStl', title: 'cmd.exportStl', keywords: 'export stl 3d druck print drucker slicer', run: () => void exportCad('stl') },
  { id: 'export3mf', title: 'cmd.export3mf', keywords: 'export 3mf 3d-druck druck print drucker slicer prusa bambu cura farbe', run: () => void export3mf(download, fileBase()) },
  { id: 'cam', title: 'cmd.cam', keywords: 'fräsen cnc cam fräse tasche kontur g-code gcode nc werkzeugweg bahn router mill milling pocket contour toolpath', run: () => store.openCam() },
  { id: 'exportGcode', title: 'cmd.exportGcode', keywords: 'g-code gcode nc cnc fräse fräsen export grbl mill', run: () => exportGcode() },
  { id: 'print3d', title: 'cmd.print3d', keywords: '3d-druck drucken drucker druckvorbereitung überhang stützen filament gewicht bett passt print printing printer overhang supports slicer prepare', run: () => openPrint() },
  { id: 'importCad', title: 'cmd.importCad', keywords: 'step stp stl import einlesen laden öffnen solidworks inventor fusion creo catia nx zulieferer bauteil cad modell 3d datei', run: importCadDialog },
  { id: 'stage', title: 'cmd.stage', keywords: 'umgebung hintergrund studio boden wiese himmel gras halle bühne schneller ruckelt background environment stage meadow sky hall floor scenery', run: () => store.setStage(!viewport?.stageOn) },
  { id: 'depthShade', title: 'cmd.depthShade', keywords: 'tiefenschatten umgebungsverdeckung ambient occlusion ao schatten ecken darstellung grafik qualität realistisch schneller ruckelt shade graphics quality performance', run: () => store.toggleDepthShade() },
  { id: 'theme', title: 'cmd.theme', keywords: 'theme dark light hell dunkel nacht', run: () => store.setTheme(store.getState().theme === 'dark' ? 'light' : 'dark') },
  { id: 'lang', title: 'cmd.lang', keywords: 'language sprache english deutsch', run: () => store.setLang(store.getState().lang === 'de' ? 'en' : 'de') },
  { id: 'units', title: 'cmd.units', keywords: 'units einheit meter millimeter zentimeter', run: store.cycleUnit },
  ...(['forma', 'solidworks', 'fusion', 'autocad', 'blender', 'sketchup'] as const).map((preset) => ({
    id: `nav.${preset}`,
    title: `cmd.nav.${preset}` as MessageKey,
    keywords: `navigation maus mouse steuerung orbit ${preset}`,
    run: () => {
      store.setNavPreset(preset);
      store.toast(store.t(`nav.${preset}`));
    },
  })),
  { id: 'tutorial', title: 'cmd.tutorial', keywords: 'tutorial lernen hilfe start', run: () => store.setTutorialStep(0) },
  { id: 'level', title: 'cmd.level', keywords: 'einfach profi anfänger einsteiger experte modus ansicht vereinfachen alle werkzeuge simple pro beginner expert mode', run: () => store.setLevel(store.getState().level === 'simple' ? 'pro' : 'simple') },
  { id: 'pinPanels', title: 'cmd.pinPanels', keywords: 'zeitleiste eigenschaften anheften feststecken seitenleisten offen lassen pin panels dock timeline properties', run: () => store.setPinned(!store.getState().pinned) },
  { id: 'undoList', title: 'cmd.undoList', keywords: 'verlauf history undo liste rückgängig schritte zurück springen', shortcut: 'Ctrl+Alt+Z', run: () => store.setState({ undoListOpen: !store.getState().undoListOpen }) },
  { id: 'togglePanels', title: 'cmd.togglePanels', keywords: 'panels ausblenden einblenden vollbild fokus hide show fullscreen zen seitenleisten', shortcut: 'Ctrl+.', run: () => store.setState({ panelsHidden: !store.getState().panelsHidden }) },
  {
    id: 'readDrawing',
    title: 'cmd.readDrawing',
    keywords: 'zeichnung lesen technische zeichnung plan pdf foto scan nachbauen ki ai read drawing blueprint build from drawing werkstattzeichnung bauplan abbundplan',
    run: () => {
      const lang = store.getState().lang;
      const q = translate(lang, 'ai.drawing.ask');
      store.setState({ assistantOpen: true });
      void import('../ai/drawingAttach').then((m) => m.askAboutDrawing(q, (name) => `${q} (${translate(lang, 'ai.drawing.file')}: ${name})`));
    },
  },
  { id: 'assistant', title: 'cmd.assistant', keywords: 'ki ai assistent assistant claude chat frage fragen hilfe ändern automatisch sprache text', shortcut: 'Ctrl+J', run: () => store.setState({ assistantOpen: !store.getState().assistantOpen, macroOpen: false }) },
  { id: 'help', title: 'cmd.help', keywords: 'help hilfe shortcuts tastenkürzel', shortcut: '?', run: () => store.setState({ helpOpen: true }) },
];

export function runCommand(id: string) {
  commands.find((c) => c.id === id)?.run();
}
store.setCommandRunner(runCommand);

/** Simple ranked search over title + synonyms. */
/** Groups for browsing every function (palette with nothing typed, "All functions" button). */
export const COMMAND_GROUPS: { id: string; title: MessageKey; ids: string[] }[] = [
  { id: 'sketch', title: 'group.sketch', ids: ['sketch', 'sketch.top', 'sketch.front', 'sketch.right', 'showPlanes', 'tool.line', 'tool.arc', 'tool.spline', 'tool.rect', 'tool.rectCenter', 'tool.circle', 'tool.polygon', 'tool.slot', 'tool.ellipse', 'mirrorSketch', 'convertEntities', 'tool.construction', 'tool.offset', 'tool.trim', 'tool.dim', 'roundCorners', 'plane.auto', 'plane.top', 'plane.front', 'plane.right'] },
  { id: 'solid', title: 'group.solid', ids: ['box', 'cylinder', 'sphere', 'cone', 'tool.pushpull', 'revolve', 'sweep', 'loft', 'surface', 'dome', 'rib', 'sheetMetal', 'sheetFlange', 'flatPattern', 'frame', 'cutList'] },
  { id: 'modify', title: 'group.modify', ids: ['fillet', 'chamfer', 'shell', 'tool.hole', 'mirror', 'linearPattern', 'circularPattern', 'pointPattern', 'curvePattern', 'split', 'moveFace', 'mold', 'union', 'subtract', 'intersect'] },
  { id: 'select', title: 'group.select', ids: ['tool.select', 'pick.body', 'pick.face', 'pick.edge', 'pick.vertex', 'selectAll', 'delete', 'tool.measure', 'massProps'] },
  { id: 'arch', title: 'group.arch', ids: ['tool.wall', 'tool.room', 'tool.door', 'tool.window', 'tool.stair', 'roof', 'dormer', 'roofFrame', 'floorSlab', 'ceilingSlab', 'addStorey', 'archSheet', 'importPdf', 'importIfc', 'exportIfc', 'roiguard', 'foil'] },
  { id: 'assembly', title: 'group.assembly', ids: ['machine', 'addPart', 'partCopy', 'stdParts', 'fixPart', 'motion', 'plc', 'schematic', 'cabinet', 'plant', 'pid', 'designCheck', 'calc', 'collisions', 'simulate', 'bom', 'drawing', 'drawingSection'] },
  { id: 'view', title: 'group.view', ids: ['view.iso', 'view.top', 'view.front', 'view.right', 'zoomFit', 'saveView', 'playTour', 'labels', 'zebra', 'draftAnalysis', 'curvatureAnalysis', 'photo', 'sun', 'stage', 'depthShade', 'theme', 'togglePanels'] },
  { id: 'file', title: 'group.file', ids: ['new', 'open', 'importCad', 'importDxf', 'exportStep', 'exportStl', 'export3mf', 'print3d', 'cam', 'exportGcode', 'exportVideo', 'shareLink', ...EXAMPLES.map((e) => `example.${e.id}`)] },
];

/** Every command in its group, the rest under "More". */
export function groupedCommands(): { id: string; title: MessageKey; items: Command[] }[] {
  const byId = new Map(commands.map((c) => [c.id, c]));
  const used = new Set<string>();
  const groups = COMMAND_GROUPS.map((g) => {
    const items = g.ids.map((id) => byId.get(id)).filter((c): c is Command => !!c);
    items.forEach((c) => used.add(c.id));
    return { id: g.id, title: g.title, items };
  });
  const rest = commands.filter((c) => !used.has(c.id));
  return [...groups, { id: 'more', title: 'group.more' as MessageKey, items: rest }];
}

export function searchCommands(query: string, translate: (k: MessageKey) => string): Command[] {
  const q = questionWords(query.trim());
  if (!q) return commands;
  const words = q.split(/\s+/);
  return commands
    .map((c) => {
      const title = translate(c.title).toLowerCase();
      const hay = `${title} ${c.keywords}`;
      if (!words.every((w) => hay.includes(w))) return null;
      // whole query in the title first, then commands whose title holds more of the words
      const score = (title.startsWith(q) ? 0 : title.includes(q) ? 1 : 2) + words.filter((w) => !title.includes(w)).length / (words.length + 1);
      // "kiste" as a synonym of its own comes before words that only contain it
      const whole = new Set(hay.split(/\s+/));
      const part = words.some((w) => !whole.has(w)) ? 0.4 : 0;
      return { c, score: score + part };
    })
    .filter((x): x is { c: Command; score: number } => x !== null)
    .sort((a, b) => a.score - b.score)
    .map((x) => x.c);
}
