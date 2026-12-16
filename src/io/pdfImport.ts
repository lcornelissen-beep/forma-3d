/**
 * Reads a vector PDF floor plan with pdf.js: all stroked/filled line segments of one page in PDF points,
 * plus a preview image of the page. pdf.js is loaded only when a PDF is opened.
 */
import { IDENTITY, multiply, pathSegments, type Matrix, type Seg } from './pdfplan';

export interface PdfPage {
  segments: Seg[];
  /** page size in PDF points */
  width: number;
  height: number;
  pages: number;
  /** PNG data URL of the page (for the preview) */
  image: string;
  /** maps a PDF point to preview pixels */
  toPreview: (x: number, y: number) => { x: number; y: number };
  /** the drawing scale printed on the page, e.g. "M 1:100", if any */
  scaleHint: number | null;
}

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  return pdfjs;
}

export async function readPdfPage(data: ArrayBuffer, pageNo = 1, previewWidth = 900): Promise<PdfPage> {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  const doc = await task.promise;
  const page = await doc.getPage(Math.min(Math.max(1, pageNo), doc.numPages));
  const base = page.getViewport({ scale: 1 });
  const ops = await page.getOperatorList();
  const { OPS } = pdfjs;
  const segments: Seg[] = [];
  let ctm: Matrix = IDENTITY;
  const stack: Matrix[] = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i] as unknown[];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? IDENTITY;
    else if (fn === OPS.transform) ctm = multiply(args as Matrix, ctm);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (Array.isArray(args[0]) || ArrayBuffer.isView(args[0])) ctm = multiply(Array.from(args[0] as ArrayLike<number>) as Matrix, ctm);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? IDENTITY;
    else if (fn === OPS.constructPath) {
      // pdf.js ≥ 5: [paint op, [path data], minMax]
      const data = (args[1] as ArrayLike<number>[] | undefined)?.[0];
      if (data) segments.push(...pathSegments(data, ctm));
    }
  }
  // the page's own rotation/cropping: bring everything into the viewport's orientation (y up)
  const vt = base.transform as Matrix; // PDF → viewport pixels (y down)
  const toView = (x: number, y: number) => ({ x: vt[0] * x + vt[2] * y + vt[4], y: vt[1] * x + vt[3] * y + vt[5] });
  const upright = segments.map((s) => {
    const a = toView(s.a.x, s.a.y);
    const b = toView(s.b.x, s.b.y);
    return { a: { x: a.x, y: base.height - a.y }, b: { x: b.x, y: base.height - b.y } };
  });

  // preview
  const scale = previewWidth / base.width;
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
  const image = canvas.toDataURL('image/png');

  // "M 1:100" / "Maßstab 1:50" printed on the plan
  let scaleHint: number | null = null;
  try {
    const text = await page.getTextContent();
    const all = text.items.map((it) => ('str' in it ? it.str : '')).join(' ');
    const m = /(?:M|Maßstab|Massstab|Scale)\s*\.?\s*1\s*:\s*(\d{1,4})/i.exec(all) ?? /\b1\s*:\s*(50|100|200|20|25)\b/.exec(all);
    if (m) scaleHint = Number(m[1]);
  } catch {
    /* no text layer */
  }
  const pages = doc.numPages;
  await task.destroy();
  return {
    segments: upright,
    width: base.width,
    height: base.height,
    pages,
    image,
    toPreview: (x, y) => ({ x: x * scale, y: (base.height - y) * scale }),
    scaleHint,
  };
}
