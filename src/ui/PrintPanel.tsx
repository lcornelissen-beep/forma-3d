import { useState } from 'react';
import { setState, toggleAnalysis, useStore } from '../core/store';
import { FILAMENTS, PRINTERS, filamentUse, fitsBed } from '../io/threemf';
import { runPrintCheck } from '../app/print';
import { runCommand } from '../app/commands';
import { useT } from './useT';

const pref = (k: string, d: string) => {
  try {
    return localStorage.getItem(`forma.print.${k}`) ?? d;
  } catch {
    return d;
  }
};
const save = (k: string, v: string) => {
  try {
    localStorage.setItem(`forma.print.${k}`, v);
  } catch {
    /* private mode */
  }
};

/**
 * 3D printing: does the model fit the printer, is it closed, how much filament, where it needs supports;
 * then 3MF (or STL) for the slicer.
 */
export function PrintPanel() {
  const t = useT();
  const open = useStore((s) => s.printOpen);
  const print = useStore((s) => s.print);
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => s.lang);
  const analysis = useStore((s) => s.analysis);
  const [printer, setPrinter] = useState(() => pref('printer', 'mk4'));
  const [fil, setFil] = useState(() => pref('filament', 'PLA'));
  const [infill, setInfill] = useState(() => Number(pref('infill', '0.15')));
  if (!open) return null;
  const num = (v: number, dp: number) => (lang === 'de' ? v.toFixed(dp).replace('.', ',') : v.toFixed(dp));
  const c = print.status === 'done' ? print.check : undefined;
  const stale = !!c && print.doc !== doc;
  const p = PRINTERS.find((x) => x.id === printer) ?? PRINTERS[0];
  const f = FILAMENTS.find((x) => x.id === fil) ?? FILAMENTS[0];
  const fits = c ? fitsBed(c.size, p.bed) : true;
  const use = c ? filamentUse(c, f.density, infill) : undefined;
  return (
    <aside className="assistant floating fem-panel" role="complementary" aria-label={t('print.title')} data-testid="print-panel">
      <header className="assistant-head">
        <h2>{t('print.title')}</h2>
        <span className="grow" />
        <button className="icon-btn" onClick={() => setState({ printOpen: false, analysis: analysis?.kind === 'overhang' ? null : analysis })} aria-label={t('ai.close')} title={t('ai.close')}>×</button>
      </header>
      <div className="fem-body">
        <label className="field">
          <span>{t('print.printer')}</span>
          <select data-testid="print-printer" value={printer} onChange={(e) => (setPrinter(e.target.value), save('printer', e.target.value))}>
            {PRINTERS.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
          </select>
        </label>
        <div className="fem-load-form">
          <label className="field">
            <span>{t('print.filament')}</span>
            <select data-testid="print-filament" value={fil} onChange={(e) => (setFil(e.target.value), save('filament', e.target.value))}>
              {FILAMENTS.map((x) => (
                <option key={x.id} value={x.id}>{x.id}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t('print.infill')}</span>
            <select data-testid="print-infill" value={String(infill)} onChange={(e) => (setInfill(Number(e.target.value)), save('infill', e.target.value))}>
              {[0.1, 0.15, 0.2, 0.3, 0.5, 1].map((x) => (
                <option key={x} value={String(x)}>{Math.round(x * 100)} %</option>
              ))}
            </select>
          </label>
        </div>
        {print.status === 'running' && <p className="field-note" data-testid="print-running">{t('print.checking')}</p>}
        {print.status === 'error' && <p className="field-error">{t('print.failed')}</p>}
        {c && use && (
          <div className="fem-results" data-testid="print-results">
            <div className={`fem-verdict ${!fits || c.openEdges ? 'fail' : c.overhang > 1 ? 'tight' : 'ok'}`} data-testid="print-verdict">
              {!fits ? t('print.tooBig', { printer: p.name }) : c.openEdges ? t('print.open', { n: c.openEdges }) : c.overhang > 1 ? t('print.supports') : t('print.ready')}
            </div>
            <dl>
              <dt>{t('print.size')}</dt>
              <dd data-testid="print-size">{c.size.map((x) => num(x, x < 10 ? 1 : 0)).join(' × ')} mm</dd>
              <dt>{t('print.closed')}</dt>
              <dd data-testid="print-closed">{c.openEdges ? t('print.openEdges', { n: c.openEdges }) : t('print.yes')}</dd>
              <dt>{t('print.volume')}</dt>
              <dd data-testid="print-volume">{num(c.volume / 1000, 1)} cm³</dd>
              <dt>{t('print.weight', { infill: Math.round(infill * 100) })}</dt>
              <dd data-testid="print-weight">≈ {num(use.grams, use.grams < 10 ? 1 : 0)} g · {num(use.metres, 1)} m</dd>
              <dt>{t('print.overhang')}</dt>
              <dd data-testid="print-overhang">{num(c.overhang / 100, 1)} cm²</dd>
            </dl>
            {stale && <p className="field-note">{t('print.stale')}</p>}
            <div className="fem-actions">
              <button className="btn small" data-testid="print-show-overhang" aria-pressed={analysis?.kind === 'overhang'} onClick={() => toggleAnalysis('overhang')}>{t('print.showOverhang')}</button>
              <button className="btn small" onClick={() => void runPrintCheck()} data-testid="print-recheck">{t('print.recheck')}</button>
            </div>
          </div>
        )}
        <div className="section-label">{t('print.export')}</div>
        <div className="fem-actions">
          <button className="btn primary" data-testid="print-3mf" onClick={() => runCommand('export3mf')}>3MF</button>
          <button className="btn" data-testid="print-stl" onClick={() => runCommand('exportStl')}>STL</button>
        </div>
        <p className="field-note">{t('print.note')}</p>
      </div>
    </aside>
  );
}
