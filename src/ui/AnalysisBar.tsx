import { useState } from 'react';
import { setState, useStore, type AnalysisState } from '../core/store';
import { femColor } from '../core/femState';
import type { MessageKey } from '../i18n';
import { useT } from './useT';

const PULLS: AnalysisState['pull'][] = ['up', 'down', '+x', '-x', '+z', '-z'];

/**
 * Bar under the selection bar while a colour analysis is on: draft angle (mould release) with pull
 * direction and minimum angle and a colour legend, or curvature with its scale.
 */
export function AnalysisBar() {
  const t = useT();
  const an = useStore((s) => s.analysis);
  const lang = useStore((s) => s.lang);
  const [angle, setAngle] = useState<string | null>(null);
  if (!an) return null;
  const set = (p: Partial<AnalysisState>) => setState({ analysis: { ...an, ...p } });
  const shown = angle ?? (lang === 'de' ? String(an.minAngle).replace('.', ',') : String(an.minAngle));
  const valid = (v: string) => {
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 && n <= 30 ? n : null;
  };
  return (
    <div className="plane-bar floating analysis-bar" role="group" aria-label={t(`analysis.${an.kind}` as MessageKey)} data-testid="analysis-bar">
      <span>{t(`analysis.${an.kind}` as MessageKey)}</span>
      {an.kind === 'draft' ? (
        <>
          <label className="plane-field">
            {t('analysis.pull')}
            <select data-testid="analysis-pull" value={an.pull} onChange={(e) => set({ pull: e.target.value as AnalysisState['pull'] })}>
              {PULLS.map((p) => (
                <option key={p} value={p}>{t(`analysis.pull.${p}` as MessageKey)}</option>
              ))}
            </select>
          </label>
          <label className="plane-field">
            {t('analysis.minAngle')}
            <input
              data-testid="analysis-angle"
              inputMode="decimal"
              value={shown}
              aria-invalid={valid(shown) === null}
              onChange={(e) => {
                setAngle(e.target.value);
                const n = valid(e.target.value);
                if (n !== null) set({ minAngle: n });
              }}
              onBlur={() => setAngle(null)}
            />
            °
          </label>
          <span className="plane-sep" />
          <span className="an-key"><i className="an-dot ok" />{t('analysis.ok')}</span>
          <span className="an-key"><i className="an-dot need" />{t('analysis.need')}</span>
          <span className="an-key"><i className="an-dot under" />{t('analysis.under')}</span>
        </>
      ) : an.kind === 'overhang' ? (
        <>
          <span className="an-key"><i className="an-dot under" />{t('analysis.overhang')}</span>
          <span className="an-key"><i className="an-dot ok" />{t('analysis.printable')}</span>
        </>
      ) : (
        <>
          <span className="an-key">{t('analysis.flat')}</span>
          <span className="an-scale" style={{ background: `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((x) => `rgb(${femColor(x).map((c) => Math.round(c * 255)).join(',')})`).join(',')})` }} />
          <span className="an-key">{t('analysis.tight')}</span>
        </>
      )}
      <button className="icon-btn" onClick={() => setState({ analysis: null })} aria-label={t('ai.close')} title={t('ai.close')} data-testid="analysis-close">×</button>
    </div>
  );
}
