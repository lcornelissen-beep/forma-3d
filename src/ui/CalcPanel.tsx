import { useState, type ReactElement } from 'react';
import { BEARINGS, BOLT_CLASSES, SHAFT_MATERIALS, bearingLife, boltJoint, shaftCheck, toleranceStack, type BoltClass, type ShaftMaterial, type StackLink } from '../core/calc';
import { fitDeviations } from '../core/fits';
import { setState, useStore } from '../core/store';
import { THREAD_SIZES } from '../core/threads';
import type { MessageKey } from '../i18n';
import { useT } from './useT';

type Tab = 'stack' | 'bolt' | 'bearing' | 'shaft';
const TABS: Tab[] = ['stack', 'bolt', 'bearing', 'shaft'];

/** Number field that keeps what is typed (comma or point) and reports a number. */
function Num({ label, value, onChange, step = 'any', id, unit }: { label: string; value: number; onChange: (v: number) => void; step?: string; id: string; unit?: string }) {
  return (
    <label className="field">
      <span>{label}{unit ? ` (${unit})` : ''}</span>
      <input type="number" step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(Number(e.target.value.replace(',', '.')))} data-testid={id} />
    </label>
  );
}

/**
 * Engineering calculators beside the model: tolerance stack (fits taken from the model), bolted joint,
 * bearing life and shaft. Sizes can come from the standard part that is selected.
 */
