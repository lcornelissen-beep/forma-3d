import { releaseVersion, runDesignCheck, showFinding } from '../app/commands';
import { findingText, type CheckLevel } from '../core/designCheck';
import { setState, useStore } from '../core/store';
import { useT } from './useT';
import type { MessageKey } from '../i18n';

/**
 * Design check before release: findings by level (error, warning, note), each with "show" that selects
 * the step or body and turns the view to it; "release" saves a version once there are no errors.
 */
export function CheckPanel() {
  const t = useT();
  const check = useStore((s) => s.check);
  const lang = useStore((s) => s.lang);
  if (!check.open) return null;
  const list = check.findings;
  const n = (l: CheckLevel) => list?.filter((f) => f.level === l).length ?? 0;
  const close = () => setState({ check: { ...check, open: false, focus: null } });
  return (
    <aside className="assistant floating fem-panel check-panel" role="complementary" aria-label={t('check.title')} data-testid="check-panel">
      <header className="assistant-head">
        <h2>{t('check.title')}</h2>
        <span className="grow" />
        <button className="icon-btn" onClick={close} aria-label={t('check.close')} title={t('check.close')}>×</button>
      </header>
      <div className="fem-body">
        {!list && <p className="small muted">{t('check.intro')}</p>}
        <div className="motion-controls">
          <button className="btn primary" onClick={() => void runDesignCheck()} disabled={check.running} data-testid="check-run">{t(list ? 'check.again' : 'check.run')}</button>
          <button className="btn" onClick={() => void releaseVersion()} disabled={!list || check.running || n('error') > 0} title={t('check.releaseHint')} data-testid="check-release">{t('check.release')}</button>
        </div>
        {check.running && <p className="small muted" role="status" data-testid="check-running">{t('check.running')}</p>}
        {list && (
          <p className={`check-summary ${n('error') ? 'bad' : n('warn') ? 'meh' : 'good'}`} data-testid="check-summary">
            {list.length ? t('check.summary', { e: n('error'), w: n('warn'), i: n('info') }) : t('check.ok')}
          </p>
        )}
        {list && list.length > 0 && (
          <ul className="check-list" data-testid="check-list">
            {list.map((f) => {
              const canShow = !!f.at || !!f.select?.length;
              return (
                <li key={f.id} className={`check-row ${f.level} ${check.focus === f.id ? 'focus' : ''}`} data-testid="check-row" data-code={f.code} data-level={f.level}>
                  <span className="check-level">{t(`check.level.${f.level}` as MessageKey)}</span>
                  <span className="check-text">{findingText(f, lang === 'en' ? 'en' : 'de')}</span>
                  {canShow && (
                    <button className="chip" onClick={() => showFinding(f)} data-testid="check-show">{t('check.show')}</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
