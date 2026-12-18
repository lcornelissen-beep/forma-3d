import { useEffect, useMemo, useState } from 'react';
import { devicesOf, grafcet, signalsAt } from '../core/electric';
import { exportSignalCsv, runCommand } from '../app/commands';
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
  const tab = motion.tab ?? 'motion';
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
        <div className="segmented calc-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'motion'} className={tab === 'motion' ? 'on' : ''} onClick={() => set({ tab: 'motion' })} data-testid="motion-tab-motion">{t('motion.tab.motion')}</button>
          <button role="tab" aria-selected={tab === 'plc'} className={tab === 'plc' ? 'on' : ''} onClick={() => set({ tab: 'plc' })} data-testid="motion-tab-plc">{t('motion.tab.plc')}</button>
        </div>
        {tab === 'plc' ? (
          <PlcView now={now} running={motion.playing || now > 0} />
        ) : (
          <>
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
          </>
        )}
      </div>
    </aside>
  );
}

/**
 * PLC view of the running machine: the step sequence (GRAFCET, active step marked), inputs and outputs
 * with their state as lamps, reference designations after IEC 81346 and the signal list as CSV.
 */
function PlcView({ now, running }: { now: number; running: boolean }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => (s.lang === 'en' ? 'en' : 'de'));
  const devices = useMemo(() => devicesOf(doc, lang), [doc, lang]);
  const graf = useMemo(() => grafcet(doc, devices, lang), [doc, devices, lang]);
  const sig = signalsAt(doc, devices, now, running);
  const notes = useStore((s) => s.cabinetNotes);
  const cyc = cycleTime(doc);
  const tc = cyc ? now % cyc : now;
  const active = !running ? 0 : (graf.find((g) => g.n > 0 && tc >= g.start && tc < g.end)?.n ?? 0);
  const show = (part?: string) => {
    const p = part ? (doc.parts ?? []).find((x) => x.id === part) : undefined;
    if (p) setState({ selection: [...p.bodies], subSel: [] });
  };
  if (!(doc.parts ?? []).some((p) => p.joint?.drive)) return <p className="small muted" data-testid="plc-empty">{t('plc.empty')}</p>;
  const io = (dir: 'I' | 'Q') => (
    <ul className="plc-io" data-testid={`plc-${dir === 'I' ? 'inputs' : 'outputs'}`}>
      {devices.filter((d) => d.io === dir).map((d) => (
        <li key={d.id} className={sig[d.id] ? 'on' : ''} data-testid={`plc-sig-${d.id}`} data-on={sig[d.id] ? '1' : '0'} onMouseEnter={() => show(d.part)}>
          <span className="plc-lamp" aria-label={t(sig[d.id] ? 'plc.on' : 'plc.off')} />
          <span className="plc-addr">{d.addr}</span>
          <strong>{d.bmk}</strong>
          <span className="plc-name">{d.name}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <h3 className="small">{t('plc.sequence')}</h3>
      <ol className="plc-graf" data-testid="plc-grafcet">
        {graf.map((g) => (
          <li key={g.n} className={g.n === active ? 'active' : ''} data-testid={`plc-step-${g.n}`}>
            <span className={`plc-step${g.n === 0 ? ' initial' : ''}`}>{g.n}</span>
            <div>
              <strong>{g.name}</strong>
              {g.actions.length > 0 && <div className="small">{g.actions.join(' · ')}</div>}
              <div className="small muted">↓ {g.transition}</div>
            </div>
          </li>
        ))}
      </ol>
      <h3 className="small">{t('plc.inputs')}</h3>
      {io('I')}
      <h3 className="small">{t('plc.outputs')}</h3>
      {io('Q')}
      <div className="plc-actions">
        <button className="btn" onClick={() => setState({ schematic: { open: true, sheet: 0, kind: 'electric' } })} data-testid="plc-schematic">{t('plc.schematic')}</button>
        <button className="btn" onClick={() => runCommand('cabinet')} data-testid="plc-cabinet">{t('plc.cabinet')}</button>
        <button className="btn" onClick={exportSignalCsv} data-testid="plc-csv">{t('plc.csv')}</button>
      </div>
      {notes && (
        <>
          <h3 className="small">{t('plc.cabinetTitle')}</h3>
          <ul className="plc-notes" data-testid="plc-cabinet-notes">
            {notes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </>
      )}
      <p className="field-note">{t('plc.note')}</p>
    </>
  );
}
