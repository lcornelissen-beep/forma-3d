import { useState } from 'react';
import { addKit, buildMachine, SLITTER_DEFAULTS, type MachineTemplate } from '../core/machineKit';
import { commit, getState, openMotion, setState, toast, useStore } from '../core/store';
import { runCommand } from '../app/commands';
import { useT } from './useT';

/** Choices only (nothing to type): sizes as lists of the usual values. */
const WIDTHS = [500, 1000, 1300, 1600];
const JUMBOS = [600, 800, 1000];
const TAPES = [19, 25, 38, 50, 75];
const ROLLS = [90, 110, 150];
const SPEEDS = [100, 200, 300];
const MASSES = [2, 5, 10, 20];
const CYCLES = [3, 4, 6, 8];

/** Machine from a template: pick, build, read the sizing, play the motion. */
export function MachineDialog() {
  const t = useT();
  const open = useStore((s) => s.machineOpen);
  const lang = useStore((s) => s.lang);
  const [tpl, setTpl] = useState<MachineTemplate>('tape_line');
  const [width, setWidth] = useState(1000);
  const [jumbo, setJumbo] = useState(800);
  const [tape, setTape] = useState(50);
  const [roll, setRoll] = useState(110);
  const [speed, setSpeed] = useState(200);
  const [mass, setMass] = useState(5);
  const [cycle, setCycle] = useState(4);
  const [notes, setNotes] = useState<string[] | null>(null);
  if (!open) return null;
  const close = () => {
    setNotes(null);
    setState({ machineOpen: false });
  };
  const build = () => {
    const res = tpl === 'pick_place' ? buildMachine(tpl, { mass, cycle }, lang) : buildMachine(tpl, { ...SLITTER_DEFAULTS, webWidth: width / 1000, jumboDia: jumbo / 1000, slitWidth: tape / 1000, rollDia: roll / 1000, speed }, lang);
    commit(addKit(getState().doc, res), { selection: [] });
    // dozens of parts: name tags would cover the machine (switch on with "Bauteilnamen")
    setState({ labels: false });
    runCommand('view.iso');
    runCommand('zoomFit');
    toast(t('machine.built', { n: res.parts.length }));
    setNotes(res.notes);
  };
  const pick = (label: string, value: number, set: (v: number) => void, list: number[], unit: string, id: string) => (
    <div className="field">
      <span>{label}</span>
      <div className="chips" role="radiogroup" aria-label={label} data-testid={`machine-${id}`}>
        {list.map((v) => (
          <button key={v} className={`chip${v === value ? ' on' : ''}`} role="radio" aria-checked={v === value} onClick={() => set(v)}>
            {v} {unit}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="overlay overlay-top" onMouseDown={close}>
      <div className="dialog machine-dialog" role="dialog" aria-label={t('machine.title')} onMouseDown={(e) => e.stopPropagation()} data-testid="machine-dialog">
        <h2>{t('machine.title')}</h2>
        {notes ? (
          <>
            <h3 className="small">{t('machine.notes')}</h3>
            <div className="machine-notes" data-testid="machine-notes">
              {notes.map((n, i) => (
                <p key={i}>{n}</p>
              ))}
            </div>
            <div className="dialog-actions">
              <button className="btn" onClick={close} data-testid="machine-close">{t('ai.close')}</button>
              <button
                className="btn primary"
                onClick={() => {
                  close();
                  openMotion();
                }}
                data-testid="machine-play"
              >
                {t('cmd.motion')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="field-note">{t('machine.intro')}</p>
            <div className="field">
              <span>{t('machine.template')}</span>
              <div className="choice-options">
                {(['tape_line', 'slitter_rewinder', 'pick_place'] as const).map((k) => (
                  <button key={k} className={`btn${tpl === k ? ' primary' : ''}`} onClick={() => setTpl(k)} aria-pressed={tpl === k} data-testid={`machine-tpl-${k}`}>
                    {t(k === 'tape_line' ? 'machine.line' : k === 'pick_place' ? 'machine.pickPlace' : 'machine.slitter')}
                  </button>
                ))}
              </div>
            </div>
            {tpl === 'pick_place' ? (
              <>
                {pick(t('machine.mass'), mass, setMass, MASSES, 'kg', 'mass')}
                {pick(t('machine.cycle'), cycle, setCycle, CYCLES, 's', 'cycle')}
              </>
            ) : (
              <>
                {pick(t('machine.width'), width, setWidth, WIDTHS, 'mm', 'width')}
                {pick(t('machine.jumbo'), jumbo, setJumbo, JUMBOS, 'mm', 'jumbo')}
                {pick(t('machine.tape'), tape, setTape, TAPES, 'mm', 'tape')}
                {pick(t('machine.roll'), roll, setRoll, ROLLS, 'mm', 'roll')}
                {pick(t('machine.speed'), speed, setSpeed, SPEEDS, 'm/min', 'speed')}
              </>
            )}
            <div className="dialog-actions">
              <button className="btn" onClick={close}>{t('machine.cancel')}</button>
              <button className="btn primary" onClick={build} data-testid="machine-build">{t('machine.build')}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
