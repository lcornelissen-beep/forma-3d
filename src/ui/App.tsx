import { MeasurePanel } from './MeasurePanel';
import { lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { rebuild } from '../core/rebuild';
import { downloadDrawing, downloadDrawingDxf, exportBomCsv, openSharedFromUrl, printDrawing, refreshDrawing, registerViewport, runCommand } from '../app/commands';
import { stepHistory, activeElevation, escapeDraft, setPhoto, toast, toggleSegmentMode, getState, redo, restoreAutosave, setState, setTool, setPickFilter, undo, useStore, commit, isPhone, updateSheetInfo, materialName } from '../core/store';
import { Viewport, type ViewName } from '../viewport/Viewport';
import { hasCustomEnvironment, loadEnvironmentFile, PHOTO_ENVS, photoProgress } from '../viewport/photo';
import { Icon } from './icons';
import { AnalysisBar } from './AnalysisBar';
import { ActionBar, CommandPalette, ContextMenu, HelpDialog, HintBar, HistoryPanel, PlaneBar, SelectBar, MeasureBox, QuickPanel, PropertiesPanel, ToastView, Toolbar, Tutorial } from './Panels';
import { useT } from './useT';
import { PhoneSheet, FaceArrow, OnDemand, SideTab } from './Shell';
import { warmKernel } from '../app/warm';
import { Tooltips } from './Tooltips';
import { commandForCombo, comboFromEvent, keyOf, loadKeys, useKeys } from '../app/keys';
import { describeChange } from '../core/undoNames';
import type { MessageKey } from '../i18n';
import { GDT_SYMS, type GdtSym, type SheetInfo, type SheetNote } from '../core/model';
import { dimText, tolText, type SheetResult } from '../io/drawing';

// rarely used windows are downloaded when they open for the first time
const SimulationPanel = lazy(() => import('./SimulationPanel').then((m) => ({ default: m.SimulationPanel })));
const PrintPanel = lazy(() => import('./PrintPanel').then((m) => ({ default: m.PrintPanel })));
const CamPanel = lazy(() => import('./CamPanel').then((m) => ({ default: m.CamPanel })));
const MacroPanel = lazy(() => import('./MacroPanel').then((m) => ({ default: m.MacroPanel })));
const MotionPanel = lazy(() => import('./MotionPanel').then((m) => ({ default: m.MotionPanel })));
const WebPanel = lazy(() => import('./WebPanel').then((m) => ({ default: m.WebPanel })));
const FlowPanel = lazy(() => import('./FlowPanel').then((m) => ({ default: m.FlowPanel })));
const CheckPanel = lazy(() => import('./CheckPanel').then((m) => ({ default: m.CheckPanel })));
const CalcPanel = lazy(() => import('./CalcPanel').then((m) => ({ default: m.CalcPanel })));
const MachineDialog = lazy(() => import('./MachineDialog').then((m) => ({ default: m.MachineDialog })));
const SchematicDialog = lazy(() => import('./SchematicDialog').then((m) => ({ default: m.SchematicDialog })));
const PlantDialog = lazy(() => import('./PlantDialog').then((m) => ({ default: m.PlantDialog })));
const RoofFrameDialog = lazy(() => import('./RoofFrameDialog').then((m) => ({ default: m.RoofFrameDialog })));
const ToolboxDialog = lazy(() => import('./ToolboxDialog').then((m) => ({ default: m.ToolboxDialog })));
const PdfImportDialog = lazy(() => import('./PdfImportDialog').then((m) => ({ default: m.PdfImportDialog })));
const AssistantPanel = lazy(() => import('./AssistantPanel').then((m) => ({ default: m.AssistantPanel })));

function ViewportHost() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const v = new Viewport(ref.current);
    registerViewport(v);
    return () => {
      registerViewport(null);
      v.dispose();
    };
  }, []);
  return <div className="viewport" ref={ref} />;
}

