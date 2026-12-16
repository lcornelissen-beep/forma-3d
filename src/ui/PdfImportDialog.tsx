import { useEffect, useState } from 'react';
import { runCommand } from '../app/commands';
import { activeElevation, addPlanWalls, getState, setState, t as translate, useStore } from '../core/store';
import { newId } from '../core/model';
import { chainWalls, detectWalls, metersPerPoint, toMeters, wallsFromPlan, type DetectedWall } from '../io/pdfplan';
import { readPdfPage, type PdfPage } from '../io/pdfImport';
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

  // the wall search runs after the dialog has painted, so a big plan shows "analysing" instead of freezing
  const [walls, setWalls] = useState<DetectedWall[]>([]);
  const [analysing, setAnalysing] = useState(false);
  useEffect(() => {
    setWalls([]);
    if (!page) return;
    setAnalysing(true);
    const timer = setTimeout(() => {
      setWalls(detectWalls(toMeters(page.segments, metersPerPoint(scale))));
      setAnalysing(false);
    }, 30);
    return () => clearTimeout(timer);
  }, [page, scale]);
  if (!plan) return null;
  const close = () => {
    setPage(null);
    setPageNo(1);
    setState({ pdfPlan: null });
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
    addPlanWalls(features);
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
              <svg viewBox={`0 0 ${page.toPreview(page.width, 0).x} ${page.toPreview(0, 0).y}`} aria-hidden="true">
                {walls.map((w, i) => {
                  const a = toPx(w.a.x, w.a.y);
                  const b = toPx(w.b.x, w.b.y);
                  const px = Math.max(2, w.thickness / mpp * (page.toPreview(1, 0).x - page.toPreview(0, 0).x));
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={px} />;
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
          <button className="btn primary" disabled={analysing || !walls.length} onClick={build} data-testid="pdf-build">{t('pdf.build')}</button>
        </div>
      </div>
    </div>
  );
}
