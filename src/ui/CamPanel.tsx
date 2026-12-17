import { useState } from 'react';
import { addCamOp, removeCamOp, setState, updateCamOp, useStore } from '../core/store';
import { camResults } from '../core/camDoc';
import type { CamKind, CamOp } from '../core/cam';
import { runCommand } from '../app/commands';
import type { MessageKey } from '../i18n';
import { useT } from './useT';

const KINDS: CamKind[] = ['pocket', 'outside', 'inside', 'drill'];

/** Number field that commits on Enter or leaving it; shows the value with a decimal comma in German. */
function NumField({ label, value, unit, testId, onCommit, min = 0 }: { label: string; value: number; unit: string; testId: string; onCommit: (v: number) => void; min?: number }) {
  const lang = useStore((s) => s.lang);
  const show = (v: number) => {
    const s = String(Math.round(v * 1000) / 1000);
    return lang === 'de' ? s.replace('.', ',') : s;
  };
  const [text, setText] = useState<string | null>(null);
  const cur = text ?? show(value);
  const parse = (s: string) => {
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) && n > min ? n : null;
  };
  const commit = () => {
    const n = parse(cur);
    if (n !== null && Math.abs(n - value) > 1e-12) onCommit(n);
    setText(null);
  };
  return (
    <label className="field cam-field">
      <span>{label}</span>
      <span className="cam-input">
        <input data-testid={testId} inputMode="decimal" value={cur} aria-invalid={parse(cur) === null} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
        <em>{unit}</em>
      </span>
    </label>
  );
}

/**
 * Milling (2,5D CAM): operations on closed plan sketches – pocket, outside or inside contour – with tool,
 * depth and feeds; toolpaths show in the view, G-code for the machine.
 */
