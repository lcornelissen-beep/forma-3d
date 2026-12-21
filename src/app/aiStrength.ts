/**
 * Strength check started by the assistant: supports and load are picked by side of the body
 * (no clicking), the study is stored in the model (one undo step) and run like from the panel.
 */
import * as store from '../core/store';
import { rebuild } from '../core/rebuild';
import { BODY_SIDES, sideFace, type BodySide } from '../core/femPick';
import { FEM_MATERIALS, femMaterial } from '../core/fem';
import type { LoadDir, Study } from '../core/model';
import type { ToolOutcome } from '../ai/assistant';
import { bodyMesh, runStudy } from './simulation';

const DIRS: LoadDir[] = ['down', 'up', 'normal', '+x', '-x', '+z', '-z'];
const fail = (result: string): ToolOutcome => ({ summary: '', result, isError: true });

export async function aiStrengthCheck(o: Record<string, unknown>): Promise<ToolOutcome> {
  const doc = store.getState().doc;
  const solid = rebuild(doc).solids.find((x) => x.id === o.body && !x.copyOf);
  if (!solid) return fail(`${String(o.body)} is not a body.`);
  const fixed = Array.isArray(o.fixed) ? (o.fixed as unknown[]) : [];
  if (!fixed.length || !fixed.every((x): x is BodySide => BODY_SIDES.includes(x as BodySide))) return fail(`fixed must list sides: ${BODY_SIDES.join(', ')}.`);
  const loadSide = o.load_side as BodySide;
  if (!BODY_SIDES.includes(loadSide)) return fail(`load_side must be one of ${BODY_SIDES.join(', ')}.`);
  const force = Number(o.force_n);
  if (!(force > 0) || !Number.isFinite(force)) return fail('force_n must be a positive number of newtons.');
  const dir = o.direction as LoadDir;
  if (!DIRS.includes(dir)) return fail(`direction must be one of ${DIRS.join(', ')}.`);
  if (o.material !== undefined && !(typeof o.material === 'string' && (o.material === 'steel' || femMaterial(o.material).id !== 'steel'))) return fail(`material must be a library material with strength values, e.g. ${Object.keys(FEM_MATERIALS).join(', ')}, s355, c45, 42crmo4, 1.4301, 6082, 7075, pa6, pom-c.`);
  let tris: Float32Array;
  try {
    tris = (await bodyMesh(doc, solid)).tris;
  } catch {
    return fail('The body could not be meshed for the check.');
  }
  const fixtures = fixed.map((s) => sideFace(tris, s));
  if (fixtures.some((f) => !f)) return fail('A held side has no flat face.');
  const load = sideFace(tris, loadSide);
  if (!load) return fail('The loaded side has no flat face.');
  const name = doc.features.find((f) => f.id === solid.id)?.name ?? solid.id;
  const material = (o.material as string | undefined) ?? solid.material;
  const study: Study = { body: solid.id, fixtures: fixtures.map((f) => f!), loads: [{ ...load, force, dir }], ...(material ? { material } : {}), fineness: 'medium' };
  store.commit({ ...doc, study });
  store.setState({ femOpen: true, assistantOpen: true, macroOpen: false, pickFilter: 'face', selection: [], subSel: [] });
  const ok = await runStudy('static');
  const sum = store.getState().fem.summary;
  if (!ok || !sum) return fail(`The check did not finish${store.getState().fem.error ? ` (${store.getState().fem.error})` : ''}.`);
  const mpa = (pa: number) => (pa / 1e6).toFixed(pa < 1e7 ? 1 : 0);
  const mm = (m: number) => (m * 1000).toFixed(m < 0.001 ? 3 : 2);
  const text = `${name}: max ${mpa(sum.maxVm)} MPa von Mises, yield ${mpa(sum.yield)} MPa (${sum.material}), safety ${sum.safety.toFixed(2)}, max deflection ${mm(sum.maxDisp)} mm, ${sum.cells} cubes of ${mm(sum.h)} mm${sum.converged ? '' : ', not fully converged'}.`;
  return { summary: `${name}: ${mpa(sum.maxVm)} MPa, S = ${sum.safety.toFixed(1)}`, result: text + ' The stress colours are shown on the body.', isError: false };
}
