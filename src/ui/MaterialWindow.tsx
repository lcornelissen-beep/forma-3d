import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { editFeature, useStore } from '../core/store';
import type { Feature } from '../core/model';
import { FINISHES, MATERIALS, MATERIAL_GROUPS, finishesFor, materialById, splitMaterial, type FinishDef, type MaterialDef } from '../core/materials';
import { Icon } from './icons';
import { useT } from './useT';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** A ball in the look of the material: colour, gloss, metal reflections and pattern. */
export function MaterialBall({ def, finish, size = 48 }: { def?: MaterialDef; finish?: FinishDef; size?: number }) {
  const metal = (finish?.metalness ?? def?.metalness ?? 0) > 0.5;
  const rough = finish?.roughness ?? def?.roughness ?? 0.7;
  const color = finish?.color ?? def?.color ?? 0xdde2ea;
  const cls = ['mat-ball', metal ? 'metal' : '', def?.pattern && !finish ? `pat-${def.pattern}` : '', def?.opacity ? 'glass' : ''].join(' ');
  return (
    <span
      className={cls}
      aria-hidden="true"
      style={{ width: size, height: size, ['--ball' as string]: hex(color), ['--gloss' as string]: String(Math.round((1 - rough) * 100) / 100), ['--spread' as string]: `${Math.round(12 + rough * 34)}%` }}
    >
      <i />
    </span>
  );
}

/** The material of the selected body as one button; it opens the window with all materials. */
export function MaterialPicker({ featureId, value }: { featureId: string; value?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { base, finish } = splitMaterial(value);
  const def = materialById(base);
  const n = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (
    <>
      <div className="field material-field">
        <span>{t('props.material')}</span>
        <button className="mat-open" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="material-open">
          <MaterialBall def={def} finish={FINISHES.find((f) => f.id === finish)} size={34} />
          <span data-testid="material-name">
            {t(base ? `mat.${base}` : 'mat.default')}
            {finish && <small>{t(`finish.${finish}`)}</small>}
          </span>
          <Icon.chevron />
        </button>
      </div>
      {def?.E && def.yield && def.density ? (
        <p className="field-note" data-testid="material-values">{t('props.matValues', { e: Math.round(def.E / 1e8) / 10, re: n(def.yield / 1e6), rm: n((def.rm ?? def.yield) / 1e6), rho: n(def.density) })}</p>
      ) : null}
      {open && <MaterialWindow featureId={featureId} value={value} onClose={() => setOpen(false)} />}
    </>
  );
}

/** All materials as named balls in groups, with search; below them the surfaces that fit the chosen material. */
function MaterialWindow({ featureId, value, onClose }: { featureId: string; value?: string; onClose: () => void }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const [q, setQ] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const { base, finish } = splitMaterial(value);
  const finishes = finishesFor(materialById(base));
  const set = (material: string | undefined) => editFeature(featureId, { material } as Partial<Feature>);
  const pick = (m: MaterialDef) => set(finish && finishesFor(m).some((x) => x.id === finish) ? `${m.id}+${finish}` : m.id);
  const groups = useMemo(() => {
    const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return MATERIAL_GROUPS.map((g) => ({
      g,
      list: MATERIALS.filter((m) => m.group === g && words.every((w) => `${t(`mat.${m.id}`)} ${m.grade ?? ''} ${t(`matgroup.${g}`)}`.toLowerCase().includes(w))),
    })).filter((x) => x.list.length);
  }, [q, t, lang]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    // start where the current material is
    listRef.current?.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'center' });
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return createPortal(
    <aside className="mat-window floating" role="dialog" aria-label={t('matwin.title')} data-testid="material-window">
      <header className="mat-head">
        <h2>{t('matwin.title')}</h2>
        <button className="icon-btn" onClick={onClose} aria-label={t('matwin.close')} title={t('matwin.close')} data-testid="material-close">×</button>
      </header>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('matwin.search')} aria-label={t('matwin.search')} data-testid="material-search" />
      <div className="mat-list" ref={listRef}>
        <div role="radiogroup" aria-label={t('props.material')}>
          {!q && (
            <div className="mat-grid">
              <button className={`mat-card ${!value ? 'on' : ''}`} role="radio" aria-checked={!value} onClick={() => set(undefined)} data-testid="material-default">
                <MaterialBall />
                <span>{t('mat.default')}</span>
              </button>
            </div>
          )}
          {groups.map(({ g, list }) => (
            <section key={g}>
              <h3 className="section-label">{t(`matgroup.${g}`)}</h3>
              <div className="mat-grid">
                {list.map((m) => (
                  <button key={m.id} className={`mat-card ${base === m.id ? 'on' : ''}`} role="radio" aria-checked={base === m.id} title={t(`mat.${m.id}`)} onClick={() => pick(m)} data-testid={`material-${m.id}`}>
                    <MaterialBall def={m} />
                    <span>{t(`mat.${m.id}`)}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
          {!groups.length && <p className="muted small">{t('matwin.none')}</p>}
        </div>
      </div>
      {base && finishes.length > 0 && (
        <div className="mat-finish" role="radiogroup" aria-label={t('props.finish')} data-testid="material-finishes">
          <h3 className="section-label">{t('props.finish')}</h3>
          <div className="mat-row">
            <button className={`mat-card ${!finish ? 'on' : ''}`} role="radio" aria-checked={!finish} onClick={() => set(base)} data-testid="finish-none">
              <MaterialBall def={materialById(base)} size={36} />
              <span>{t('finish.none')}</span>
            </button>
            {finishes.map((f) => (
              <button key={f.id} className={`mat-card ${finish === f.id ? 'on' : ''}`} role="radio" aria-checked={finish === f.id} title={t(`finish.${f.id}`)} onClick={() => set(`${base}+${f.id}`)} data-testid={`finish-${f.id}`}>
                <MaterialBall def={materialById(base)} finish={f} size={36} />
                <span>{t(`finish.${f.id}`)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>,
    document.querySelector('.app') ?? document.body,
  );
}