export function CalcPanel() {
  const t = useT();
  const calc = useStore((s) => s.calc);
  const lang = useStore((s) => s.lang);
  const doc = useStore((s) => s.doc);
  const fmt = (v: number, d = 1) => (Number.isFinite(v) ? v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }) : '∞');

  const [links, setLinks] = useState<StackLink[]>([
    { name: t('calc.stack.housing'), dir: 1, nominal: 50, upper: 0.1, lower: 0 },
    { name: t('calc.stack.part'), dir: -1, nominal: 49.8, upper: 0, lower: -0.1 },
  ]);
  const [bolt, setBolt] = useState({ cls: '8.8' as BoltClass, muG: 0.12, muK: 0.12, FA: 0, FQ: 1000, muT: 0.15, q: 1, alphaA: 1.6 });
  const [brg, setBrg] = useState({ Fr: 1000, Fa: 0, n: 1500, target: 20000 });
  const [shaft, setShaft] = useState({ d: 20, T: 50, M: 30, L: 200, mat: 'C45E' as ShaftMaterial });

  if (!calc.open) return null;
  const close = () => setState({ calc: { ...calc, open: false } });
  const tab = calc.tab;
  const boltSize = calc.bolt && THREAD_SIZES.includes(calc.bolt) ? calc.bolt : 'M8';
  const bearing = calc.bearing && BEARINGS.some((b) => b.code === calc.bearing) ? calc.bearing : '6204';
  const setLink = (i: number, patch: Partial<StackLink>) => setLinks(links.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const fitsFromModel = () => {
    const add: StackLink[] = [];
    for (const n of doc.pmi ?? []) {
      if (n.kind !== 'fit') continue;
      const d = fitDeviations(n.fit, n.cyl.d);
      if (d) add.push({ name: `⌀${fmt(n.cyl.d, 0)} ${n.fit}`, dir: n.cyl.hole ? 1 : -1, nominal: n.cyl.d, upper: d.upper, lower: d.lower });
    }
    if (add.length) setLinks([...links, ...add]);
  };
  const Row = ({ k, v, id, strong }: { k: string; v: string; id?: string; strong?: boolean }) => (
    <div className="fem-row" data-testid={id}>
      <span>{k}</span>
      {strong ? <strong>{v}</strong> : <span>{v}</span>}
    </div>
  );
  const verdict = (ok: boolean, text: string, id: string) => (
    <p className={`check-summary ${ok ? 'good' : 'bad'}`} data-testid={id}>{text}</p>
  );

  let body: ReactElement;
  if (tab === 'stack') {
    const r = toleranceStack(links);
    body = (
      <>
        <p className="small muted">{t('calc.stack.intro')}</p>
        <div className="calc-links" data-testid="calc-links">
          <div className="calc-link head small muted" aria-hidden>
            <span>{t('calc.stack.name')}</span><span>±</span><span>{t('calc.stack.nominal')}</span><span>{t('calc.stack.upper')}</span><span>{t('calc.stack.lower')}</span><span />
          </div>
          {links.map((l, i) => (
            <div key={i} className="calc-link">
              <input value={l.name} onChange={(e) => setLink(i, { name: e.target.value })} aria-label={t('calc.stack.name')} />
              <select value={l.dir} onChange={(e) => setLink(i, { dir: Number(e.target.value) as 1 | -1 })} aria-label={t('calc.stack.dir')} data-testid={`calc-dir-${i}`}>
                <option value={1}>+</option>
                <option value={-1}>−</option>
              </select>
              <input type="number" step="any" value={l.nominal} onChange={(e) => setLink(i, { nominal: Number(e.target.value) })} aria-label={t('calc.stack.nominal')} data-testid={`calc-nom-${i}`} />
              <input type="number" step="any" value={l.upper} onChange={(e) => setLink(i, { upper: Number(e.target.value) })} aria-label={t('calc.stack.upper')} data-testid={`calc-up-${i}`} />
              <input type="number" step="any" value={l.lower} onChange={(e) => setLink(i, { lower: Number(e.target.value) })} aria-label={t('calc.stack.lower')} data-testid={`calc-lo-${i}`} />
              <button className="icon-btn ghost small" onClick={() => setLinks(links.filter((_, j) => j !== i))} aria-label={t('history.delete')} title={t('history.delete')}>×</button>
            </div>
          ))}
        </div>
        <div className="motion-controls">
          <button className="btn" onClick={() => setLinks([...links, { name: t('calc.stack.link', { n: links.length + 1 }), dir: -1, nominal: 0, upper: 0.05, lower: -0.05 }])} data-testid="calc-add-link">{t('calc.stack.add')}</button>
          <button className="btn" onClick={fitsFromModel} disabled={!(doc.pmi ?? []).some((n) => n.kind === 'fit')} title={t('calc.stack.fitsHint')} data-testid="calc-fits">{t('calc.stack.fits')}</button>
        </div>
        <Row k={t('calc.stack.closing')} v={`${fmt(r.nominal, 3)} mm`} />
        <Row k={t('calc.stack.worst')} v={`${fmt(r.min, 3)} … ${fmt(r.max, 3)} mm (T = ${fmt(r.tolWorst, 3)})`} id="calc-stack-worst" strong />
        <Row k={t('calc.stack.rss')} v={`${fmt(r.minRss, 3)} … ${fmt(r.maxRss, 3)} mm (T = ${fmt(r.tolRss, 3)})`} id="calc-stack-rss" />
        {verdict(r.min >= 0, t(r.min >= 0 ? 'calc.stack.clear' : 'calc.stack.interfere', { min: fmt(r.min, 3) }), 'calc-stack-verdict')}
      </>
    );
  } else if (tab === 'bolt') {
    const r = boltJoint({ size: boltSize, ...bolt });
    body = (
      <>
        <p className="small muted">{t('calc.bolt.intro')}</p>
        <div className="web-params">
          <label className="field">
            <span>{t('calc.bolt.size')}</span>
            <select value={boltSize} onChange={(e) => setState({ calc: { ...calc, bolt: e.target.value } })} data-testid="calc-bolt-size">
              {THREAD_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t('calc.bolt.class')}</span>
            <select value={bolt.cls} onChange={(e) => setBolt({ ...bolt, cls: e.target.value as BoltClass })} data-testid="calc-bolt-class">
              {BOLT_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <Num label={t('calc.bolt.muG')} value={bolt.muG} onChange={(v) => setBolt({ ...bolt, muG: v })} step="0.01" id="calc-bolt-mug" />
          <Num label={t('calc.bolt.muK')} value={bolt.muK} onChange={(v) => setBolt({ ...bolt, muK: v })} step="0.01" id="calc-bolt-muk" />
          <Num label={t('calc.bolt.FQ')} unit="N" value={bolt.FQ} onChange={(v) => setBolt({ ...bolt, FQ: v })} step="100" id="calc-bolt-fq" />
          <Num label={t('calc.bolt.FA')} unit="N" value={bolt.FA} onChange={(v) => setBolt({ ...bolt, FA: v })} step="100" id="calc-bolt-fa" />
          <Num label={t('calc.bolt.muT')} value={bolt.muT} onChange={(v) => setBolt({ ...bolt, muT: v })} step="0.01" id="calc-bolt-mut" />
          <Num label={t('calc.bolt.q')} value={bolt.q} onChange={(v) => setBolt({ ...bolt, q: Math.max(1, Math.round(v)) })} step="1" id="calc-bolt-q" />
          <label className="field">
            <span>{t('calc.bolt.alphaA')}</span>
            <select value={bolt.alphaA} onChange={(e) => setBolt({ ...bolt, alphaA: Number(e.target.value) })} data-testid="calc-bolt-alpha">
              <option value={1.2}>{t('calc.bolt.alpha.angle')}</option>
              <option value={1.6}>{t('calc.bolt.alpha.torque')}</option>
              <option value={2.5}>{t('calc.bolt.alpha.impact')}</option>
            </select>
          </label>
        </div>
        {r && (
          <>
            <Row k={t('calc.bolt.As')} v={`${fmt(r.As, 1)} mm² · Rp0,2 ${r.Rp} MPa`} />
            <Row k={t('calc.bolt.FM')} v={`${fmt(r.FMzul / 1000, 1)} kN`} id="calc-bolt-fm" strong />
            <Row k={t('calc.bolt.MA')} v={`${fmt(r.MA, 1)} Nm`} id="calc-bolt-ma" strong />
            <Row k={t('calc.bolt.FMmin')} v={`${fmt(r.FMmin / 1000, 1)} kN`} />
            <Row k={t('calc.bolt.FK')} v={`${fmt(r.FKerf / 1000, 1)} kN`} />
            {verdict(r.safety >= 1 && r.boltOk, t(!r.boltOk ? 'calc.bolt.overload' : r.safety >= 1 ? 'calc.bolt.ok' : 'calc.bolt.slip', { s: fmt(r.safety, 2) }), 'calc-bolt-verdict')}
          </>
        )}
      </>
    );
  } else if (tab === 'bearing') {
    const r = bearingLife(bearing, brg.Fr, brg.Fa, brg.n);
    body = (
      <>
        <p className="small muted">{t('calc.bearing.intro')}</p>
        <div className="web-params">
          <label className="field">
            <span>{t('calc.bearing.type')}</span>
            <select value={bearing} onChange={(e) => setState({ calc: { ...calc, bearing: e.target.value } })} data-testid="calc-bearing">
              {BEARINGS.map((b) => <option key={b.code} value={b.code}>{b.code} ({b.d}×{b.D}×{b.B})</option>)}
            </select>
          </label>
          <Num label={t('calc.bearing.n')} unit="min⁻¹" value={brg.n} onChange={(v) => setBrg({ ...brg, n: v })} step="100" id="calc-bearing-n" />
          <Num label={t('calc.bearing.Fr')} unit="N" value={brg.Fr} onChange={(v) => setBrg({ ...brg, Fr: v })} step="100" id="calc-bearing-fr" />
          <Num label={t('calc.bearing.Fa')} unit="N" value={brg.Fa} onChange={(v) => setBrg({ ...brg, Fa: v })} step="100" id="calc-bearing-fa" />
          <Num label={t('calc.bearing.target')} unit="h" value={brg.target} onChange={(v) => setBrg({ ...brg, target: v })} step="1000" id="calc-bearing-target" />
        </div>
        {r && (
          <>
            <Row k="C / C0" v={`${fmt(r.C / 1000, 2)} / ${fmt(r.C0 / 1000, 2)} kN`} />
            <Row k={t('calc.bearing.P')} v={`${fmt(r.P, 0)} N (X ${fmt(r.X, 2)}, Y ${fmt(r.Y, 2)}, e ${fmt(r.e, 2)})`} />
            <Row k={t('calc.bearing.L10')} v={`${fmt(r.L10, 0)} · 10⁶`} />
            <Row k={t('calc.bearing.L10h')} v={`${fmt(r.L10h, 0)} h`} id="calc-bearing-l10h" strong />
            <Row k={t('calc.bearing.s0')} v={fmt(r.s0, 1)} />
            {verdict(r.L10h >= brg.target, t(r.L10h >= brg.target ? 'calc.bearing.ok' : 'calc.bearing.short', { h: fmt(brg.target, 0) }), 'calc-bearing-verdict')}
          </>
        )}
      </>
    );
  } else {
    const r = shaftCheck(shaft.d, shaft.T, shaft.M, shaft.mat, shaft.L);
    body = (
      <>
        <p className="small muted">{t('calc.shaft.intro')}</p>
        <div className="web-params">
          <Num label={t('calc.shaft.d')} unit="mm" value={shaft.d} onChange={(v) => setShaft({ ...shaft, d: v })} step="1" id="calc-shaft-d" />
          <label className="field">
            <span>{t('calc.shaft.mat')}</span>
            <select value={shaft.mat} onChange={(e) => setShaft({ ...shaft, mat: e.target.value as ShaftMaterial })} data-testid="calc-shaft-mat">
              {(Object.keys(SHAFT_MATERIALS) as ShaftMaterial[]).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <Num label={t('calc.shaft.T')} unit="Nm" value={shaft.T} onChange={(v) => setShaft({ ...shaft, T: v })} step="1" id="calc-shaft-t" />
          <Num label={t('calc.shaft.M')} unit="Nm" value={shaft.M} onChange={(v) => setShaft({ ...shaft, M: v })} step="1" id="calc-shaft-m" />
          <Num label={t('calc.shaft.L')} unit="mm" value={shaft.L} onChange={(v) => setShaft({ ...shaft, L: v })} step="10" id="calc-shaft-l" />
        </div>
        {r && (
          <>
            <Row k={t('calc.shaft.stress')} v={`τ ${fmt(r.tau, 1)} · σb ${fmt(r.sigma, 1)} · σv ${fmt(r.sigmaV, 1)} MPa`} />
            <Row k={t('calc.shaft.sF')} v={fmt(r.safetyYield, 2)} />
            <Row k={t('calc.shaft.sD')} v={fmt(r.safetyFatigue, 2)} id="calc-shaft-sd" strong />
            <Row k={t('calc.shaft.twist')} v={`${fmt(r.twist, 2)}°`} />
            <Row k={t('calc.shaft.dMin')} v={`${fmt(r.dMin, 1)} mm`} id="calc-shaft-dmin" strong />
            {verdict(r.safetyFatigue >= 2, t(r.safetyFatigue >= 2 ? 'calc.shaft.ok' : 'calc.shaft.weak', { d: fmt(Math.ceil(r.dMin), 0) }), 'calc-shaft-verdict')}
          </>
        )}
      </>
    );
  }

  return (
    <aside className="assistant floating fem-panel calc-panel" role="complementary" aria-label={t('calc.title')} data-testid="calc-panel">
      <header className="assistant-head">
        <h2>{t('calc.title')}</h2>
        <span className="grow" />
        <button className="icon-btn" onClick={close} aria-label={t('calc.close')} title={t('calc.close')}>×</button>
      </header>
      <div className="fem-body">
        <div className="segmented calc-tabs" role="tablist">
          {TABS.map((x) => (
            <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? 'on' : ''} onClick={() => setState({ calc: { ...calc, tab: x } })} data-testid={`calc-tab-${x}`}>
              {t(`calc.tab.${x}` as MessageKey)}
            </button>
          ))}
        </div>
        {body}
        <p className="small muted">{t('calc.note')}</p>
      </div>
    </aside>
  );
}
