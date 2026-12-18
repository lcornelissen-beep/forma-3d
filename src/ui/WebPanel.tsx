import { useMemo } from 'react';
import { commit, setState, useStore } from '../core/store';
import { simulateWeb, WEB_MATERIALS, type WebIssue, type WebLine } from '../core/webTension';
import { useT } from './useT';

const ISSUE_KEYS: Record<WebIssue, string> = {
  over: 'web.issue.over',
  low: 'web.issue.low',
  yield: 'web.issue.yield',
  slip: 'web.issue.slip',
  air: 'web.issue.air',
  deflect: 'web.issue.deflect',
  soft: 'web.issue.soft',
  sag: 'web.issue.sag',
  compress: 'web.issue.compress',
};

/**
 * Web tension of the line: the web (film, paper, strip) from the unwind over the rollers to the winder,
 * with the tension in every span as a bar (green within the recommended range), and per roller slip,
 * air film, deflection and drive power. Material, thickness, width, speed and the draws can be changed here.
 */
export function WebPanel() {
  const t = useT();
  const open = useStore((s) => s.webOpen);
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => s.lang);
  const line = doc.web;
  const res = useMemo(() => (line ? simulateWeb(line) : null), [line]);
  if (!open) return null;
  const num = (v: number, d = 0) => (Number.isFinite(v) ? (lang === 'de' ? v.toFixed(d).replace('.', ',') : v.toFixed(d)) : '∞');
  const update = (next: WebLine, _what: string) => commit({ ...doc, web: next });
  const close = () => setState({ webOpen: false });
  const maxT = res ? Math.max(res.recommended[1] * 1.6, ...res.spans.map((s) => s.tension)) : 1;
  const parts = doc.parts ?? [];
  const show = (partId?: string) => {
    const p = partId ? parts.find((x) => x.id === partId || x.name === partId) ?? parts.find((x) => x.name.startsWith(partId)) : undefined;
    if (p) setState({ selection: [...p.bodies], subSel: [] });
  };
  return (
    <aside className="assistant floating fem-panel web-panel" role="complementary" aria-label={t('web.title')} data-testid="web-panel">
      <header className="assistant-head">
        <h2>{t('web.title')}</h2>
        <span className="grow" />
        <button className="icon-btn" onClick={close} aria-label={t('web.close')} title={t('web.close')}>×</button>
      </header>
      <div className="fem-body">
        {!line || !res ? (
          <p className="small muted" data-testid="web-empty">{t('web.empty')}</p>
        ) : (
          <>
            <div className="web-params">
              <label className="field">
                <span>{t('web.material')}</span>
                <select value={line.material} onChange={(e) => update({ ...line, material: e.target.value as WebLine['material'] }, t('web.material'))} data-testid="web-material">
                  {WEB_MATERIALS.map((m) => (
                    <option key={m.id} value={m.id}>{lang === 'de' ? m.de : m.en}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('web.thickness')}</span>
                <input type="number" min={1} step={1} value={line.thickness} onChange={(e) => Number(e.target.value) > 0 && update({ ...line, thickness: Number(e.target.value) }, t('web.thickness'))} data-testid="web-thickness" />
              </label>
              <label className="field">
                <span>{t('web.width')}</span>
                <input type="number" min={1} step={10} value={line.width} onChange={(e) => Number(e.target.value) > 0 && update({ ...line, width: Number(e.target.value) }, t('web.width'))} data-testid="web-width" />
              </label>
              <label className="field">
                <span>{t('web.speed')}</span>
                <input type="number" min={0} step={10} value={line.speed} onChange={(e) => Number(e.target.value) >= 0 && update({ ...line, speed: Number(e.target.value) }, t('web.speed'))} data-testid="web-speed" />
              </label>
            </div>
            <p className="small" data-testid="web-summary">
              {t('web.summary', { lo: num(res.recommended[0]), hi: num(res.recommended[1]), p: num(res.drive, 2), b: num(res.braking, 2), n: String(res.issues) })}
            </p>
            <h3 className="small">{t('web.spans')}</h3>
            <div className="web-spans" data-testid="web-spans">
              {res.spans.map((s, i) => {
                const ok = !s.issues.length && s.tension >= res.recommended[0] * 0.5;
                return (
                  <div key={i} className={`web-span${ok ? '' : ' warn'}`} title={`${s.from} → ${s.to}: ${num(s.tension)} N · ${num(s.perWidth)} N/m · ${num(s.stress, 2)} MPa · ${num(s.strain, 3)} % · ${num(s.ofYield)} % Rp`}>
                    <span className="web-span-name">{s.from} → {s.to}</span>
                    <span className="web-bar-track">
                      <span className="web-bar-ok" style={{ left: `${(res.recommended[0] / maxT) * 100}%`, width: `${((res.recommended[1] - res.recommended[0]) / maxT) * 100}%` }} />
                      <span className="web-bar" style={{ width: `${Math.min(100, (s.tension / maxT) * 100)}%` }} />
                    </span>
                    <span className="web-span-val">{num(s.tension)} N</span>
                    {s.issues.length > 0 && <span className="web-issues">{s.issues.map((k) => t(ISSUE_KEYS[k] as never)).join(' · ')}</span>}
                  </div>
                );
              })}
            </div>
            <h3 className="small">{t('web.rollers')}</h3>
            <table className="web-table" data-testid="web-rollers">
              <thead>
                <tr>
                  <th>{t('web.col.roller')}</th>
                  <th>{t('web.col.draw')}</th>
                  <th>{t('web.col.load')}</th>
                  <th>{t('web.col.power')}</th>
                  <th>{t('web.col.check')}</th>
                </tr>
              </thead>
              <tbody>
                {line.elements.map((e, i) => {
                  const r = res.rollers[i];
                  const driven = e.kind === 'driven' || e.kind === 'nip';
                  return (
                    <tr key={e.id} className={r.issues.length ? 'warn' : ''} onMouseEnter={() => show(e.part)}>
                      <td title={t(`web.kind.${e.kind}` as never)}>{e.name}</td>
                      <td>
                        {driven ? (
                          <input
                            type="number"
                            step={0.05}
                            value={e.draw ?? 0}
                            aria-label={t('web.col.draw')}
                            onChange={(ev) => update({ ...line, elements: line.elements.map((x) => (x.id === e.id ? { ...x, draw: Number(ev.target.value) } : x)) }, `${e.name}: ${t('web.col.draw')}`)}
                            data-testid={`web-draw-${e.id}`}
                          />
                        ) : e.tension !== undefined ? (
                          `${num(e.tension)} N`
                        ) : r.trim !== undefined ? (
                          `${num(r.trim, 2)} %`
                        ) : (
                          '–'
                        )}
                      </td>
                      <td>{num(r.load)} N</td>
                      <td>{r.power ? `${num(r.power, 2)} kW` : '–'}</td>
                      <td className="web-issues">{r.issues.length ? r.issues.map((k) => t(ISSUE_KEYS[k] as never)).join(' · ') : '✓'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {res.winder && (
              <p className="small muted" data-testid="web-winder">
                {t('web.winder', { a: num(res.winder.atCore), b: num(res.winder.atFull), m: num(res.winder.torqueFull, 1) })}
              </p>
            )}
            <p className="field-note">{t('web.note')}</p>
          </>
        )}
      </div>
    </aside>
  );
}
