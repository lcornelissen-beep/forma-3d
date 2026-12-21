import { useEffect, useMemo, useState } from 'react';
import { useT } from './useT';
import { Icon } from './icons';
import { bodyIdOf, toast, useStore } from '../core/store';
import { measure, massProps, type MassProps } from '../core/measure';
import { rebuild } from '../core/rebuild';
import { bodySpec } from '../kernel/spec';
import { kernel } from '../kernel/client';
import { materialById } from '../core/materials';
import { formatLength } from '../core/units';
import { findFeature } from '../core/model';

const SNAP_TEXT = { corner: 'snap.corner', mid: 'snap.mid', center: 'snap.center', edge: 'snap.edge', face: 'snap.face' } as const;

/** Right-hand panel of the measure tool: distance/angle of two picks and mass properties of a body. */
export function MeasurePanel() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const picks = useStore((s) => s.measure);
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const [mass, setMass] = useState<{ key: string; props: MassProps | null; busy: boolean }>({ key: '', props: null, busy: false });
  const L = (v: number) => formatLength(v, unit, lang);
  const num = (v: number, digits = 2) => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

  // body for the mass properties: the last picked one, else the selection
  const bodyId = picks.length ? picks[picks.length - 1].body : selection.length ? (bodyIdOf(doc, selection[0]) ?? undefined) : undefined;
  const solid = useMemo(() => (bodyId ? rebuild(doc).solids.find((x) => x.id === bodyId) : undefined), [doc, bodyId]);
  const spec = useMemo(() => (solid ? bodySpec(doc, solid) : null), [doc, solid]);
  const key = spec ? JSON.stringify(spec, (k, v) => (k === 'payload' ? undefined : v)) : '';
  useEffect(() => {
    if (tool !== 'measure' || !spec || !solid) return;
    let live = true;
    setMass({ key, props: null, busy: true });
    kernel
      .props(spec)
      .then((k) => {
        if (live) setMass({ key, props: massProps(k, materialById(solid.material)?.density ?? null), busy: false });
      })
      .catch(() => live && setMass({ key, props: null, busy: false }));
    return () => {
      live = false;
    };
    // the key stands for spec and material
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tool, solid?.material]);
  if (tool !== 'measure') return null;

  const r = picks.length === 2 ? measure(picks[0], picks[1]) : null;
  // volume/area/inertia in units that fit the display unit
  const small = unit !== 'm';
  const vol = (v: number) => (small ? `${num(v * 1e6)} cm³` : `${num(v, 4)} m³`);
  const area = (v: number) => (small ? `${num(v * 1e4)} cm²` : `${num(v, 3)} m²`);
  const kg = (v: number) => (v < 1 ? `${num(v * 1000, 1)} g` : `${num(v, 3)} kg`);
  const inertia = (v: number) => (small ? `${num(v * 1e6, 1)} kg·mm²` : `${num(v, 4)} kg·m²`);
  const m = mass.key === key ? mass.props : null;
  const name = bodyId ? (findFeature(doc, bodyId)?.name ?? bodyId) : '';

  const copy = () => {
    const lines: string[] = [];
    if (r) {
      lines.push(`${t('measure.distance')}: ${L(r.distance)}`, `ΔX ${L(r.dx)}  ΔY ${L(r.dy)}  ΔZ ${L(r.dz)}`);
      if (r.normalDistance !== undefined) lines.push(`${t('measure.normal')}: ${L(r.normalDistance)}`);
      if (r.angle !== undefined) lines.push(`${t('measure.angle')}: ${num(r.angle, 2)}°`);
    }
    if (m) {
      lines.push(`${t('measure.mass')} ${name}`, `${t('measure.volume')}: ${vol(m.volume)}`, `${t('measure.area')}: ${area(m.area)}`);
      if (m.mass !== null) lines.push(`${t('measure.massValue')}: ${kg(m.mass)}`);
      lines.push(`${t('measure.center')}: ${m.center.map(L).join(', ')}`);
      if (m.inertia) lines.push(`Ixx ${inertia(m.inertia.xx)}  Iyy ${inertia(m.inertia.yy)}  Izz ${inertia(m.inertia.zz)}`);
    }
    void navigator.clipboard?.writeText(lines.join('\n')).then(() => toast(t('measure.copied')));
  };

  return (
    <aside className="panel right floating" data-testid="measure-panel" aria-live="polite">
      <h2>{t('measure.title')}</h2>
      {!r && <p className="muted small">{t('measure.empty')}</p>}
      {picks.length === 1 && (
        <p className="small" data-testid="measure-point">
          {t('measure.point', { n: 1 })}
          {picks[0].snap && ` (${t(SNAP_TEXT[picks[0].snap])})`}: {picks[0].p.map(L).join(', ')}
        </p>
      )}
      {picks.length === 2 && (
        <p className="small muted" data-testid="measure-snaps">
          {picks.map((q) => t(SNAP_TEXT[q.snap ?? 'face'])).join(' → ')}
        </p>
      )}
      {r && (
        <dl className="measure-list" data-testid="measure-result">
          <dt>{t('measure.distance')}</dt>
          <dd className="measure-main" data-testid="measure-distance">{L(r.distance)}</dd>
          <dt>ΔX · ΔY · ΔZ</dt>
          <dd>{L(r.dx)} · {L(r.dy)} · {L(r.dz)}</dd>
          {r.normalDistance !== undefined && (
            <>
              <dt>{t('measure.normal')}</dt>
              <dd data-testid="measure-normal">{L(r.normalDistance)}</dd>
            </>
          )}
          {r.angle !== undefined && (
            <>
              <dt>{t('measure.angle')}</dt>
              <dd data-testid="measure-angle">{num(r.angle, 2)}°</dd>
            </>
          )}
        </dl>
      )}
      <div className="section-label">
        {t('measure.mass')} {name && <span className="muted">{t('measure.massOf', { name })}</span>}
      </div>
      {!spec && <p className="muted small">{t('measure.pickBody')}</p>}
      {spec && !m && <p className="muted small">{t('measure.computing')}</p>}
      {m && (
        <dl className="measure-list" data-testid="mass-props">
          <dt>{t('measure.volume')}</dt>
          <dd data-testid="mass-volume">{vol(m.volume)}</dd>
          <dt>{t('measure.area')}</dt>
          <dd>{area(m.area)}</dd>
          <dt>{t('measure.massValue')}</dt>
          <dd data-testid="mass-mass">{m.mass === null ? <span className="muted">{t('measure.noDensity')}</span> : kg(m.mass)}</dd>
          <dt>{t('measure.center')}</dt>
          <dd data-testid="mass-center">{m.center.map(L).join(', ')}</dd>
          {m.inertia && (
            <>
              <dt>{t('measure.inertia')}</dt>
              <dd>
                Ixx {inertia(m.inertia.xx)}
                <br />
                Iyy {inertia(m.inertia.yy)}
                <br />
                Izz {inertia(m.inertia.zz)}
              </dd>
            </>
          )}
        </dl>
      )}
      {(r || m) && (
        <div className="chips">
          <button className="chip" onClick={copy} data-testid="measure-copy">
            <Icon.share /> {t('measure.copy')}
          </button>
        </div>
      )}
    </aside>
  );
}
