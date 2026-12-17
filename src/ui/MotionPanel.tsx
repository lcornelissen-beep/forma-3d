import { useEffect, useState } from 'react';
import { cycleTime, driveText } from '../core/motion';
import { setState, useStore } from '../core/store';
import { motionClock } from '../app/motionClock';
import { useT } from './useT';

const SPEEDS = [0.25, 0.5, 1, 2, 4];

/**
 * Motion study: plays the joints of the machine (rollers turn, arms swing, cylinders stroke) and its
 * sequence as a bar chart with the cycle time, like a simple virtual commissioning.
 */
export function MotionPanel() {
  const t = useT();
  const motion = useStore((s) => s.motion);
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => s.lang);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!motion.open) return;
    const id = setInterval(() => setNow(motionClock.t), 200);
    return () => clearInterval(id);
  }, [motion.open]);
  if (!motion.open) return null;
  const moving = (doc.parts ?? []).filter((p) => p.joint);
  const steps = [...(doc.motionSteps ?? [])].sort((a, b) => a.start - b.start);
  const cyc = cycleTime(doc);
  const tc = cyc ? now % cyc : now;
  const num = (v: number) => (lang === 'de' ? v.toFixed(1).replace('.', ',') : v.toFixed(1));
  const set = (m: Partial<typeof motion>) => setState({ motion: { ...motion, ...m } });
  return (
    <aside className="assistant floating fem-panel motion-panel" role="complementary" aria-label={t('motion.title')} data-testid="motion-panel">
      <header className="assistant-head">
        <h2>{t('motion.title')}</h2>
        <span className="grow" />
        <button className="icon-btn" onClick={() => setState({ motion: { ...motion, open: false, playing: false } })} aria-label={t('motion.close')} title={t('motion.close')}>×</button>
      </header>
      <div className="fem-body">
        <div className="motion-controls">
          <button className="btn primary" onClick={() => set({ playing: !motion.playing })} disabled={!moving.length} data-testid="motion-play">
            {t(motion.playing ? 'motion.pause' : 'motion.play')}
          </button>
          <button className="btn" onClick={() => (motionClock.reset = true)} data-testid="motion-reset">{t('motion.reset')}</button>
          <label className="field inline">
            <span>{t('motion.speed')}</span>
            <select value={motion.speed} onChange={(e) => set({ speed: Number(e.target.value) })} data-testid="motion-speed">
              {SPEEDS.map((v) => (
                <option key={v} value={v}>{String(v).replace('.', lang === 'de' ? ',' : '.')}×</option>
              ))}
            </select>
          </label>
        </div>
        <p className="small muted" data-testid="motion-time">
          {t('motion.time', { s: num(tc) })}
          {cyc > 0 && <> · <strong>{t('motion.cycle', { s: num(cyc) })}</strong></>}
        </p>
        {steps.length > 0 && (
          <>
            <label className="check">
              <input type="checkbox" checked={motion.sequence} onChange={(e) => set({ sequence: e.target.checked })} data-testid="motion-sequence" />
              <span>{t('motion.sequence')}</span>
            </label>
            <h3 className="small">{t('motion.steps')}</h3>
            <div className="gantt" data-testid="motion-steps">
              {steps.map((st) => {
                const active = motion.sequence && tc >= st.start && tc <= st.start + st.duration;
                return (
                  <div key={st.id} className={`gantt-row${active ? ' active' : ''}`} title={`${st.name}: ${num(st.duration)} s`}>
                    <span className="gantt-name">{st.name}</span>
                    <span className="gantt-track">
                      <span className="gantt-bar" style={{ left: `${(st.start / (cyc || 1)) * 100}%`, width: `${Math.max(1, (st.duration / (cyc || 1)) * 100)}%` }} />
                    </span>
                    <span className="gantt-time">{num(st.duration)} s</span>
                  </div>
                );
              })}
              {cyc > 0 && <span className="gantt-now" style={{ left: `calc(var(--gantt-name) + (100% - var(--gantt-name) - var(--gantt-time)) * ${tc / cyc})` }} />}
            </div>
          </>
        )}
        <h3 className="small">{t('motion.joints')} ({moving.length})</h3>
        <ul className="motion-list" data-testid="motion-joints">
          {moving.map((p) => (
            <li key={p.id}>
              <span>{p.name}</span>
              <span className="muted small">{t(p.joint!.kind === 'slider' ? 'motion.slider' : 'motion.revolute')} · {driveText(doc, p, lang)}</span>
            </li>
          ))}
        </ul>
        <p className="field-note">{t('motion.slowNote')}</p>
      </div>
    </aside>
  );
}
