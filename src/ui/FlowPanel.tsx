import { useEffect, useMemo, useState } from 'react';
import { commit, setState, useStore } from '../core/store';
import { simulateFlow, type FlowLine } from '../core/flowSim';
import { flowClock } from '../app/motionClock';
import { useT } from './useT';

const SPEEDS = [1, 5, 10, 30, 60];

/**
 * Material flow of the line: products run from station to station (animated in the 3D view between the
 * parts), with the takt, the output per hour, the bottleneck and per station how long it works, waits for
 * parts, is blocked, down or changing over, as stacked bars. Hours, demand, cycle times, machines and
 * buffers can be changed here.
 */
export function FlowPanel() {
  const t = useT();
  const open = useStore((s) => s.flowOpen);
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => s.lang);
  const line = doc.flow;
  const res = useMemo(() => (line && open ? simulateFlow(line) : null), [line, open]);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(flowClock.playing);
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(flowClock.t), 250);
    return () => clearInterval(id);
  }, [open]);
  useEffect(() => () => void (flowClock.playing = false), []);
  if (!open) return null;
  const num = (v: number, d = 0) => (Number.isFinite(v) ? (lang === 'de' ? v.toFixed(d).replace('.', ',') : v.toFixed(d)) : '∞');
  const update = (next: FlowLine) => commit({ ...doc, flow: next });
  const play = (on: boolean) => {
    flowClock.playing = on;
    setPlaying(on);
  };
  const close = () => {
    play(false);
    setState({ flowOpen: false });
  };
  const inner = line ? line.stations.filter((s) => s.kind !== 'source' && s.kind !== 'sink') : [];
  const parts = doc.parts ?? [];
  const show = (partId?: string) => {
    const p = partId ? parts.find((x) => x.id === partId) : undefined;
    if (p) setState({ selection: [...p.bodies], subSel: [] });
  };
  const setStation = (id: string, patch: Partial<FlowLine['stations'][number]>) => line && update({ ...line, stations: line.stations.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  return (
    <aside className="assistant floating fem-panel flow-panel" role="complementary" aria-label={t('flow.title')} data-testid="flow-panel">
      <header className="assistant-head">
        <h2>{t('flow.title')}</h2>
        <span className="grow" />
        <button className="icon-btn" onClick={close} aria-label={t('flow.close')} title={t('flow.close')}>×</button>
      </header>
      <div className="fem-body">
        {!line || !res ? (
          <p className="small muted" data-testid="flow-empty">{t('flow.empty')}</p>
        ) : (
          <>
            <div className="motion-controls">
              <button className="btn primary" onClick={() => play(!playing)} data-testid="flow-play">{t(playing ? 'motion.pause' : 'flow.play')}</button>
              <button className="btn" onClick={() => (flowClock.t = 0)} data-testid="flow-reset">{t('motion.reset')}</button>
              <label className="field inline">
                <span>{t('motion.speed')}</span>
                <select value={flowClock.speed} onChange={(e) => (flowClock.speed = Number(e.target.value))} data-testid="flow-speed">
                  {SPEEDS.map((v) => (
                    <option key={v} value={v}>{v}×</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="small muted" data-testid="flow-time">{t('flow.time', { m: num(Math.floor(now / 60)), s: String(Math.floor(now % 60)).padStart(2, '0') })}</p>
            <div className="web-params">
              <label className="field">
                <span>{t('flow.hours')}</span>
                <input type="number" min={0.5} step={0.5} value={line.hours ?? 8} onChange={(e) => Number(e.target.value) > 0 && update({ ...line, hours: Number(e.target.value) })} data-testid="flow-hours" />
              </label>
              <label className="field">
                <span>{t('flow.demand')}</span>
                <input type="number" min={0} step={10} value={line.demand ?? ''} onChange={(e) => update({ ...line, demand: Number(e.target.value) || undefined })} data-testid="flow-demand" />
              </label>
            </div>
            <p className="small" data-testid="flow-summary">
              <strong>{t('flow.output', { n: num(res.good), h: num(res.perHour, 0), u: line.unit ?? t('flow.pieces') })}</strong>
              {' · '}
              {t('flow.cycle', { s: num(res.lineCycle, 1) })}
              {res.takt !== undefined && <> · {t(res.meetsDemand ? 'flow.taktOk' : 'flow.taktMiss', { s: num(res.takt, 1) })}</>}
              <br />
              {t('flow.kpis', { b: inner[res.bottleneck]?.name ?? '', w: num(res.wip, 1), l: num(res.leadTime, 1), o: num(res.oee) })}
            </p>
            <div className="flow-legend small muted">
              <span className="sw working" /> {t('flow.working')} <span className="sw starved" /> {t('flow.starved')} <span className="sw blocked" /> {t('flow.blocked')} <span className="sw down" /> {t('flow.down')} <span className="sw setup" /> {t('flow.setup')}
            </div>
            <div className="flow-stations" data-testid="flow-stations">
              {res.stations.map((r, i) => {
                const s = inner[i];
                return (
                  <div key={r.id} className={`flow-station${i === res.bottleneck ? ' bottleneck' : ''}`} onMouseEnter={() => show(s.part)}>
                    <div className="flow-station-head">
                      <span className="flow-name">{r.name}{i === res.bottleneck && <em> · {t('flow.bottleneck')}</em>}</span>
                      <span className="muted small">{num(r.capacity)}/h</span>
                    </div>
                    <div className="flow-bar" title={`${num(r.working)} / ${num(r.starved)} / ${num(r.blocked)} / ${num(r.down)} / ${num(r.setup)} %`}>
                      <span className="working" style={{ width: `${r.working}%` }} />
                      <span className="starved" style={{ width: `${r.starved}%` }} />
                      <span className="blocked" style={{ width: `${r.blocked}%` }} />
                      <span className="down" style={{ width: `${r.down}%` }} />
                      <span className="setup" style={{ width: `${r.setup}%` }} />
                    </div>
                    <div className="flow-edit">
                      <label>
                        {t('flow.cycleS')}
                        <input type="number" min={0.1} step={0.5} value={s.cycle} onChange={(e) => Number(e.target.value) > 0 && setStation(s.id, { cycle: Number(e.target.value) })} data-testid={`flow-cycle-${s.id}`} />
                      </label>
                      <label>
                        {t('flow.machines')}
                        <input type="number" min={1} step={1} value={s.machines ?? 1} onChange={(e) => Number(e.target.value) >= 1 && setStation(s.id, { machines: Math.floor(Number(e.target.value)) })} data-testid={`flow-machines-${s.id}`} />
                      </label>
                      {i < inner.length - 1 && (
                        <label title={t('flow.bufferHint', { m: num(r.bufferMean, 1), x: String(r.bufferMax) })}>
                          {t('flow.buffer')}
                          <input type="number" min={0} step={1} value={s.buffer ?? 5} onChange={(e) => Number(e.target.value) >= 0 && setStation(s.id, { buffer: Math.floor(Number(e.target.value)) })} data-testid={`flow-buffer-${s.id}`} />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="field-note">{t('flow.note')}</p>
          </>
        )}
      </div>
    </aside>
  );
}