export function CamPanel() {
  const t = useT();
  const open = useStore((s) => s.camOpen);
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  const lang = useStore((s) => s.lang);
  if (!open) return null;
  const entries = camResults(doc);
  const sel = doc.features.find((f) => f.id === selection[0]);
  const canAdd = !!sel && (sel.type === 'rect' || sel.type === 'circle' || sel.type === 'polyline') && !sel.face;
  const num = (v: number, dp: number) => (lang === 'de' ? v.toFixed(dp).replace('.', ',') : v.toFixed(dp));
  const total = entries.reduce((s, e) => s + (e.res.error ? 0 : e.res.minutes), 0);
  const ok = entries.some((e) => !e.res.error && !e.missing);
  const upd = (op: CamOp) => (p: Partial<CamOp>) => updateCamOp(op.id, p);
  return (
    <aside className="assistant floating fem-panel" role="complementary" aria-label={t('cam.title')} data-testid="cam-panel">
      <header className="assistant-head">
        <h2>{t('cam.title')}</h2>
        <span className="grow" />
        <button className="icon-btn" onClick={() => setState({ camOpen: false })} aria-label={t('ai.close')} title={t('ai.close')}>×</button>
      </header>
      <div className="fem-body">
        <p className="field-note">{t('cam.intro')}</p>
        <div className="fem-actions">
          {KINDS.map((k) => (
            <button key={k} className="btn small" data-testid={`cam-add-${k}`} disabled={!canAdd || (k === 'drill' && sel?.type !== 'circle')} onClick={() => addCamOp(k)} title={t(`cam.kind.${k}` as MessageKey)}>+ {t(`cam.add.${k}` as MessageKey)}</button>
          ))}
        </div>
        {!canAdd && <p className="field-note">{t('cam.pickHint')}</p>}
        {entries.map(({ op, res, missing }, i) => {
          const target = doc.features.find((f) => f.id === op.target);
          return (
            <div className="cam-op" key={op.id} data-testid={`cam-op-${i}`}>
              <div className="cam-op-head">
                <strong>{op.name}</strong>
                <span className="muted small">{target?.name ?? '–'}</span>
                <span className="grow" />
                <button className="btn-link" onClick={() => removeCamOp(op.id)} aria-label={t('fem.remove')} data-testid={`cam-remove-${i}`}>×</button>
              </div>
              <div className="chips" role="group">
                {KINDS.filter((k) => (k === 'drill') === (op.kind === 'drill')).map((k) => (
                  <button key={k} className={`chip ${op.kind === k ? 'on' : ''}`} onClick={() => upd(op)({ kind: k })} data-testid={`cam-kind-${i}-${k}`}>{t(`cam.kind.${k}` as MessageKey)}</button>
                ))}
              </div>
              <div className="cam-grid">
                <NumField label={t('cam.tool')} unit="mm" value={op.tool * 1000} testId={`cam-tool-${i}`} onCommit={(v) => upd(op)({ tool: v / 1000 })} />
                <NumField label={t('cam.depth')} unit="mm" value={op.depth * 1000} testId={`cam-depth-${i}`} onCommit={(v) => upd(op)({ depth: v / 1000 })} />
                {op.kind === 'drill' ? (
                  <NumField label={t('cam.peck')} unit="mm" value={(op.peck ?? 0) * 1000} min={-1e-9} testId={`cam-peck-${i}`} onCommit={(v) => upd(op)({ peck: v > 0 ? v / 1000 : undefined })} />
                ) : (
                  <NumField label={t('cam.stepdown')} unit="mm" value={op.stepdown * 1000} testId={`cam-stepdown-${i}`} onCommit={(v) => upd(op)({ stepdown: v / 1000 })} />
                )}
                {op.kind === 'pocket' && <NumField label={t('cam.stepover')} unit="%" value={op.stepover * 100} testId={`cam-stepover-${i}`} onCommit={(v) => upd(op)({ stepover: Math.min(95, Math.max(5, v)) / 100 })} />}
                {op.kind !== 'drill' && <NumField label={t('cam.feed')} unit="mm/min" value={op.feed} testId={`cam-feed-${i}`} onCommit={(v) => upd(op)({ feed: v })} />}
                <NumField label={t('cam.plunge')} unit="mm/min" value={op.plunge} testId={`cam-plunge-${i}`} onCommit={(v) => upd(op)({ plunge: v })} />
                <NumField label={t('cam.rpm')} unit="1/min" value={op.rpm} testId={`cam-rpm-${i}`} onCommit={(v) => upd(op)({ rpm: v })} />
              </div>
              {(op.kind === 'outside' || op.kind === 'inside') && (
                <>
                  <label className="check">
                    <input type="checkbox" checked={!!op.tabs} onChange={(e) => upd(op)({ tabs: e.target.checked ? { count: 4, width: 0.004, height: Math.min(0.0015, op.depth / 2) } : undefined })} data-testid={`cam-tabs-${i}`} />
                    {t('cam.tabs')}
                  </label>
                  {op.tabs && (
                    <div className="cam-grid">
                      <NumField label={t('cam.tabCount')} unit="" value={op.tabs.count} testId={`cam-tab-count-${i}`} onCommit={(v) => upd(op)({ tabs: { ...op.tabs!, count: Math.max(1, Math.round(v)) } })} />
                      <NumField label={t('cam.tabWidth')} unit="mm" value={op.tabs.width * 1000} testId={`cam-tab-width-${i}`} onCommit={(v) => upd(op)({ tabs: { ...op.tabs!, width: v / 1000 } })} />
                      <NumField label={t('cam.tabHeight')} unit="mm" value={op.tabs.height * 1000} testId={`cam-tab-height-${i}`} onCommit={(v) => upd(op)({ tabs: { ...op.tabs!, height: v / 1000 } })} />
                    </div>
                  )}
                </>
              )}
              {op.kind === 'drill' && (
                <>
                  <label className="check">
                    <input type="checkbox" checked={op.allSame !== false} onChange={(e) => upd(op)({ allSame: e.target.checked ? undefined : false })} data-testid={`cam-allsame-${i}`} />
                    {t('cam.allSame')}
                  </label>
                  <label className="check">
                    <input type="checkbox" checked={op.cycles !== false} onChange={(e) => upd(op)({ cycles: e.target.checked ? undefined : false })} data-testid={`cam-cycles-${i}`} />
                    {t('cam.cycles')}
                  </label>
                </>
              )}
              {missing ? (
                <p className="field-error">{t('cam.missing')}</p>
              ) : res.error ? (
                <p className="field-error" data-testid={`cam-error-${i}`}>{t(`cam.error.${res.error}` as MessageKey)}</p>
              ) : (
                <p className="field-note" data-testid={`cam-stats-${i}`}>
                  {op.kind === 'drill'
                    ? t('cam.drillStats', { n: res.paths.length, min: num(res.minutes, 1) })
                    : t('cam.stats', { passes: new Set(res.paths.map((p) => p.z)).size, m: num(res.cutLength / 1000, 2), min: num(res.minutes, 1) })}
                </p>
              )}
            </div>
          );
        })}
        {entries.length > 0 && (
          <>
            <div className="fem-row">
              <span>{t('cam.total')}</span>
              <strong data-testid="cam-total">{t('cam.minutes', { min: num(total, 1) })}</strong>
            </div>
            <button className="btn primary" data-testid="cam-gcode" disabled={!ok} onClick={() => runCommand('exportGcode')}>{t('cam.save')}</button>
            <p className="field-note">{t('cam.note')}</p>
          </>
        )}
      </div>
    </aside>
  );
}
