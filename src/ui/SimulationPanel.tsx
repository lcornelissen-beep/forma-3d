import { useState } from 'react';
import { FEM_MATERIALS } from '../core/fem';
import { femColor, femView } from '../core/femState';
import type { LoadDir } from '../core/model';
import { rebuild } from '../core/rebuild';
import { addFixture, addLoad, closeStudy, removeStudyItem, setState, updateStudy, useStore } from '../core/store';
import { cancelStudy, runStudy, selectMode } from '../app/simulation';
import type { MessageKey } from '../i18n';
import { useT } from './useT';

const DIRS: LoadDir[] = ['down', 'up', 'normal', '+x', '-x', '+z', '-z'];

/**
 * Strength check (FEM): hold faces, load faces, compute, then the stress as colours on the body with the
 * largest stress, displacement and the safety factor against the material's yield strength.
 */
export function SimulationPanel() {
  const t = useT();
  const open = useStore((s) => s.femOpen);
  const doc = useStore((s) => s.doc);
  const fem = useStore((s) => s.fem);
  const lang = useStore((s) => s.lang);
  const subSel = useStore((s) => s.subSel);
  const [force, setForce] = useState('500');
  const [dir, setDir] = useState<LoadDir>('down');
  if (!open) return null;
  const study = doc.study;
  const body = study ? rebuild(doc).solids.find((x) => x.id === study.body) : undefined;
  const bodyName = body ? (doc.features.find((f) => f.id === body.id)?.name ?? body.id) : '–';
  const picked = subSel.some((e) => e.kind === 'face' && e.body === study?.body);
  const num = (v: number, dp: number) => (lang === 'de' ? v.toFixed(dp).replace('.', ',') : v.toFixed(dp));
  const cm2 = (a: number) => num(a * 1e4, a * 1e4 < 10 ? 2 : 1);
  const sum = fem.summary;
  const fresh = fem.status === 'done' && fem.kind !== 'modes' && sum && !!femView(doc);
  const modes = fem.status === 'done' && fem.kind === 'modes' && femView(doc) ? fem.modes : undefined;
  const hz = (f: number) => (f >= 100 ? num(f, 0) : num(f, f >= 10 ? 1 : 2));
  const verdict = sum ? (sum.safety >= 2 ? 'ok' : sum.safety >= 1 ? 'tight' : 'fail') : null;
  const forceN = Number(force.replace(',', '.'));
  return (
    <aside className="assistant floating fem-panel" role="complementary" aria-label={t('fem.title')} data-testid="fem-panel">
      <header className="assistant-head">
        <h2>{t('fem.title')}</h2>
        <span className="grow" />
        <button className="icon-btn" onClick={() => closeStudy()} aria-label={t('ai.close')} title={t('ai.close')}>×</button>
      </header>
      <div className="fem-body">
        <p className="field-note">{t('fem.intro')}</p>
        <div className="fem-row">
          <span>{t('fem.body')}</span>
          <strong data-testid="fem-body">{bodyName}</strong>
        </div>
        {study && (
          <label className="field">
            <span>{t('fem.material')}</span>
            <select data-testid="fem-material" value={study.material && FEM_MATERIALS[study.material] ? study.material : 'steel'} onChange={(e) => updateStudy({ material: e.target.value })}>
              {Object.keys(FEM_MATERIALS).map((id) => (
                <option key={id} value={id}>{t(`fem.mat.${id}` as MessageKey)} – {t('fem.yieldShort', { mpa: Math.round(FEM_MATERIALS[id].yield / 1e6) })}</option>
              ))}
            </select>
          </label>
        )}

        <div className="section-label">1 · {t('fem.fixtures')}</div>
        <ul className="fem-list" data-testid="fem-fixtures">
          {study?.fixtures.map((f, i) => (
            <li key={i}>
              <span className="fem-dot fix" />
              {t('fem.fixtureItem', { area: cm2(f.area) })}
              <button className="btn-link" onClick={() => removeStudyItem('fixtures', i)} aria-label={t('fem.remove')}>×</button>
            </li>
          ))}
        </ul>
        <button className="btn small" data-testid="fem-add-fixture" disabled={!picked} onClick={() => addFixture()}>{t('fem.addFixture')}</button>

        <div className="section-label">2 · {t('fem.loads')}</div>
        <ul className="fem-list" data-testid="fem-loads">
          {study?.loads.map((l, i) => (
            <li key={i}>
              <span className="fem-dot load" />
              {t('fem.loadItem', { n: num(l.force, 0), dir: t(`fem.dir.${l.dir}` as MessageKey), area: cm2(l.area) })}
              <button className="btn-link" onClick={() => removeStudyItem('loads', i)} aria-label={t('fem.remove')}>×</button>
            </li>
          ))}
        </ul>
        <div className="fem-load-form">
          <label className="field">
            <span>{t('fem.force')}</span>
            <input data-testid="fem-force" inputMode="decimal" value={force} onChange={(e) => setForce(e.target.value)} />
          </label>
          <label className="field">
            <span>{t('fem.dir')}</span>
            <select data-testid="fem-dir" value={dir} onChange={(e) => setDir(e.target.value as LoadDir)}>
              {DIRS.map((d) => (
                <option key={d} value={d}>{t(`fem.dir.${d}` as MessageKey)}</option>
              ))}
            </select>
          </label>
        </div>
        <button className="btn small" data-testid="fem-add-load" disabled={!picked || !(forceN > 0)} onClick={() => addLoad(forceN, dir)}>{t('fem.addLoad')}</button>
        <p className="field-note">{t(picked ? 'fem.pickedHint' : 'fem.pickHint')}</p>

        <div className="section-label">3 · {t('fem.run')}</div>
        {study && (
          <label className="field">
            <span>{t('fem.mesh')}</span>
            <select data-testid="fem-fineness" value={study.fineness ?? 'medium'} onChange={(e) => updateStudy({ fineness: e.target.value as 'coarse' | 'medium' | 'fine' })}>
              {(['coarse', 'medium', 'fine'] as const).map((f) => (
                <option key={f} value={f}>{t(`fem.mesh.${f}`)}</option>
              ))}
            </select>
          </label>
        )}
        {fem.status === 'running' ? (
          <div className="fem-progress" data-testid="fem-running">
            <div className="fem-bar"><span style={{ width: `${Math.round(fem.progress * 100)}%` }} /></div>
            <button className="btn small" onClick={() => cancelStudy()}>{t('fem.cancel')}</button>
          </div>
        ) : (
          <div className="fem-actions">
            <button className="btn primary" data-testid="fem-run" disabled={!study?.fixtures.length || !study?.loads.length} onClick={() => void runStudy()}>{t('fem.compute')}</button>
            <button className="btn" data-testid="fem-modes" disabled={!study?.fixtures.length} title={t('fem.modesTip')} onClick={() => void runStudy('modes')}>{t('fem.modes')}</button>
          </div>
        )}
        {fem.status === 'error' && <p className="field-error" data-testid="fem-error">{t('fem.failed')}</p>}

        {fresh && sum && (
          <div className="fem-results" data-testid="fem-results">
            <div className={`fem-verdict ${verdict}`} data-testid="fem-verdict">{t(`fem.verdict.${verdict}` as MessageKey, { s: num(sum.safety, sum.safety < 10 ? 2 : 0) })}</div>
            <dl>
              <dt>{t('fem.maxStress')}</dt>
              <dd data-testid="fem-max-stress">{num(sum.maxVm / 1e6, 1)} MPa</dd>
              <dt>{t('fem.yield')}</dt>
              <dd>{num(sum.yield / 1e6, 0)} MPa</dd>
              <dt>{t('fem.maxDisp')}</dt>
              <dd data-testid="fem-max-disp">{num(sum.maxDisp * 1000, sum.maxDisp * 1000 < 1 ? 3 : 2)} mm</dd>
              <dt>{t('fem.safety')}</dt>
              <dd data-testid="fem-safety">{num(sum.safety, 2)}</dd>
            </dl>
            <div className="fem-legend" aria-hidden="true">
              <span className="fem-scale" style={{ background: `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((x) => `rgb(${femColor(x).map((c) => Math.round(c * 255)).join(',')})`).join(',')})` }} />
              <span>0</span>
              <span>{num(sum.maxVm / 1e6, 1)} MPa</span>
            </div>
            <label className="check">
              <input type="checkbox" data-testid="fem-deform" checked={fem.deform} onChange={(e) => setState({ fem: { ...fem, deform: e.target.checked } })} />
              {t('fem.deform')}
            </label>
            <p className="field-note">{t('fem.note', { cells: sum.cells, mm: num(sum.h * 1000, 2) })}</p>
          </div>
        )}

        {modes && (
          <div className="fem-results" data-testid="fem-mode-results">
            <div className="fem-verdict ok">{t('fem.modesTitle')}</div>
            <ul className="fem-modes" role="radiogroup" aria-label={t('fem.modesTitle')}>
              {modes.freqs.map((f, i) => (
                <li key={i}>
                  <label className="check">
                    <input type="radio" name="fem-mode" data-testid={`fem-mode-${i}`} checked={(fem.mode ?? 0) === i} onChange={() => selectMode(i)} />
                    {t('fem.modeItem', { n: i + 1 })}
                    <strong data-testid={`fem-freq-${i}`}>{hz(f)} Hz</strong>
                  </label>
                </li>
              ))}
            </ul>
            <label className="check">
              <input type="checkbox" data-testid="fem-deform" checked={fem.deform} onChange={(e) => setState({ fem: { ...fem, deform: e.target.checked } })} />
              {t('fem.swing')}
            </label>
            <p className="field-note" data-testid="fem-mass">{t('fem.modesNote', { kg: num(modes.mass, modes.mass < 1 ? 3 : 2), cells: modes.cells })}</p>
          </div>
        )}
      </div>
    </aside>
  );
}
