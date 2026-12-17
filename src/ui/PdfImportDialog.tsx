import type { Feature } from '../core/model';
import { useEffect, useMemo, useRef, useState } from 'react';
import { runCommand } from '../app/commands';
import { activeElevation, addPlanWalls, getState, PLAN_LAYER, setState, t as translate, toast, useStore } from '../core/store';
import { newId } from '../core/model';
import { chainWalls, detectWalls, metersPerPoint, toMeters, traceLines, wallsFromPlan, type DetectedWall } from '../io/pdfplan';
import { readPdfPage, type PdfPage } from '../io/pdfImport';
import { normRect, segmentsIn, suggestPlanRegion, tiles, viewTitles, wallClusters, type Rect } from '../io/planRegions';
import { planReadRequest } from '../io/planRead';
import { ask, canAsk, readKey } from '../ai/session';
import { hostState } from '../app/claudeHost';
import { KEY_STORAGE } from '../ai/assistant';
import { formatLength, parseLength } from '../core/units';
import { useT } from './useT';

const SCALES = [20, 25, 50, 100, 200];

/** Architect's PDF floor plan → preview with the detected walls → 3D house. */
export function PdfImportDialog() {
  const t = useT();
  const plan = useStore((s) => s.pdfPlan);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const [page, setPage] = useState<PdfPage | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [error, setError] = useState(false);
  const [scale, setScale] = useState(100);
  const [height, setHeight] = useState(() => getState().wallDefaults.height);
  // every line of the plan under the model, and a roof with the Roiguard membrane: on by default
  const [trace, setTrace] = useState(true);
  const [roofOn, setRoofOn] = useState(true);

  useEffect(() => {
    if (!plan) return;
    let live = true;
    setPage(null);
    setError(false);
    readPdfPage(plan.data.slice(0), pageNo)
      .then((p) => {
        if (!live) return;
        setPage(p);
        if (p.scaleHint && pageNo === 1) setScale(p.scaleHint);
      })
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [plan, pageNo]);

  // the wall search runs after the dialog has painted, so a big plan shows "analysing" instead of freezing.
  // First over the whole sheet (to find the floor plan among sections and details), then in the frame.
  const [allWalls, setAllWalls] = useState<DetectedWall[]>([]);
  const [region, setRegion] = useState<Rect | null>(null);
  const [sections, setSections] = useState<Rect[]>([]);
  const [mode, setMode] = useState<'plan' | 'section'>('plan');
  const [walls, setWalls] = useState<DetectedWall[]>([]);
  const [analysing, setAnalysing] = useState(false);
  const [reading, setReading] = useState(false);
  const [needKey, setNeedKey] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');
  const titles = useMemo(() => (page ? viewTitles(page.texts) : []), [page]);
  useEffect(() => {
    setAllWalls([]);
    setRegion(null);
    setSections([]);
    if (!page) return;
    setAnalysing(true);
    const timer = setTimeout(() => {
      const mpp = metersPerPoint(scale);
      const found = detectWalls(toMeters(page.segments, mpp));
      setAllWalls(found);
      // a sheet with several views: frame the floor plan (the view with the most walls)
      const cl = wallClusters(found);
      const total = cl.reduce((sum, c) => sum + c.length, 0);
      const several = titles.length > 1 || (cl.length > 1 && cl[0].length < 0.7 * total);
      setRegion(several ? suggestPlanRegion(found, mpp, page) : null);
      setAnalysing(false);
    }, 30);
    return () => clearTimeout(timer);
  }, [page, scale, titles]);
  useEffect(() => {
    if (!page) return setWalls([]);
    if (!region) return setWalls(allWalls);
    setWalls(detectWalls(toMeters(segmentsIn(page.segments, region), metersPerPoint(scale))));
  }, [page, region, allWalls, scale]);
  useEffect(() => () => page?.destroy(), [page]);

  // drawing a frame on the preview
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Rect | null>(null);
  const toPt = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    const k = page!.width / r.width;
    return { x: (e.clientX - r.left) * k, y: page!.height - (e.clientY - r.top) * k };
  };
  if (!plan) return null;
  const close = () => {
    setPage(null);
    setPageNo(1);
    setState({ pdfPlan: null });
  };
  // Claude reads the frame (images, texts with positions, wall candidates) and builds the house
  const readWithAi = async () => {
    if (!page) return;
    const frame = region ?? { x0: 0, y0: 0, x1: page.width, y1: page.height };
    if (!canAsk()) {
      // the key is asked right here (the assistant would be behind this dialog)
      setNeedKey(true);
      return;
    }
    setReading(true);
    // on the Claude account every round re-sends all images and only a few rounds are allowed: send fewer
    const light = !readKey() && hostState().sample;
    try {
      const mpp = metersPerPoint(scale);
      const long = Math.max(page.width, page.height);
      const overview = await page.renderRegion({ x0: 0, y0: 0, x1: page.width, y1: page.height }, 1500 / long);
      const grid = tiles(frame, 2.2, 1500, light ? 4 : 6);
      const planTiles = [];
      for (const r of grid.rects) planTiles.push({ rect: r, image: await page.renderRegion(r, grid.pxPerPt) });
      const sectionTiles = [];
      for (const sec of sections) {
        const g = tiles(sec, 1.8, 1500, light ? 1 : 2);
        const list = [];
        for (const r of g.rects) list.push({ rect: r, image: await page.renderRegion(r, g.pxPerPt) });
        sectionTiles.push(list);
      }
      const req = planReadRequest({
        name: plan!.name,
        scale,
        mpp,
        elevation: activeElevation(),
        wallHeight: height,
        plan: frame,
        overview,
        planTiles,
        sections: sectionTiles,
        texts: page.texts,
        titles,
        walls,
        fewRounds: light,
      });
      close();
      setState({ assistantOpen: true, workspace: 'arch' });
      void ask(req.question, { attachments: req.attachments, shown: translate('pdf.aiAsk', { name: plan!.name }), effort: 'high' });
    } catch {
      toast(translate('pdf.aiFailed'), 'error');
    } finally {
      setReading(false);
    }
  };
  const size = (() => {
    if (!walls.length) return null;
    const xs = walls.flatMap((w) => [w.a.x, w.b.x]);
    const ys = walls.flatMap((w) => [w.a.y, w.b.y]);
    return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  })();
  const build = () => {
    const n = getState().doc.features.filter((f) => f.type === 'wall').length;
    const features = wallsFromPlan(walls, { height, elevation: activeElevation(), name: (i) => `${translate('feature.wall')} ${n + i}`, newId: () => newId('wall') });
    let lines: Feature[] = [];
    if (trace && page) {
      // same plan coordinates as the walls (shifted by the walls' lower left corner)
      const segs = toMeters(region ? segmentsIn(page.segments, region) : page.segments, mpp);
      const ref = walls.length ? walls.flatMap((w) => [w.a, w.b]) : segs.flatMap((sg) => [sg.a, sg.b]);
      const x0 = Math.min(...ref.map((p) => p.x));
      const y0 = Math.min(...ref.map((p) => p.y));
      const r = (v: number) => Math.round(v * 1000) / 1000;
      const el = activeElevation() + 0.002;
      lines = traceLines(segs, { maxLines: 8000 }).map((pts, i) => ({
        id: newId('polyline'),
        type: 'polyline',
        name: `${translate('pdf.layer')} ${i + 1}`,
        points: pts.map((p) => ({ x: r(p.x - x0), y: r(p.y - y0) })),
        closed: false,
        layer: PLAN_LAYER,
        ...(el ? { elevation: el } : {}),
      }));
    }
    addPlanWalls(features, { trace: lines, roof: roofOn });
    setPage(null);
    setPageNo(1);
    setTimeout(() => runCommand('view.iso'), 50);
  };
  const mpp = metersPerPoint(scale);
  const toPx = (x: number, y: number) => page!.toPreview(x / mpp, -y / mpp);

  return (
    <div className="overlay overlay-top" onMouseDown={close}>
      <div className="dialog pdf-dialog" role="dialog" aria-label={t('pdf.title')} onMouseDown={(e) => e.stopPropagation()} data-testid="pdf-dialog">
        <h2>
          {t('pdf.title')} <span className="muted small">{plan.name}</span>
        </h2>
        {error ? (
          <p data-testid="pdf-error">{t('pdf.error')}</p>
        ) : !page ? (
          <p data-testid="pdf-loading">{t('pdf.loading')}</p>
        ) : (
          <>
            <div className="pdf-preview">
              <div className="pdf-sheet">
              <img src={page.image} alt={plan.name} />
              <svg
                ref={svgRef}
                viewBox={`0 0 ${page.toPreview(page.width, 0).x} ${page.toPreview(0, 0).y}`}
                className="pdf-frame-layer"
                data-testid="pdf-frame-layer"
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  (e.target as Element).setPointerCapture?.(e.pointerId);
                  const p = toPt(e);
                  setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
                }}
                onPointerMove={(e) => drag && setDrag({ ...drag, x1: toPt(e).x, y1: toPt(e).y })}
                onPointerUp={() => {
                  if (!drag) return;
                  const r = normRect(drag);
                  setDrag(null);
                  if (r.x1 - r.x0 < page.width * 0.02 || r.y1 - r.y0 < page.height * 0.02) return;
                  if (mode === 'plan') setRegion(r);
                  else setSections((list) => [...list, r]);
                }}
              >
                {walls.map((w, i) => {
                  const a = toPx(w.a.x, w.a.y);
                  const b = toPx(w.b.x, w.b.y);
                  const px = Math.max(2, w.thickness / mpp * (page.toPreview(1, 0).x - page.toPreview(0, 0).x));
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={px} />;
                })}
                {[...(region ? [{ r: region, kind: 'plan' }] : []), ...sections.map((r) => ({ r, kind: 'section' })), ...(drag ? [{ r: normRect(drag), kind: mode === 'plan' ? 'plan draft' : 'section draft' }] : [])].map(({ r, kind }, i) => {
                  const a = page.toPreview(r.x0, r.y1);
                  const b = page.toPreview(r.x1, r.y0);
                  return (
                    <g key={i} className={`pdf-frame ${kind}`} data-testid={kind === 'plan' ? 'pdf-region' : kind === 'section' ? 'pdf-section' : undefined}>
                      <rect x={a.x} y={a.y} width={b.x - a.x} height={b.y - a.y} />
                      <text x={a.x + 6} y={a.y + 16}>{t(kind.startsWith('plan') ? 'pdf.framePlan' : 'pdf.frameSection')}</text>
                    </g>
                  );
                })}
              </svg>
              </div>
            </div>
            <div className="pdf-controls">
              <label>
                <span>{t('pdf.scale')}</span>
                <select value={scale} onChange={(e) => setScale(Number(e.target.value))} data-testid="pdf-scale">
                  {[...new Set([...SCALES, scale])].sort((a, b) => a - b).map((s) => (
                    <option key={s} value={s}>1:{s}</option>
                  ))}
                </select>
              </label>
              {page.pages > 1 && (
                <label>
                  <span>{t('pdf.page')}</span>
                  <select value={pageNo} onChange={(e) => setPageNo(Number(e.target.value))} data-testid="pdf-page">
                    {Array.from({ length: page.pages }, (_, i) => (
                      <option key={i} value={i + 1}>{i + 1}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                <span>{t('pdf.height')}</span>
                <input
                  defaultValue={formatLength(height, unit, lang)}
                  data-testid="pdf-height"
                  onBlur={(e) => {
                    const v = parseLength(e.target.value, unit);
                    if (v && v > 0) setHeight(v);
                  }}
                />
              </label>
            </div>
            <div className="pdf-frames">
              <span className="muted small">{t('pdf.frameHint')}</span>
              <div className="chips">
                <button className={`chip${mode === 'plan' ? ' on' : ''}`} aria-pressed={mode === 'plan'} onClick={() => setMode('plan')} data-testid="pdf-mode-plan">{t('pdf.framePlan')}</button>
                <button className={`chip${mode === 'section' ? ' on' : ''}`} aria-pressed={mode === 'section'} onClick={() => setMode('section')} data-testid="pdf-mode-section">+ {t('pdf.frameSection')}</button>
                {(region || sections.length > 0) && (
                  <button className="chip" onClick={() => { setRegion(null); setSections([]); }} data-testid="pdf-frames-clear">{t('pdf.frameClear')}</button>
                )}
              </div>
              <div className="chips">
                <button className={`chip${trace ? ' on' : ''}`} aria-pressed={trace} onClick={() => setTrace(!trace)} data-testid="pdf-trace">{t('pdf.trace')}</button>
                <button className={`chip${roofOn ? ' on' : ''}`} aria-pressed={roofOn} onClick={() => setRoofOn(!roofOn)} data-testid="pdf-roof">{t('pdf.roofFoil')}</button>
              </div>
              {titles.length > 1 && <span className="muted small" data-testid="pdf-views">{t('pdf.views', { list: titles.map((v) => v.label).join(', ') })}</span>}
            </div>
            {needKey && (
              <form
                className="pdf-key"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!keyDraft.trim()) return;
                  try {
                    localStorage.setItem(KEY_STORAGE, keyDraft.trim());
                  } catch {
                    /* private mode */
                  }
                  setNeedKey(false);
                  void readWithAi();
                }}
              >
                <span className="small">{t('pdf.aiNeedsKey')}</span>
                <input type="password" autoComplete="off" placeholder="sk-ant-…" value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} aria-label={t('ai.keyLabel')} data-testid="pdf-ai-key" />
                <button type="submit" className="btn primary" disabled={!keyDraft.trim()} data-testid="pdf-ai-key-save">{t('ai.keySave')}</button>
              </form>
            )}
            <p data-testid="pdf-summary">
              {analysing
                ? t('pdf.analysing')
                : walls.length
                ? t('pdf.found', { n: chainWalls(walls).length, w: formatLength(size![0], unit, lang), h: formatLength(size![1], unit, lang) })
                : page.segments.length
                  ? t('pdf.noWalls')
                  : t('pdf.noLines')}
            </p>
            <p className="muted small">{t('pdf.note')}</p>
          </>
        )}
        <div className="dialog-actions">
          <button className="btn" onClick={close} data-testid="pdf-cancel">{t('pdf.cancel')}</button>
          <button className="btn" disabled={analysing || !walls.length} onClick={build} data-testid="pdf-build">{t('pdf.build')}</button>
          <button className="btn primary" disabled={!page || reading} onClick={() => void readWithAi()} title={t('pdf.aiTip')} data-testid="pdf-ai">{t(reading ? 'pdf.aiPreparing' : 'pdf.ai')}</button>
        </div>
      </div>
    </div>
  );
}
