/**
 * The standard parts library ("Normteile", like the SolidWorks Toolbox): all items, search and
 * building one item into features + an assembly part.
 */
import { newId, type FormaDocument, type Part, type Vec2 } from '../model';
import { PartBuilder } from './build';
import { DRIVES } from './drives';
import { ELEMENTS } from './elements';
import { FASTENERS } from './fasteners';
import { DIM_LABELS, TB_CATS, type TbCat, type TbItem } from './types';

export { DIM_LABELS, TB_CATS, type TbCat, type TbItem };

export const TOOLBOX: TbItem[] = [...FASTENERS, ...ELEMENTS, ...DRIVES];

export function tbItem(id: string): TbItem | undefined {
  return TOOLBOX.find((x) => x.id === id);
}

/** Default values of the item's choices for a size. */
export function tbDefaults(item: TbItem, size: string): Record<string, number> {
  const p: Record<string, number> = {};
  for (const q of item.params ?? []) p[q.key] = q.def(size);
  return p;
}

/** Keeps given choices that exist for this size, fills in the rest. */
export function tbParams(item: TbItem, size: string, given: Record<string, unknown> = {}): Record<string, number> {
  const p = tbDefaults(item, size);
  for (const q of item.params ?? []) {
    const v = given[q.key];
    if (typeof v === 'number' && Number.isFinite(v)) {
      const vals = q.values(size);
      // nearest allowed value (the AI may ask for 33 mm: take 35)
      p[q.key] = vals.length ? vals.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), vals[0]) : v;
    }
  }
  return p;
}

/** Name as on a parts list, e.g. "Zylinderschraube mit Innensechskant ISO 4762 – M8 × 30". */
export function tbName(item: TbItem, size: string, p: Record<string, number>, lang: 'de' | 'en'): string {
  const suffix = item.suffix ? item.suffix(size, p) : p.l !== undefined ? ` × ${p.l}` : '';
  return `${lang === 'en' ? item.en : item.de} ${item.std} – ${size}${suffix}`;
}

