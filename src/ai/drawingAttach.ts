/**
 * A technical drawing for the assistant to read: a PDF page or a photo/scan becomes an overview image,
 * detail tiles for large sheets and (for vector PDFs) the texts with their positions, plus the reading
 * instructions. Claude then reads it the way a checker does and builds it.
 */
import type { BetaContentBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { ask, reportError } from './session';
import { errorDetail } from './assistant';

const MAX_PX = 1800;
const text = (t: string): BetaContentBlockParam => ({ type: 'text', text: t });
const image = (dataUrl: string): BetaContentBlockParam => ({
  type: 'image',
  source: { type: 'base64', media_type: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1) },
});

/** What Claude is asked to do with the drawing (kept in English like the rest of the instructions). */
export const DRAWING_INSTRUCTIONS = [
  'This is a technical drawing to read and build in FORMA.',
  'Read it in the professional order from your expert knowledge ("Reading any technical drawing"): title block (trade, drawing type, scale, unit, projection symbol, tolerances, material, index), then name every view, section and detail and how they relate, then the envelope, then the features, then notes and lists.',
  'Decide the trade first: mechanical part or assembly (ISO 128, ISO 129-1, first-angle projection unless the symbol says otherwise), building plan (DIN EN ISO 7519, DIN 4172, Maßketten, Höhenkoten), carpentry (Sparrenlage, Abbund, b/h, Holzliste) or roofing (Dachaufsicht, pitches, Regeldachneigung, gutters).',
  'Cross-check every dimension in two views; chains must add up to the totals. Where the drawing is unreadable or ambiguous, ask with ask_choice instead of guessing, at most three questions.',
  'Before building, call show_plan with your reading steps, and say in one short sentence each what you read (e.g. "Front view and section A–A, scale 1:2, ISO 2768-mK, steel S235"). Then build it with real dimensions in metres (FORMA stores metres), name the parts, and finish with what you built, what you assumed and what the user should check.',
].join('\n');

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('image'));
    img.src = src;
  });
}

/** Each image stays below this (base64 grows it by a third): small enough for every request path. */
export const IMAGE_BUDGET = 450_000;

function toJpeg(src: CanvasImageSource, sx: number, sy: number, w: number, h: number, max = MAX_PX): string {
  let side = max;
  let url = '';
  // photos of drawings are large: lower the quality first, then the size, until the image fits the budget
  for (let step = 0; step < 6; step++) {
    const f = Math.min(1, side / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * f));
    c.height = Math.max(1, Math.round(h * f));
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, sx, sy, w, h, 0, 0, c.width, c.height);
    for (const q of [0.85, 0.7, 0.55]) {
      url = c.toDataURL('image/jpeg', q);
      if ((url.length * 3) / 4 <= IMAGE_BUDGET) return url;
    }
    side *= 0.75;
  }
  return url;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(new Error('read'));
    r.readAsDataURL(file);
  });
}

/** Quadrants of a large sheet, each at full detail (only when the sheet is much bigger than one image). */
export function tileRects(w: number, h: number, max = MAX_PX): { x: number; y: number; w: number; h: number }[] {
  if (Math.max(w, h) <= max * 1.4) return [];
  const hw = w / 2;
  const hh = h / 2;
  const o = 0.06; // overlap so nothing is cut on a seam
  return [
    { x: 0, y: 0, w: hw * (1 + o), h: hh * (1 + o) },
    { x: hw * (1 - o), y: 0, w: hw * (1 + o), h: hh * (1 + o) },
    { x: 0, y: hh * (1 - o), w: hw * (1 + o), h: hh * (1 + o) },
    { x: hw * (1 - o), y: hh * (1 - o), w: hw * (1 + o), h: hh * (1 + o) },
  ];
}
const QUAD = ['top left', 'top right', 'bottom left', 'bottom right'];

export async function drawingAttachments(file: File): Promise<BetaContentBlockParam[]> {
  const out: BetaContentBlockParam[] = [text(DRAWING_INSTRUCTIONS)];
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const { readPdfPage } = await import('../io/pdfImport');
    const page = await readPdfPage(await file.arrayBuffer(), 1, 600);
    try {
      const full = { x0: 0, y0: 0, x1: page.width, y1: page.height };
      out.push(text(`Image: the whole sheet "${file.name}" (page 1 of ${page.pages}).`), image(await page.renderRegion(full, MAX_PX / Math.max(page.width, page.height))));
      const tiles = tileRects(page.width * 3, page.height * 3).map((r) => ({ x0: r.x / 3, y0: page.height - (r.y + r.h) / 3, x1: (r.x + r.w) / 3, y1: page.height - r.y / 3 }));
      for (const [k, r] of tiles.entries()) {
        out.push(text(`Detail: ${QUAD[k]} quarter of the sheet.`), image(await page.renderRegion(r, MAX_PX / Math.max(r.x1 - r.x0, r.y1 - r.y0))));
      }
      if (page.scaleHint) out.push(text(`Scale printed on the sheet: 1:${page.scaleHint}.`));
      const texts = page.texts
        .filter((t) => t.str.trim())
        .slice(0, 900)
        .map((t) => `${Math.round(t.x)};${Math.round(page.height - t.y)};${t.str.trim()}`);
      if (texts.length) out.push(text(`Texts on the sheet (x;y in PDF points from the top left, sheet ${Math.round(page.width)} × ${Math.round(page.height)} pt; 1 pt = 0.3528 mm on paper):\n${texts.join('\n')}`));
    } finally {
      page.destroy();
    }
    return out;
  }
  // a data URL works everywhere (inside claude.ai blob: images may be blocked)
  const img = await loadImage(await readAsDataUrl(file));
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  out.push(text(`Image: the drawing "${file.name}" (photo or scan; it may be skewed, read dimensions from the numbers, not from pixels).`), image(toJpeg(img, 0, 0, w, h)));
  for (const [k, r] of tileRects(w, h).entries()) out.push(text(`Detail: ${QUAD[k]} quarter.`), image(toJpeg(img, r.x, r.y, r.w, r.h)));
  return out;
}

/** Opens a file picker for a drawing (PDF or image); resolves with the file, or null when cancelled. */
export function pickDrawing(): Promise<File | null> {
  return new Promise((ok) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,.pdf,image/*';
    input.dataset.testid = 'ai-drawing-input';
    input.style.display = 'none';
    input.addEventListener('change', () => {
      ok(input.files?.[0] ?? null);
      input.remove();
    });
    input.addEventListener('cancel', () => {
      ok(null);
      input.remove();
    });
    document.body.appendChild(input);
    input.click();
  });
}

/** Picks a drawing and asks Claude to read and build it. False when cancelled or nothing could be sent. */
export async function askAboutDrawing(question: string, shown: (fileName: string) => string): Promise<boolean> {
  const file = await pickDrawing();
  if (!file) return false;
  let attachments: BetaContentBlockParam[];
  try {
    attachments = await drawingAttachments(file);
  } catch (e) {
    // e.g. a HEIC photo the browser cannot open, or a damaged PDF: say so in the chat instead of failing silently
    reportError('drawing', `${file.name} (${file.type || 'unknown type'}, ${Math.round(file.size / 1024)} KB): ${errorDetail(e)}`);
    return false;
  }
  return ask(question, { attachments, shown: shown(file.name), effort: 'high' });
}