function TopBar() {
  const t = useT();
  useKeys();
  const name = useStore((s) => s.doc.name);
  const unit = useStore((s) => s.displayUnit);
  const kernelPending = useStore((s) => s.kernelPending);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const photo = useStore((s) => s.photo);
  const simple = useStore((s) => s.level === 'simple');
  const arch = useStore((s) => s.workspace === 'arch');
  const views: { id: ViewName; label: string; cmd: string }[] = [
    { id: 'top', label: t('cmd.viewTop').split(': ')[1] ?? 'Top', cmd: 'view.top' },
    { id: 'front', label: t('cmd.viewFront').split(': ')[1] ?? 'Front', cmd: 'view.front' },
    { id: 'right', label: t('cmd.viewRight').split(': ')[1] ?? 'Right', cmd: 'view.right' },
    { id: 'iso', label: 'Iso', cmd: 'view.iso' },
  ];
  return (
    <header className="topbar floating" data-testid="topbar">
      {/* file and history */}
      <div className="tb-group">
        <div className="brand">
          <Icon.cube />
          <span>FORMA</span>
        </div>
        <input
          className="docname"
          aria-label={t('top.docName')}
          defaultValue={name}
          key={name}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== name) commit({ ...getState().doc, name: v });
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <div className="sep" />
        <button className="icon-btn" onClick={() => runCommand('new')} title={t('cmd.new')} data-tip-key={keyOf('new')} aria-label={t('cmd.new')} data-testid="new-part"><Icon.newFile /></button>
        <button className="icon-btn" onClick={() => runCommand('open')} title={t('cmd.open')} data-tip-key={keyOf('open')} aria-label={t('cmd.open')} data-testid="open-file"><Icon.open /></button>
        <button className="icon-btn" onClick={() => runCommand('save')} title={t('cmd.save')} data-testid="save-file" data-tip-key={keyOf('save')} aria-label={t('cmd.save')}><Icon.save /></button>
        {!simple && <button className="icon-btn" onClick={() => runCommand('shareLink')} title={t('cmd.shareLink')} aria-label={t('cmd.shareLink')} data-testid="share-link"><Icon.share /></button>}
        {!simple && <button className="icon-btn" onClick={() => runCommand('drawing')} title={t('cmd.drawing')} aria-label={t('cmd.drawing')} data-testid="make-drawing"><Icon.drawing /></button>}
        <div className="sep" />
        <button className="icon-btn" onClick={undo} disabled={!canUndo} title={t('cmd.undo')} data-tip-key={keyOf('undo')} aria-label={t('cmd.undo')} data-testid="undo"><Icon.undo /></button>
        <button className="icon-btn" onClick={redo} disabled={!canRedo} title={t('cmd.redo')} data-tip-key={keyOf('redo')} aria-label={t('cmd.redo')}><Icon.redo /></button>
        {!simple && <UndoList />}
      </div>
      {/* find anything */}
      <div className="tb-group tb-center">
        <button className="search-btn" onClick={() => setState({ paletteOpen: true })} data-testid="open-palette" aria-label={`${t('top.commands')} (Ctrl+K)`}>
          <Icon.search />
          <span>{t('top.commands')}</span>
          <kbd>Ctrl K</kbd>
        </button>
        {kernelPending && <span className="kernel-pending" data-testid="kernel-pending" role="status">{t('kernel.pending')}</span>}
      </div>
      {/* view and display */}
      <div className="tb-group">
        <div className="segmented" role="group" aria-label={t('top.views')} data-testid="viewbuttons">
          {views.map((v) => (
            <button key={v.id} onClick={() => runCommand(v.cmd)} title={t(`cmd.view${v.id[0].toUpperCase()}${v.id.slice(1)}` as MessageKey)}>{v.label}</button>
          ))}
        </div>
        <button className="icon-btn" onClick={() => runCommand('zoomFit')} title={t('cmd.zoomFit')} data-tip-key={keyOf('zoomFit')} aria-label={t('cmd.zoomFit')} data-testid="zoom-fit"><Icon.fit /></button>
        {!simple && <SectionControl />}
        {(!simple || arch) && <SunControl />}
        {!simple && <ZebraToggle />}
        <PhotoToggle />
        <div className="sep" />
        {!simple && <button className="chip unit-chip" onClick={() => runCommand('units')} title={t('cmd.units')}>{unit}</button>}
        <button className="icon-btn theme-btn" onClick={() => runCommand('theme')} title={t('cmd.theme')} aria-label={t('cmd.theme')}><Icon.contrast /></button>
        {!photo && !simple && <button className="icon-btn" onClick={() => runCommand('togglePanels')} title={t('cmd.togglePanels')} data-tip-key={keyOf('togglePanels')} aria-label={t('cmd.togglePanels')} data-testid="toggle-panels"><Icon.panels /></button>}
        <button className="icon-btn" onClick={() => runCommand('assistant')} title={t('cmd.assistant')} data-tip-key={keyOf('assistant')} aria-label={t('cmd.assistant')} data-testid="open-assistant"><Icon.sparkle /></button>
        <button className="icon-btn" onClick={() => runCommand('help')} title={t('cmd.help')} data-tip-key={keyOf('help')} aria-label={t('cmd.help')} data-testid="open-help"><Icon.help /></button>
      </div>
    </header>
  );
}