/** Dimension line for the dialog and the AI. */
export function tbDims(item: TbItem, size: string, p: Record<string, number>, lang: 'de' | 'en'): string {
  const fmt = (v: number | string) => (typeof v === 'number' ? (Math.round(v * 100) / 100).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB') : v);
  return item
    .dims(size, p)
    .map(([k, v]) => {
      const lab = DIM_LABELS[k]?.[lang === 'en' ? 1 : 0] ?? k;
      const unit = typeof v === 'number' && !/kN|kg| N$|kW|mm²|Zähne|teeth|Anzahl|count|Teilungs|module units|Modul|module/.test(lab) && k !== 'n' && k !== 'z' ? ' mm' : '';
      return `${lab} ${fmt(v)}${unit}`;
    })
    .join(' · ');
}

const norm = (t: string) => t.toLowerCase().replace(/[×x*]/g, 'x').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');

/**
 * Finds items (and a size when the query names one): "M8 Zylinder", "6204", "DIN 471 25", "Passfeder 8x7".
 * Every word must match the item text or one of its sizes.
 */
export function tbSearch(query: string): { item: TbItem; size?: string }[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return TOOLBOX.map((item) => ({ item }));
  const out: { item: TbItem; size?: string; score: number }[] = [];
  for (const item of TOOLBOX) {
    const tags = item.tags ?? '';
    const text = norm(`${item.de} ${item.en} ${item.std} ${item.std.replace(/\s/g, '')} ${tags} ${tags.replace(/(DIN|ISO|EN) (\d)/g, '$1$2')} ${item.id}`);
    let size: string | undefined;
    let ok = true;
    let score = 0;
    for (const w of words) {
      if (text.includes(w)) {
        score += 2;
        continue;
      }
      const s = item.sizes.find((z) => norm(z) === w) ?? item.sizes.find((z) => norm(z).replace(/\s/g, '') === w);
      if (s) {
        size = s;
        score += 3;
        continue;
      }
      ok = false;
      break;
    }
    if (ok) out.push({ item, size, score });
  }
  return out.sort((a, b) => b.score - a.score).map(({ item, size }) => ({ item, size }));
}

/**
 * Builds the item as features standing upright at plan point `at` (m). `name` names the steps.
 * Returns the features and the bodies of the new part.
 */
export function tbBuild(item: TbItem, size: string, p: Record<string, number>, at: Vec2, id: (prefix: string) => string, name: string): ReturnType<PartBuilder['result']> {
  const b = new PartBuilder(id, name, at, item.material);
  item.build(b, size, p);
  return b.result();
}

/** Rough size of the item (mm) for placing it next to the model. */
export function tbExtent(item: TbItem, size: string, p: Record<string, number>): number {
  const vals = item.dims(size, p).map(([, v]) => (typeof v === 'number' ? v : 0));
  return Math.max(10, ...vals.filter((v) => v < 5000));
}

export const TB_CAT_LABELS: Record<TbCat, [string, string]> = {
  screws: ['Schrauben', 'Screws'],
  nuts: ['Muttern', 'Nuts'],
  washers: ['Scheiben', 'Washers'],
  pins: ['Stifte und Bolzen', 'Pins'],
  rings: ['Sicherungsringe', 'Retaining rings'],
  keys: ['Passfedern', 'Keys'],
  bearings: ['Wälzlager', 'Rolling bearings'],
  bushings: ['Gleitlager', 'Plain bearings'],
  seals: ['Dichtungen', 'Seals'],
  gears: ['Zahnräder und Riemen', 'Gears and belts'],
  pipes: ['Rohre und Flansche', 'Pipes and flanges'],
  profiles: ['Profile', 'Sections'],
  pneumatics: ['Pneumatik', 'Pneumatics'],
  electrical: ['Elektro und Schaltschrank', 'Electrical and cabinet'],
  handles: ['Griffe und Füße', 'Knobs and feet'],
};

/** Short list for the AI: id, standard, title, sizes. */
export function tbIndex(): string {
  return TOOLBOX.map((x) => `${x.id}: ${x.std} ${x.en} [${x.sizes.length > 14 ? `${x.sizes.slice(0, 6).join(', ')} … ${x.sizes.slice(-3).join(', ')}` : x.sizes.join(', ')}]${x.params?.length ? ` params ${x.params.map((q) => q.key).join(', ')}` : ''}`).join('\n');
}


/**
 * Puts one library item into a document as its own assembly part (pure: returns the new document).
 * `at` is the plan point (m) the part stands on; `lift` raises it, `turn` turns it (degrees about x, y, z).
 */
export function tbInsert(
  doc: FormaDocument,
  item: TbItem,
  size: string,
  given: Record<string, unknown>,
  at: Vec2,
  lang: 'de' | 'en',
  opts: { qty?: number; lift?: number; turn?: [number, number, number]; name?: string } = {},
): { doc: FormaDocument; part: Part; body: string; name: string } {
  const p = tbParams(item, size, given);
  const name = opts.name?.trim() || tbName(item, size, p, lang);
  const { features, body, bodies, threads } = tbBuild(item, size, p, at, (q) => newId(q), `${item.std} ${size}`);
  const turn = opts.turn && opts.turn.some((v) => Math.abs(v) > 1e-9) ? opts.turn : undefined;
  const part: Part = {
    id: newId('part'),
    name,
    bodies,
    ...(opts.qty && opts.qty > 1 ? { qty: Math.floor(opts.qty) } : {}),
    ...(opts.lift ? { move: [0, opts.lift, 0] as [number, number, number] } : {}),
    ...(turn ? { turn } : {}),
    std: { item: item.id, size, ...(Object.keys(p).length ? { params: p } : {}), features: features.map((f) => f.id), at: [at.x, at.y] },
  };
  const th = threads.map((x) => ({ ...x, id: newId('thread') }));
  return { doc: { ...doc, features: [...doc.features, ...features], parts: [...(doc.parts ?? []), part], ...(th.length ? { threads: [...(doc.threads ?? []), ...th] } : {}) }, part, body, name };
}
