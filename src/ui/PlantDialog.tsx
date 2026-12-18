import { useState } from 'react';
import { addKit } from '../core/machineKit';
import { buildPlant, PLANT_DEFAULTS, PLANT_FLOWS, type PlantSpec } from '../core/piping';
import { commit, getState, setState, toast, useStore } from '../core/store';
import { runCommand } from '../app/commands';
import { useT } from './useT';
import type { MessageKey } from '../i18n';

/** Process plant with piping: choices only, then the design (sizes, pump, walls) and the P&ID. */
export function PlantDialog() {
  const t = useT();
  const open = useStore((s) => s.plantOpen);
  const lang = useStore((s) => (s.lang === 'en' ? 'en' : 'de'));
  const [spec, setSpec] = useState<PlantSpec>(PLANT_DEFAULTS);
  const [notes, setNotes] = useState<string[] | null>(null);
  if (!open) return null;
  const close = () => {
    setNotes(null);
    setState({ plantOpen: false });
  };
  const build = () => {
    const { result, design, doc } = buildPlant(getState().doc, spec, lang);
    commit(addKit(doc, result), { selection: [] });
    setState({ labels: false });
    runCommand('view.iso');
    runCommand('zoomFit');
    toast(t('plant.built', { n: result.parts.length }));
    setNotes(design.notes);
  };
  const pick = <K extends keyof PlantSpec>(key: K, label: string, list: PlantSpec[K][], text: (v: PlantSpec[K]) => string) => (
    <div className="field">
      <span>{label}</span>
      <div className="chips" role="radiogroup" aria-label={label} data-testid={`plant-${key}`}>
        {list.map((v) => (
          <button key={String(v)} className={`chip${v === spec[key] ? ' on' : ''}`} role="radio" aria-checked={v === spec[key]} onClick={() => setSpec({ ...spec, [key]: v })}>
            {text(v)}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="overlay overlay-top" onMouseDown={close}>
      <div className="dialog machine-dialog" role="dialog" aria-label={t('plant.title')} onMouseDown={(e) => e.stopPropagation()} data-testid="plant-dialog">
        <h2>{t('plant.title')}</h2>
        {notes ? (
          <>
            <h3 className="small">{t('machine.notes')}</h3>
            <div className="machine-notes" data-testid="plant-notes">
              {notes.map((n, i) => (
                <p key={i}>{n}</p>
              ))}
            </div>
            <div className="dialog-actions">
              <button className="btn" onClick={close} data-testid="plant-close">{t('ai.close')}</button>
              <button
                className="btn primary"
                onClick={() => {
                  close();
                  runCommand('pid');
                }}
                data-testid="plant-pid"
              >
                {t('cmd.pid')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="field-note">{t('plant.intro')}</p>
            {pick('kind', t('plant.kind'), ['circuit', 'transfer'], (v) => t(`plant.kind.${v}` as MessageKey))}
            {pick('medium', t('plant.medium'), ['water', 'glycol'], (v) => t(`plant.medium.${v}` as MessageKey))}
            {pick('flow', t('plant.flow'), PLANT_FLOWS, (v) => `${v} m³/h`)}
            {pick('pn', t('plant.pn'), [10, 16], (v) => `PN ${v}`)}
            {pick('material', t('plant.material'), ['stainless', 'carbon'], (v) => t(`plant.material.${v}` as MessageKey))}
            <div className="dialog-actions">
              <button className="btn" onClick={close}>{t('machine.cancel')}</button>
              <button className="btn primary" onClick={build} data-testid="plant-build">{t('plant.build')}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
