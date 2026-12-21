import { useMemo, useState } from 'react';
import { addKit } from '../core/machineKit';
import { buildRoofFrame, footprintOf, timberListCsv, type RoofFrameParams, type TimberPiece } from '../core/roofFrame';
import { commit, getState, setState, toast, useStore } from '../core/store';
import { expandChain, wallGeometry } from '../core/walls';
import { runCommand } from '../app/commands';
import { saveFile } from '../app/files';
import { useT } from './useT';
import type { MessageKey } from '../i18n';

type Choice = Pick<RoofFrameParams, 'kind' | 'pitch' | 'knee' | 'snow' | 'spacing' | 'length' | 'depth'>;

/** Timber roof frame (Dachstuhl): choices only; footprint from the selected room when there is one. */
export function RoofFrameDialog() {
  const t = useT();
  const open = useStore((s) => s.roofFrameOpen);
  const lang = useStore((s) => (s.lang === 'en' ? 'en' : 'de'));
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  const [c, setC] = useState<Choice>({ kind: 'gable', pitch: 40, knee: 0.5, snow: 0.85, spacing: 0.8, length: 12, depth: 9 });
  const [done, setDone] = useState<{ notes: string[]; list: TimberPiece[] } | null>(null);
  const room = useMemo(() => {
    const walls = doc.features.filter((f) => f.type === 'wall' && f.closed);
    const w = walls.find((f) => selection.includes(f.id)) ?? (walls.length === 1 ? walls[0] : undefined);
    const g = w?.type === 'wall' ? wallGeometry(w) : null;
    return w?.type === 'wall' && g ? footprintOf(w, expandChain(g.outer)) : null;
  }, [doc, selection]);
  if (!open) return null;
  const close = () => {
    setDone(null);
    setState({ roofFrameOpen: false });
  };
  const build = () => {
    const r = buildRoofFrame({ ...c, ...(room ?? { x0: 0, z0: 0, floor: 0 }) }, lang);
    commit(addKit(getState().doc, r), { selection: [] });
    setState({ labels: false });
    runCommand('view.iso');
    runCommand('zoomFit');
    toast(t('roofFrame.built', { n: r.list.reduce((s, e) => s + e.count, 0) }));
    setDone({ notes: r.notes, list: r.list });
  };
  const f = (v: number) => (lang === 'de' ? String(v).replace('.', ',') : String(v));
  const pick = <K extends keyof Choice>(key: K, label: string, list: Choice[K][], text: (v: Choice[K]) => string) => (
    <div className="field">
      <span>{label}</span>
      <div className="chips" role="radiogroup" aria-label={label} data-testid={`roof-${key}`}>
        {list.map((v) => (
          <button key={String(v)} className={`chip${v === c[key] ? ' on' : ''}`} role="radio" aria-checked={v === c[key]} onClick={() => setC({ ...c, [key]: v })}>
            {text(v)}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="overlay overlay-top" onMouseDown={close}>
      <div className="dialog machine-dialog roof-frame" role="dialog" aria-label={t('roofFrame.title')} onMouseDown={(e) => e.stopPropagation()} data-testid="roof-frame-dialog">
        <h2>{t('roofFrame.title')}</h2>
        {done ? (
          <>
            <h3 className="small">{t('machine.notes')}</h3>
            <div className="machine-notes" data-testid="roof-notes">
              {done.notes.map((n, i) => (
                <p key={i}>{n}</p>
              ))}
            </div>
            <h3 className="small">{t('roofFrame.list')}</h3>
            <div className="machine-notes">
              <table className="timber-list" data-testid="roof-list">
                <thead>
                  <tr>
                    {(['pos', 'qty', 'name', 'section', 'length', 'grade'] as const).map((k) => (
                      <th key={k}>{t(`roofFrame.col.${k}` as MessageKey)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {done.list.map((e) => (
                    <tr key={e.pos}>
                      <td>{e.pos}</td>
                      <td>{e.count}</td>
                      <td>{e.name}</td>
                      <td>{e.b}/{e.h}</td>
                      <td>{f(e.length)}</td>
                      <td>{e.grade}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="dialog-actions">
              <button className="btn" onClick={() => saveFile(timberListCsv(done.list, lang), lang === 'de' ? 'Holzliste.csv' : 'timber-list.csv', 'text/csv')} data-testid="roof-csv">{t('roofFrame.csv')}</button>
              <button className="btn primary" onClick={close} data-testid="roof-close">{t('ai.close')}</button>
            </div>
          </>
        ) : (
          <>
            <p className="field-note">{t('roofFrame.intro', { where: room ? t('roofFrame.fromRoom', { l: f(Math.round(room.length * 100) / 100), d: f(Math.round(room.depth * 100) / 100) }) : t('roofFrame.fromSize') })}</p>
            {pick('kind', t('roofFrame.kind'), ['gable', 'hip'], (v) => t(`roofFrame.kind.${v}` as MessageKey))}
            {pick('pitch', t('roofFrame.pitch'), [25, 30, 35, 40, 45], (v) => `${v}°`)}
            {pick('knee', t('roofFrame.knee'), [0, 0.5, 1], (v) => `${f(v)} m`)}
            {pick('snow', t('roofFrame.snow'), [0.65, 0.85, 1.1], (v) => `${v === 0.65 ? 1 : v === 0.85 ? 2 : 3} · ${f(v)} kN/m²`)}
            {pick('spacing', t('roofFrame.spacing'), [0.65, 0.8, 0.9], (v) => `${f(v)} m`)}
            {!room && pick('length', t('roofFrame.length'), [8, 10, 12, 16], (v) => `${v} m`)}
            {!room && pick('depth', t('roofFrame.depth'), [7, 8, 9, 10.5], (v) => `${f(v)} m`)}
            <div className="dialog-actions">
              <button className="btn" onClick={close}>{t('machine.cancel')}</button>
              <button className="btn primary" onClick={build} data-testid="roof-build">{t('roofFrame.build')}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
