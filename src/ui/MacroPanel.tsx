import { useEffect, useState } from 'react';
import { setState, useStore } from '../core/store';
import type { Macro, MacroResult } from '../core/macro';
import { loadMacros, newMacro, runMacroNow, saveMacros } from '../app/macros';
import type { MessageKey } from '../i18n';
import { useT } from './useT';

/** The forma interface, one line each: call and what it does (text key). */
const API: [string, MessageKey][] = [
  ['forma.box(w, d, h, { x, y, z, name })', 'macro.api.box'],
  ['forma.cylinder(r, h, { x, y, z })', 'macro.api.cylinder'],
  ['forma.rect(w, d, { x, y, z })', 'macro.api.rect'],
  ['forma.circle(r, { x, y, z })', 'macro.api.circle'],
  ['forma.extrude(sketch, h)', 'macro.api.extrude'],
  ['forma.union / subtract / intersect(a, b)', 'macro.api.boolean'],
  ['forma.fillet(body, r, edges) · chamfer(body, d)', 'macro.api.fillet'],
  ['forma.shell(body, t)', 'macro.api.shell'],
  ['forma.row(body, n, dx, dy) · around(body, n, cx, cy)', 'macro.api.pattern'],
  ["forma.variable('name', expr, 'mm')", 'macro.api.variable'],
  ["forma.find('Name') · get(id) · features()", 'macro.api.find'],
  ['forma.update(id, fields) · remove(id) · add(step)', 'macro.api.update'],
  ['forma.log(…)', 'macro.api.log'],
];

/**
 * Makros: small scripts that build or change the model through the `forma` interface.
 * Saved in this browser; a run is one undo step.
 */
export function MacroPanel() {
  const t = useT();
  const open = useStore((s) => s.macroOpen);
  const [list, setList] = useState<Macro[]>(() => loadMacros());
  const [cur, setCur] = useState(0);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<MacroResult | null>(null);
  const [showApi, setShowApi] = useState(false);
  useEffect(() => saveMacros(list), [list]);
  if (!open) return null;
  const m = list[Math.min(cur, list.length - 1)];
  const edit = (p: Partial<Macro>) => setList((l) => l.map((x) => (x.id === m.id ? { ...x, ...p } : x)));
  const add = () => {
    const n = newMacro(list);
    setList([...list, n]);
    setCur(list.length);
    setOut(null);
  };
  const remove = () => {
    if (list.length <= 1) return;
    setList(list.filter((x) => x.id !== m.id));
    setCur(0);
    setOut(null);
  };
  const run = async () => {
    if (!m || busy) return;
    setBusy(true);
    setOut(null);
    try {
      setOut(await runMacroNow(m));
    } finally {
      setBusy(false);
    }
  };
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void run();
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const el = e.currentTarget;
      const { selectionStart: a, selectionEnd: b, value } = el;
      edit({ code: value.slice(0, a) + '  ' + value.slice(b) });
      requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
    }
  };
  return (
    <aside className="assistant floating fem-panel macro-panel" role="complementary" aria-label={t('macro.title')} data-testid="macro-panel">
      <header className="assistant-head">
        <h2>{t('macro.title')}</h2>
        <span className="grow" />
        <button className="icon-btn" onClick={() => setState({ macroOpen: false })} aria-label={t('ai.close')} title={t('ai.close')}>×</button>
      </header>
      <div className="fem-body">
        <p className="field-note">{t('macro.intro')}</p>
        <div className="macro-bar">
          <select aria-label={t('macro.pick')} value={m?.id} onChange={(e) => { setCur(list.findIndex((x) => x.id === e.target.value)); setOut(null); }} data-testid="macro-select">
            {list.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
          </select>
          <button className="btn small" onClick={add} data-testid="macro-new">+ {t('macro.new')}</button>
          <button className="btn-link" onClick={remove} disabled={list.length <= 1} data-testid="macro-delete">{t('macro.delete')}</button>
        </div>
        {m && (
          <>
            <label className="field">
              <span>{t('macro.name')}</span>
              <input value={m.name} onChange={(e) => edit({ name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} data-testid="macro-name" />
            </label>
            <textarea
              className="macro-code"
              spellCheck={false}
              value={m.code}
              rows={12}
              aria-label={t('macro.code')}
              onChange={(e) => edit({ code: e.target.value })}
              onKeyDown={onKey}
              data-testid="macro-code"
            />
            <div className="fem-actions">
              <button className="btn primary" onClick={() => void run()} disabled={busy} data-testid="macro-run">{busy ? t('macro.running') : t('macro.run')}</button>
              <span className="muted small">{t('macro.runKey')}</span>
              <span className="grow" />
              <button className="btn-link" onClick={() => setShowApi(!showApi)} aria-expanded={showApi} data-testid="macro-api-toggle">{t('macro.api')}</button>
            </div>
          </>
        )}
        {out && (
          <div className="macro-out" data-testid="macro-output" role="status">
            {out.error ? (
              <p className="field-error" data-testid="macro-error">
                {out.line ? t('macro.errorLine', { line: out.line }) + ' ' : ''}
                {out.error}
                {out.changes > 0 ? ` ${t('macro.nothingChanged')}` : ''}
              </p>
            ) : (
              <p className="field-note" data-testid="macro-ok">{out.changes ? t('macro.changes', { n: out.changes }) : t('macro.noChanges')}</p>
            )}
            {out.logs.map((l, i) => (
              <code key={i} className="macro-log">{l}</code>
            ))}
          </div>
        )}
        {showApi && (
          <dl className="macro-api" data-testid="macro-api">
            {API.map(([sig, key]) => (
              <div key={sig}>
                <dt><code>{sig}</code></dt>
                <dd>{t(key)}</dd>
              </div>
            ))}
            <p className="field-note">{t('macro.api.units')}</p>
          </dl>
        )}
      </div>
    </aside>
  );
}