/** Every undo step with its name; a click jumps there (Ctrl+Alt+Z). */
function UndoList() {
  const t = useT();
  useKeys();
  const open = useStore((s) => s.undoListOpen);
  const past = useStore((s) => s.past);
  const future = useStore((s) => s.future);
  const doc = useStore((s) => s.doc);
  const all = [...past, doc, ...future];
  const here = past.length;
  const label = (i: number) => {
    if (i === 0) return { kind: 'other' as const, text: t('undo.start') };
    const c = describeChange(all[i - 1], all[i]);
    return { kind: c.kind, text: c.kind === 'other' ? t('undo.change') : `${t(`undo.${c.kind}`)} ${c.name}` };
  };
  const rows = all.map((_, i) => ({ i, ...label(i) })).reverse().slice(0, 40);
  return (
    <div className="sun-control">
      <button className={`icon-btn ${open ? 'on' : ''}`} onClick={() => setState({ undoListOpen: !open })} disabled={all.length < 2} title={t('cmd.undoList')} data-tip-key={keyOf('undoList')} aria-label={t('cmd.undoList')} aria-expanded={open} data-testid="undo-list-toggle">
        <Icon.clock />
      </button>
      {open && (
        <div className="sun-pop floating undo-list" role="listbox" aria-label={t('cmd.undoList')} data-testid="undo-list">
          {rows.map((r) => (
            <button key={r.i} role="option" aria-selected={r.i === here} className={`undo-row ${r.i === here ? 'here' : ''} ${r.i > here ? 'future' : ''}`} onClick={() => { stepHistory(r.i - here); setState({ undoListOpen: false }); }} data-testid={`undo-row-${r.i}`}>
              <span className={`undo-kind ${r.kind}`} aria-hidden="true" />
              <span>{r.text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ZebraToggle() {
  const t = useT();
  const zebra = useStore((s) => s.zebra);
  return (
    <button className={`icon-btn ${zebra ? 'on' : ''}`} onClick={() => runCommand('zebra')} title={t('zebra.title')} aria-label={t('zebra.title')} aria-pressed={zebra} data-testid="zebra-toggle">
      <Icon.zebra />
    </button>
  );
}

/** Preview of the technical drawing sheet with download and print. */
function DrawingDialog() {
  const t = useT();
  const sheet = useStore((s) => s.drawingSheet);
  const [dimMode, setDimMode] = useState(false);
  const place = useStore((s) => s.sheetPlace);
  if (!sheet) return null;
  const close = () => {
    setDimMode(false);
    setState({ drawingSheet: null, sheetPlace: null });
  };
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheet.svg)}`;
  return (
    <div className="overlay overlay-top" onMouseDown={close}>
      <div className="dialog drawing-dialog" role="dialog" aria-label={t('drawing.title')} onMouseDown={(e) => e.stopPropagation()} data-testid="drawing-dialog">
        <h2>{t(sheet.kind === 'arch' ? 'drawing.archTitle' : 'drawing.title')} <span className="muted small" data-testid="drawing-scale">{t('drawing.scale', { s: sheet.scale })}</span></h2>
        {sheet.kind === 'arch' ? (
          <img className="drawing-sheet" src={url} alt={t('drawing.title')} />
        ) : (
          <div className="drawing-body">
            {sheet.pages && (
              <div className="sheet-pages" role="tablist" aria-label={t('drawing.pages')}>
                {sheet.pages.map((name, i) => (
                  <button key={i} role="tab" aria-selected={i === (sheet.page ?? 0)} className={`chip ${i === (sheet.page ?? 0) ? 'on' : ''}`} onClick={() => refreshDrawing(i)} data-testid={`sheet-page-${i}`}>
                    {t('drawing.page', { n: i + 1, name })}
                  </button>
                ))}
              </div>
            )}
            <SheetCanvas url={url} snaps={dimMode || place ? sheet.snaps ?? [] : []} dimMode={dimMode} />
            <SheetInfoForm />
          </div>
        )}
        <p className="muted small">{t(sheet.kind === 'arch' ? 'drawing.archNote' : 'drawing.note')}</p>
        <div className="dialog-actions">
          {sheet.kind !== 'arch' && (
            <button className="btn" onClick={() => runCommand(sheet.section ? 'drawing' : 'drawingSection')} aria-pressed={!!sheet.section} data-testid="drawing-section">
              {t(sheet.section ? 'drawing.asView' : 'drawing.asSection')}
            </button>
          )}
          {sheet.kind !== 'arch' && (
            <button className={`btn ${dimMode ? 'primary' : ''}`} onClick={() => { setDimMode(!dimMode); setState({ sheetPlace: null }); }} aria-pressed={dimMode} data-testid="drawing-dim" title={t('drawing.dim.title')}>
              {t('drawing.dim')}
            </button>
          )}
          <button className="btn" onClick={printDrawing} data-testid="drawing-print">{t('drawing.print')}</button>
          <button className="btn" onClick={downloadDrawing} data-testid="drawing-download">{t('drawing.download')}</button>
          <button className="btn" onClick={downloadDrawingDxf} data-testid="drawing-dxf">{t('drawing.dxf')}</button>
          <button className="btn primary" onClick={close} data-testid="drawing-close">{t('help.close')}</button>
        </div>
      </div>
    </div>
  );
}

type Snap = NonNullable<SheetResult['snaps']>[number];

/**
 * The drawing sheet; in dimension mode two clicks on points of one view (they snap to corners, line ends
 * and circle centres) add a horizontal or vertical dimension.
 */
function SheetCanvas({ url, snaps, dimMode }: { url: string; snaps: Snap[]; dimMode: boolean }) {
  const t = useT();
  const [first, setFirst] = useState<Snap | null>(null);
  const [hover, setHover] = useState<Snap | null>(null);
  useEffect(() => {
    if (!dimMode) setFirst(null);
  }, [dimMode]);
  const paper = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 420, y: ((e.clientY - r.top) / r.height) * 297 };
  };
  const nearest = (p: { x: number; y: number }) => {
    let best: Snap | null = null;
    let bd = 6;
    for (const s of snaps) {
      if (first && s.view !== first.view) continue;
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  };
  const place = useStore((st) => st.sheetPlace);
  const active = dimMode || !!place;
  const click = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!active) return;
    const s = nearest(paper(e));
    if (!s) return;
    if (place) {
      const notes = getState().doc.sheet?.notes ?? [];
      const pg = getState().drawingSheet?.page ? { sheet: getState().drawingSheet!.page } : {};
      const note: SheetNote = place.kind === 'gdt' ? { kind: 'gdt', view: s.view, p: [s.vx, s.vy], sym: place.sym, value: place.value, ...(place.datum ? { datum: place.datum } : {}), ...pg } : { kind: 'datum', view: s.view, p: [s.vx, s.vy], letter: place.letter, ...pg };
      setState({ sheetPlace: null });
      updateSheetInfo({ notes: [...notes, note] });
      refreshDrawing();
      return;
    }
    if (!first) return setFirst(s);
    const dx = Math.abs(s.vx - first.vx);
    const dy = Math.abs(s.vy - first.vy);
    if (Math.max(dx, dy) < 1e-6) return;
    const dims = getState().doc.sheet?.dims ?? [];
    const page = getState().drawingSheet?.page;
    updateSheetInfo({ dims: [...dims, { view: first.view, a: [first.vx, first.vy], b: [s.vx, s.vy], dir: dx >= dy ? 'h' : 'v', off: -8, ...(page ? { sheet: page } : {}) }] });
    refreshDrawing();
    setFirst(null);
  };
  const pct = (s: { x: number; y: number }) => ({ left: `${(s.x / 420) * 100}%`, top: `${(s.y / 297) * 100}%` });
  return (
    <div className={`sheet-canvas ${active ? 'dim-mode' : ''}`} onClick={click} onMouseMove={(e) => active && setHover(nearest(paper(e)))} onMouseLeave={() => setHover(null)} data-testid="sheet-canvas">
      <img className="drawing-sheet" src={url} alt={t('drawing.title')} draggable={false} />
      {active && hover && <span className="sheet-snap hover" style={pct(hover)} />}
      {first && <span className="sheet-snap first" style={pct(first)} data-testid="sheet-dim-first" />}
      {active && <p className="sheet-dim-hint">{t(place ? 'drawing.place' : first ? 'drawing.dim.second' : 'drawing.dim.first')}</p>}
    </div>
  );
}

/** Text field that commits on Enter or leaving it (empty clears the value). */
function SheetField({ label, value, onCommit, testId }: { label: string; value: string; onCommit: (v: string) => void; testId: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label className="field">
      <span>{label}</span>
      <input
        data-testid={testId}
        value={v}
        maxLength={120}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v.trim() !== value && onCommit(v.trim())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') setV(value);
          e.stopPropagation();
        }}
      />
    </label>
  );
}

/** Title block fields, general tolerance, surface and the change list of the technical drawing. */
/** Marks (dimensions, tolerances) belong to one sheet of a multi-sheet drawing. */
function useOnPage() {
  const page = useStore((s) => s.drawingSheet?.page ?? 0);
  return (x: { sheet?: number }) => (x.sheet ?? 0) === page;
}

function SheetInfoForm() {
  const onPage = useOnPage();
  const t = useT();
  const info = useStore((s) => s.doc.sheet) ?? {};
  const lang = useStore((s) => s.lang);
  const [change, setChange] = useState('');
  const set = (patch: Partial<SheetInfo>) => {
    updateSheetInfo(patch);
    refreshDrawing();
  };
  const revs = info.revisions ?? [];
  const addRevision = () => {
    const text = change.trim();
    if (!text) return;
    const index = String.fromCharCode(65 + (revs.length % 26));
    const date = new Date().toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB');
    set({ revisions: [...revs, { index, date, text, ...(info.drawnBy ? { by: info.drawnBy } : {}) }] });
    setChange('');
  };
  return (
    <div className="sheet-info" data-testid="sheet-info">
      <div className="section-label">{t('sheet.title')}</div>
      <SheetField label={t('sheet.number')} value={info.number ?? ''} onCommit={(v) => set({ number: v || undefined })} testId="sheet-number" />
      <SheetField label={t('sheet.material')} value={info.material ?? ''} onCommit={(v) => set({ material: v || undefined })} testId="sheet-material" />
      <SheetField label={t('sheet.drawnBy')} value={info.drawnBy ?? ''} onCommit={(v) => set({ drawnBy: v || undefined })} testId="sheet-drawn" />
      <SheetField label={t('sheet.checkedBy')} value={info.checkedBy ?? ''} onCommit={(v) => set({ checkedBy: v || undefined })} testId="sheet-checked" />
      <label className="field">
        <span>{t('sheet.tolerance')}</span>
        <select data-testid="sheet-tolerance" value={info.tolerance ?? ''} onChange={(e) => set({ tolerance: (e.target.value || undefined) as SheetInfo['tolerance'] })}>
          <option value="">{t('props.fit.none')}</option>
          {(['f', 'm', 'c', 'v'] as const).map((k) => (
            <option key={k} value={k}>{t(`sheet.tol.${k}` as MessageKey)}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('sheet.surface')}</span>
        <select data-testid="sheet-ra" value={info.ra ?? ''} onChange={(e) => set({ ra: e.target.value ? Number(e.target.value) : undefined })}>
          <option value="">{t('props.fit.none')}</option>
          {[0.4, 0.8, 1.6, 3.2, 6.3, 12.5, 25].map((r) => (
            <option key={r} value={r}>Ra {lang === 'de' ? String(r).replace('.', ',') : r} µm</option>
          ))}
        </select>
      </label>
      {(info.dims ?? []).some(onPage) && (
        <>
          <div className="section-label">{t('sheet.dims')}</div>
          {(info.dims ?? []).map((d, i) => onPage(d) && (
            <div key={i} className="rev-row dim-row" data-testid={`sheet-dim-${i}`}>
              <strong>{d.dir === 'h' ? '↔' : '↕'}</strong>
              <span>{t(`sheet.view.${d.view}` as MessageKey)} · {dimText(Math.abs(d.dir === 'h' ? d.b[0] - d.a[0] : d.b[1] - d.a[1]), lang)} mm</span>
              <button className="icon-btn ghost small" aria-label={t('sheet.dimFlip')} title={t('sheet.dimFlip')} onClick={() => set({ dims: (info.dims ?? []).map((x, k) => (k === i ? { ...x, off: -x.off } : x)) })} data-testid={`sheet-dim-flip-${i}`}>⇅</button>
              <button className="icon-btn ghost small" aria-label={t('history.delete')} title={t('history.delete')} onClick={() => set({ dims: (info.dims ?? []).filter((_, k) => k !== i) })} data-testid={`sheet-dim-del-${i}`}><Icon.trash /></button>
            </div>
          ))}
        </>
      )}
      <GdtForm />
      <div className="section-label">{t('sheet.revisions')}</div>
      {revs.map((r, i) => (
        <div key={i} className="rev-row" data-testid={`sheet-rev-${i}`}>
          <strong>{r.index}</strong>
          <span>{r.text}</span>
          <button className="icon-btn ghost small" aria-label={t('history.delete')} title={t('history.delete')} onClick={() => set({ revisions: revs.filter((_, k) => k !== i) })}><Icon.trash /></button>
        </div>
      ))}
      <div className="rev-add">
        <input data-testid="sheet-change" aria-label={t('sheet.change')} placeholder={t('sheet.change')} value={change} maxLength={120} onChange={(e) => setChange(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') addRevision(); }} />
        <button className="chip" onClick={addRevision} disabled={!change.trim()} data-testid="sheet-change-add">{t('sheet.changeAdd')}</button>
      </div>
    </div>
  );
}

/** Geometric tolerances (ISO 1101): pick symbol, value and datum, then click a point on the sheet. */
const GDT_CHARS: Record<GdtSym, string> = { flatness: '⏥', straightness: '—', circularity: '○', cylindricity: '⌭', parallelism: '∥', perpendicularity: '⊥', position: '⌖', concentricity: '◎', runout: '↗' };

function GdtForm() {
  const t = useT();
  const onPage = useOnPage();
  const notes = useStore((s) => s.doc.sheet?.notes) ?? [];
  const lang = useStore((s) => s.lang);
  const place = useStore((s) => s.sheetPlace);
  const [sym, setSym] = useState<GdtSym>('flatness');
  const [value, setValue] = useState('0,05');
  const [datum, setDatum] = useState('');
  const letters = notes.filter((n): n is Extract<SheetNote, { kind: 'datum' }> => n.kind === 'datum').map((n) => n.letter);
  const nextLetter = String.fromCharCode(65 + letters.length);
  const v = Number(value.replace(',', '.'));
  const remove = (i: number) => {
    updateSheetInfo({ notes: notes.filter((_, k) => k !== i) });
    refreshDrawing();
  };
  return (
    <>
      <div className="section-label">{t('sheet.gdt')}</div>
      <label className="field">
        <span>{t('sheet.gdt.sym')}</span>
        <select data-testid="gdt-sym" value={sym} onChange={(e) => setSym(e.target.value as GdtSym)}>
          {GDT_SYMS.map((k) => (
            <option key={k} value={k}>{t(`gdt.${k}` as MessageKey)}</option>
          ))}
        </select>
      </label>
      <div className="gdt-row">
        <label className="field">
          <span>{t('sheet.gdt.value')}</span>
          <input data-testid="gdt-value" inputMode="decimal" value={value} aria-invalid={!(v > 0)} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        </label>
        <label className="field">
          <span>{t('sheet.gdt.datum')}</span>
          <select data-testid="gdt-datum" value={datum} onChange={(e) => setDatum(e.target.value)}>
            <option value="">–</option>
            {letters.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="chips">
        <button className={`chip ${place?.kind === 'gdt' ? 'on' : ''}`} disabled={!(v > 0)} data-testid="gdt-place" onClick={() => setState({ sheetPlace: place?.kind === 'gdt' ? null : { kind: 'gdt', sym, value: v, ...(datum ? { datum } : {}) } })}>{t('sheet.gdt.place')}</button>
        <button className={`chip ${place?.kind === 'datum' ? 'on' : ''}`} disabled={letters.length >= 26} data-testid="gdt-datum-place" onClick={() => setState({ sheetPlace: place?.kind === 'datum' ? null : { kind: 'datum', letter: nextLetter } })}>{t('sheet.gdt.datumPlace', { l: nextLetter })}</button>
      </div>
      {notes.map((n, i) => onPage(n) && (
        <div key={i} className="rev-row" data-testid={`gdt-${i}`}>
          <strong>{n.kind === 'datum' ? n.letter : GDT_CHARS[n.sym]}</strong>
          <span>{n.kind === 'datum' ? t('sheet.gdt.datumName', { l: n.letter }) : `${t(`gdt.${n.sym}` as MessageKey)} ${tolText(n.value, lang)}${n.datum ? ` | ${n.datum}` : ''}`}</span>
          <button className="icon-btn ghost small" aria-label={t('history.delete')} title={t('history.delete')} onClick={() => remove(i)} data-testid={`gdt-del-${i}`}><Icon.trash /></button>
        </div>
      ))}
    </>
  );
}

/** Bill of materials: parts with quantity, material, volume and mass; CSV export. */
function BomDialog() {
  const t = useT();
  const rows = useStore((s) => s.bom);
  const lang = useStore((s) => s.lang);
  if (!rows) return null;
  const close = () => setState({ bom: null });
  const num = (v: number | null, d: number, unit: string) => (v === null ? '–' : `${v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })} ${unit}`);
  const total = rows.every((r) => r.mass !== null) ? rows.reduce((s, r) => s + (r.mass ?? 0) * r.qty, 0) : null;
  return (
    <div className="overlay" onMouseDown={close}>
      <div className="dialog bom-dialog" role="dialog" aria-label={t('bom.title')} onMouseDown={(e) => e.stopPropagation()} data-testid="bom-dialog">
        <h2>{t('bom.title')}</h2>
        <table className="bom-table">
          <thead>
            <tr><th>{t('bom.pos')}</th><th>{t('bom.qty')}</th><th>{t('bom.name')}</th><th>{t('bom.material')}</th><th className="num">{t('bom.volume')}</th><th className="num">{t('bom.mass')}</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.pos} data-testid={`bom-row-${r.pos}`}>
                <td>{r.pos}</td>
                <td>{r.qty}</td>
                <td>{r.name}</td>
                <td>{r.materials.map((m) => materialName(m)).join(', ') || '–'}</td>
                <td className="num">{r.volume !== null && r.volume >= 1 ? num(r.volume, 3, 'm³') : num(r.volume === null ? null : r.volume * 1000, 2, 'dm³')}</td>
                <td className="num">{num(r.mass, 2, 'kg')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={5}>{t('bom.total')}</td><td className="num" data-testid="bom-total">{num(total, 2, 'kg')}</td></tr>
          </tfoot>
        </table>
        <p className="muted small">{t('bom.note')}</p>
        <div className="dialog-actions">
          <button className="btn" onClick={exportBomCsv} data-testid="bom-csv">{t('bom.csv')}</button>
          <button className="btn primary" onClick={close} data-testid="bom-close">{t('help.close')}</button>
        </div>
      </div>
    </div>
  );
}

function PhotoToggle() {
  const t = useT();
  const photo = useStore((s) => s.photo);
  return (
    <button className={`icon-btn ${photo ? 'on' : ''}`} onClick={() => setPhoto(!photo)} title={t('photo.title')} aria-label={t('photo.title')} aria-pressed={photo} data-testid="photo-toggle">
      <Icon.photo />
    </button>
  );
}

/** Bottom bar while the photorealistic view renders: progress, save image, back to editing. */
function PhotoBar() {
  const t = useT();
  const p = useSyncExternalStore(photoProgress.subscribe, photoProgress.get);
  const env = useStore((s) => s.photoEnv);
  const denoise = useStore((s) => s.photoDenoise);
  const [hdrName, setHdrName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadHdr = async (file: File) => {
    try {
      await loadEnvironmentFile(file);
      setHdrName(file.name);
      // a fresh value forces the renderer to pick up the new image even if 'custom' was active
      setState({ photoEnv: 'sky' });
      setState({ photoEnv: 'custom' });
    } catch {
      toast(t('photo.hdrError'), 'error');
    }
  };
  return (
    <div className="photo-bar floating" role="status" data-testid="photo-bar">
      <span className="photo-dot" />
      <span>{p.compiling && p.samples === 0 ? t('photo.preparing') : t('photo.samples', { n: p.samples })}</span>
      <span className="sep" />
      <div className="chips" role="group" aria-label={t('photo.env')}>
        {PHOTO_ENVS.map((e) => (
          <button key={e} className={`chip ${env === e ? 'on' : ''}`} onClick={() => setState({ photoEnv: e })} data-testid={`photo-env-${e}`}>{t(`photo.env.${e}`)}</button>
        ))}
        {hasCustomEnvironment() && (
          <button className={`chip ${env === 'custom' ? 'on' : ''}`} onClick={() => setState({ photoEnv: 'custom' })} title={hdrName ?? ''} data-testid="photo-env-custom">{t('photo.env.custom')}</button>
        )}
        <button className="chip" onClick={() => fileRef.current?.click()} title={t('photo.hdrHint')} data-testid="photo-hdr">{t('photo.hdrLoad')}</button>
        <input
          ref={fileRef}
          type="file"
          accept=".hdr,.exr"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void loadHdr(f);
          }}
          data-testid="photo-hdr-file"
        />
      </div>
      <label className="check" title={t('photo.denoiseHint')}>
        <input type="checkbox" checked={denoise} onChange={(e) => setState({ photoDenoise: e.target.checked })} data-testid="photo-denoise" />
        {t('photo.denoise')}
      </label>
      <span className="sep" />
      <button className="chip" onClick={() => runCommand('exportImage')} data-testid="photo-save">{t('photo.save')}</button>
      <button className="chip" onClick={() => setPhoto(false)} data-testid="photo-exit">{t('photo.exit')}</button>
    </div>
  );
}

/** Live section: cut the model horizontally (plan view) or vertically (sections). */
function SectionControl() {
  const t = useT();
  const section = useStore((s) => s.section);
  const doc = useStore((s) => s.doc);
  const [open, setOpen] = useState(false);
  const bounds = useMemo(() => {
    const solids = rebuild(doc).solids;
    if (!solids.length) return { x: [-5, 5], y: [0, 3], z: [-5, 5] } as Record<'x' | 'y' | 'z', [number, number]>;
    const xs = solids.flatMap((s) => s.outline.map((p) => p.x));
    const zs = solids.flatMap((s) => s.outline.map((p) => p.y));
    return {
      x: [Math.min(...xs), Math.max(...xs)],
      y: [Math.min(...solids.map((s) => s.y0)), Math.max(...solids.map((s) => s.y1))],
      z: [Math.min(...zs), Math.max(...zs)],
    } as Record<'x' | 'y' | 'z', [number, number]>;
  }, [doc]);
  const start = (axis: 'x' | 'y' | 'z') => {
    const [a, b] = bounds[axis];
    const pos = axis === 'y' ? Math.min(b, activeElevation() + 1) : (a + b) / 2;
    setState({ section: { axis, pos: Math.round(pos * 100) / 100 } });
  };
  return (
    <div className="sun-control">
      <button className={`icon-btn ${section ? 'on' : ''}`} onClick={() => setOpen(!open)} title={t('section.title')} aria-label={t('section.title')} aria-expanded={open} data-testid="section-toggle">
        <Icon.section />
      </button>
      {open && (
        <div className="sun-pop floating" data-testid="section-panel">
          <label className="check">
            <input type="checkbox" checked={!!section} onChange={(e) => (e.target.checked ? start('y') : setState({ section: null }))} data-testid="section-enable" />
            {t('section.enable')}
          </label>
          {section && (
            <>
              <div className="chips" role="group">
                {(['y', 'x', 'z'] as const).map((a) => (
                  <button key={a} className={`chip ${section.axis === a ? 'on' : ''}`} onClick={() => start(a)} data-testid={`section-axis-${a}`}>{t(`section.axis.${a}`)}</button>
                ))}
              </div>
              <label className="sun-slider">
                <span>{t('section.position')} {section.pos.toFixed(2).replace('.', ',')} m</span>
                <input type="range" min={bounds[section.axis][0]} max={bounds[section.axis][1]} step={0.01} value={section.pos} onChange={(e) => setState({ section: { ...section, pos: Number(e.target.value) } })} data-testid="section-pos" />
              </label>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function SunControl() {
  const t = useT();
  const hour = useStore((s) => s.sunHour);
  const [open, setOpen] = useState(false);
  const label = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  return (
    <div className="sun-control">
      <button className={`icon-btn ${hour !== null ? 'on' : ''}`} onClick={() => setOpen(!open)} title={t('sun.title')} aria-label={t('sun.title')} aria-expanded={open} data-testid="sun-toggle">
        <Icon.sun />
      </button>
      {open && (
        <div className="sun-pop floating" data-testid="sun-panel">
          <label className="check">
            <input type="checkbox" checked={hour !== null} onChange={(e) => setState({ sunHour: e.target.checked ? 14 : null })} data-testid="sun-enable" />
            {t('sun.enable')}
          </label>
          {hour !== null && (
            <label className="sun-slider">
              <span>{t('sun.time')} {label(hour)}</span>
              <input type="range" min={6} max={20} step={0.25} value={hour} onChange={(e) => setState({ sunHour: Number(e.target.value) })} data-testid="sun-hour" />
            </label>
          )}
          <button className="chip" onClick={() => runCommand('exportImage')} data-testid="export-image">{t('cmd.exportImage')}</button>
        </div>
      )}
    </div>
  );
}

function useShortcuts() {
  // before the first paint: building the 3D view takes a moment, keys pressed meanwhile must not get lost
  useLayoutEffect(() => {
    loadKeys();
    const onKey = (e: KeyboardEvent) => {
      const s = getState();
      if (s.keyCapture) return;
      // typing fields only: after ticking a checkbox or moving a slider, shortcuts and Esc still work
      const inField = (e.target as HTMLElement).closest('textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file])');
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'k') {
        e.preventDefault();
        setState({ paletteOpen: !s.paletteOpen });
        return;
      }
      const combo = comboFromEvent(e);
      const id = combo ? commandForCombo(combo) : undefined;
      // panels and the assistant also open from a typing field
      if (id && (id === 'assistant' || id === 'togglePanels') && /Ctrl|Alt/.test(combo!)) {
        e.preventDefault();
        return runCommand(id);
      }
      if (e.key === 'Escape') {
        if (s.paletteOpen || s.helpOpen) return setState({ paletteOpen: false, helpOpen: false });
        if (s.undoListOpen) return setState({ undoListOpen: false });
        // open windows close with Esc, like everywhere else
        if (s.bom) return setState({ bom: null });
        if (s.stdParts) return setState({ stdParts: false });
        if (s.check.focus) return setState({ check: { ...s.check, focus: null } });
        if (s.mate) return setState({ mate: null, hint: null });
        if (inField) return;
        if (s.photo) return setPhoto(false);
        if (s.edgePick) return setState({ edgePick: null });
        if (s.draft) return escapeDraft();
        if (s.tool !== 'select') return setTool('select');
        // picked faces/edges/corners first, then back to whole bodies
        if (s.subSel.length) return setState({ subSel: [], selection: [] });
        if (s.pickFilter !== 'body') return setPickFilter('body');
        // a sketch stays open after each shape (tool back on Select); Esc with nothing picked closes it
        if (s.sketchOn && !s.selection.length) return setTool('select');
        return setState({ selection: [] });
      }
      if (inField || s.paletteOpen || s.photo) return;
      if (e.key === 'Tab' && s.tool === 'line') {
        e.preventDefault();
        return toggleSegmentMode();
      }
      const withMod = mod || e.altKey;
      if (id) {
        // plain keys wait while a shape is being drawn (they may be typed sizes)
        if (!withMod && s.draft) return;
        if (withMod) e.preventDefault();
        return runCommand(id);
      }
      // second spellings that are not shown: Ctrl+Y redo, Backspace delete
      if (mod && k === 'y') {
        e.preventDefault();
        return redo();
      }
      if (!withMod && !s.draft && e.key === 'Backspace') runCommand('delete');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function usePhone() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('resize', cb);
      return () => window.removeEventListener('resize', cb);
    },
    isPhone,
  );
}

export function App() {
  const theme = useStore((s) => s.theme);
  const lang = useStore((s) => s.lang);
  const photo = useStore((s) => s.photo);
  const panelsHidden = useStore((s) => s.panelsHidden);
  // phone: one sheet at a time. The start card on an empty model, then only what belongs to the selection
  const phone = usePhone();
  const starting = useStore((s) => !s.doc.features.length && s.tool === 'select' && !s.draft && s.tutorialStep === null);
  // the model is the surface: side panels stay closed until opened from their tab or pinned
  const pinned = useStore((s) => s.pinned);
  const sideOpen = useStore((s) => s.sideOpen);
  const showLeft = !panelsHidden && (pinned || sideOpen.left || starting);
  const showRight = !panelsHidden && (pinned || sideOpen.right);
  useEffect(() => warmKernel(), []);
  useEffect(() => {
    restoreAutosave();
    void openSharedFromUrl();
    const onHash = () => void openSharedFromUrl();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang;
  }, [theme, lang]);
  // touch or mouse: the last pointer decides (a Surface switches between both)
  const inputMode = useStore((s) => s.inputMode);
  useEffect(() => {
    document.documentElement.dataset.input = inputMode;
  }, [inputMode]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const mode = e.pointerType === 'touch' ? 'touch' : 'mouse';
      if (getState().inputMode !== mode) setState({ inputMode: mode });
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);
  useShortcuts();
  return (
    <div className="app">
      <ViewportHost />
      <TopBar />
      {photo ? (
        <div className="bottom">
          <PhotoBar />
        </div>
      ) : (
        <>
          {(phone ? !panelsHidden || starting : showLeft) && <HistoryPanel />}
          {phone ? panelsHidden && <PhoneSheet><PropertiesPanel /></PhoneSheet> : showRight && <PropertiesPanel />}
          {!phone && !panelsHidden && !showLeft && <SideTab side="left" />}
          {!phone && !panelsHidden && !showRight && <SideTab side="right" />}
          {!panelsHidden && <MeasurePanel />}
          <Tutorial />
          <PlaneBar />
          <SelectBar />
          <AnalysisBar />
          <FaceArrow />
          <ActionBar />
          <div className="bottom">
            <HintBar />
            <Toolbar />
            <MeasureBox />
            <QuickPanel />
          </div>
        </>
      )}
      <CommandPalette />
      <HelpDialog />
      <DrawingDialog />
      <OnDemand when={(s) => !!s.pdfPlan}><PdfImportDialog /></OnDemand>
      <BomDialog />
      <OnDemand when={(s) => s.stdParts}><ToolboxDialog /></OnDemand>
      <OnDemand when={(s) => s.assistantOpen}><AssistantPanel /></OnDemand>
      <OnDemand when={(s) => s.femOpen}><SimulationPanel /></OnDemand>
      <OnDemand when={(s) => s.printOpen}><PrintPanel /></OnDemand>
      <OnDemand when={(s) => s.camOpen}><CamPanel /></OnDemand>
      <OnDemand when={(s) => s.macroOpen}><MacroPanel /></OnDemand>
      <OnDemand when={(s) => s.motion.open}><MotionPanel /></OnDemand>
      <OnDemand when={(s) => s.webOpen}><WebPanel /></OnDemand>
      <OnDemand when={(s) => s.flowOpen}><FlowPanel /></OnDemand>
      <OnDemand when={(s) => s.check.open}><CheckPanel /></OnDemand>
      <OnDemand when={(s) => s.calc.open}><CalcPanel /></OnDemand>
      <OnDemand when={(s) => s.machineOpen}><MachineDialog /></OnDemand>
      <OnDemand when={(s) => s.schematic.open}><SchematicDialog /></OnDemand>
      <OnDemand when={(s) => s.plantOpen}><PlantDialog /></OnDemand>
      <OnDemand when={(s) => s.roofFrameOpen}><RoofFrameDialog /></OnDemand>
      <ContextMenu />
      <ToastView />
      <Tooltips />
    </div>
  );
}
