import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { VersionsSection } from './VersionsSection';
import { selectionRect } from '../viewport/Viewport';
import { Icon } from './icons';
import { useT } from './useT';
import { MaterialPicker } from './MaterialWindow';
import { holeEdge } from '../core/holeEdge';
import { useDock } from './dock';
import { allRoofFaces, roofFaceName, roofFacesText, type RoofFace } from '../core/roofFaces';
import { commands, flyToView, openRecent, groupedCommands, runCommand, searchCommands } from '../app/commands';
import { comboFromEvent, isCustom, keyOf, resetKeys, setKey, useKeys } from '../app/keys';
import { tbDims, tbItem, tbParams } from '../core/toolbox/catalog';
import { METRIC_COARSE, THREAD_SIZES, threadEnds, threadSizeFor } from '../core/threads';
import { BEARINGS } from '../core/calc';
import { toWorld } from '../core/pmi';
import { solidBox } from '../core/bom';
import { datumLetters, faceAnchor, fitsFor, GDT_CHARS, GDT_NEEDS_DATUM, GDT_ROUND, nextDatum, nominal, pmiText, PMI_RA, toBody, type PmiKind } from '../core/pmi';
import { GDT_SYMS, type GdtSym, type Part, DEFAULT_LAYER, findFeature, inactiveReason, isSketch, layersOf, pushPullFor, storeysOf, type Feature, type PushPullFeature, type PolylineFeature, type PatternFeature, type MateRef } from '../core/model';
import { dist, ellipseOf, ellipsePoints, outlineOf, polylineLength } from '../core/sketch';
import { needsKernel, rebuild } from '../core/rebuild';
import { liveParts } from '../core/bom';
import { autoConstraints, constraintValid, segmentAngle, segmentCount, segmentLength, segmentRadius, type SketchConstraint } from '../core/constraints';
import { sketchStatus, type SketchStatus } from '../core/sketchStatus';
import { HELP_CATEGORIES, HELP_TOPICS, TUTORIALS, questionWords, searchHelp, tutorialById } from './help';
import { fixFor } from '../core/fixes';
import type { Draft } from '../core/draft';
import { faceDim } from '../core/faceDim';
import { LevelSwitch, PanelTools } from './Shell';
import { Picture, PictureDefs, hasPicture } from './pictures';
import { solveMates } from '../core/mates';
import { HOLE_FITS, SHAFT_FITS, deviationText, fitDeviations, isFit, type Fit } from '../core/fits';
import { pointerAt, setLevel, openSide, openCalc, startMate, resetCage, setRoomAuto, addFillet, closeQuick, extrudeSketch, holeSizes, SCREWS, addLayer, addLoft, addSweep, addRevolve, addSheetMetal, addFrame, openStudy, addRoof, addDormer, addSlab, addStorey, removeStorey, removeView, updateView, addPart, removePart, updatePart, addPartCopy, updatePartCopy, removePartCopy, instanceName, addConstraint, removeConstraint, setConstraintValue, toast, setActiveStorey, updateStorey, addPattern, addPathPattern, addShell, addSplit, addMold, toggleAnalysis, openCam, applyFix, moveFacePicked, finishHole, openQuick, updateMate, toggleMateAngle, removeMate, addVariable, moveSelectionToLayer, removeLayer, setActiveLayer, updateLayer, bodyIdOf, combineBodies, editParam, removeVariable, updateVariable, deleteFeature, deleteStdPart, changeStdPart, addPmi, removePmi, addThread, updateThread, removeThread, editFeature, finishDraft, setRollback, toggleSuppress, reorderFeature, getState, isPhone, runContextItem, select, toggleSegmentMode, setState, setTool, setWorkspace, setTutorialStep, useStore, setPickFilter, filletPickedEdge, type SubElement, type PickFilter, type Tool, type Workspace } from '../core/store';
import { formatArea, formatVolume, formatLength, parseLength } from '../core/units';
import { dinK } from '../core/sheetmetal';
import { SECTIONS, cutList, sectionById, sectionLabel, type SectionKind } from '../core/frames';
import { distanceBetween } from '../viewport/subpick';
import { recentList } from '../io/recent';
import { evalVariables } from '../core/variables';
import { stairComfort, stairRun } from '../core/arch';
import { dormerSides } from '../core/dormer';
import type { MessageKey } from '../i18n';
import { EXAMPLES } from '../core/examples';
import bearingImg from '../assets/examples/bearing.webp';
import houseImg from '../assets/examples/house.webp';
import vaseImg from '../assets/examples/vase.webp';
import cellImg from '../assets/examples/cell.webp';

/** the everyday tools; with "All" that makes eight in each area */
const SIMPLE_TOOLS = ['tool.select', 'tool.line', 'tool.rect', 'tool.circle', 'tool.pushpull', 'tool.hole', 'tool.measure', 'tool.room', 'tool.wall', 'tool.door', 'tool.window', 'tool.stair'];
const SIMPLE_NOT_ARCH = ['tool.line', 'tool.rect', 'tool.circle', 'tool.pushpull'];

const TOOLS: { id: Tool; icon: () => React.JSX.Element; cmd: string; label: MessageKey; arc?: boolean; wall?: boolean; spline?: boolean; room?: boolean; only?: Workspace }[] = [
  { id: 'select', icon: Icon.select, cmd: 'tool.select', label: 'tool.select' },
  { id: 'line', icon: Icon.line, cmd: 'tool.line', label: 'tool.line' },
  { id: 'line', icon: Icon.arc, cmd: 'tool.arc', label: 'tool.arc', arc: true },
  { id: 'line', icon: Icon.spline, cmd: 'tool.spline', label: 'tool.spline', spline: true, only: 'model' },
  { id: 'rect', icon: Icon.rect, cmd: 'tool.rect', label: 'tool.rect' },
  { id: 'circle', icon: Icon.circle, cmd: 'tool.circle', label: 'tool.circle' },
  { id: 'pushpull', icon: Icon.pushpull, cmd: 'tool.pushpull', label: 'tool.pushpull' },
  { id: 'offset', icon: Icon.offset, cmd: 'tool.offset', label: 'tool.offset' },
  { id: 'trim', icon: Icon.trim, cmd: 'tool.trim', label: 'tool.trim' },
  { id: 'hole', icon: Icon.hole, cmd: 'tool.hole', label: 'tool.hole', only: 'model' },
  { id: 'line', icon: Icon.wall, cmd: 'tool.wall', label: 'tool.wall', wall: true, only: 'arch' },
  { id: 'rect', icon: Icon.room, cmd: 'tool.room', label: 'tool.room', room: true, only: 'arch' },
  { id: 'door', icon: Icon.door, cmd: 'tool.door', label: 'tool.door', only: 'arch' },
  { id: 'window', icon: Icon.window, cmd: 'tool.window', label: 'tool.window', only: 'arch' },
  { id: 'stair', icon: Icon.stair, cmd: 'tool.stair', label: 'tool.stair', only: 'arch' },
  { id: 'dim', icon: Icon.dim, cmd: 'tool.dim', label: 'tool.dim', only: 'model' },
  { id: 'measure', icon: Icon.measure, cmd: 'tool.measure', label: 'tool.measure' },
];

/** Sketch plane like in SolidWorks: pick Oben/Vorne/Rechts before drawing, or let FORMA use the face under the mouse. */
export function PlaneBar() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const wallMode = useStore((s) => s.wallMode);
  const splineMode = useStore((s) => s.splineMode);
  const plane = useStore((s) => s.workPlane);
  const workspace = useStore((s) => s.workspace);
  const sketchOn = useStore((s) => s.sketchOn);
  const doc = useStore((s) => s.doc);
  if (workspace !== 'model' || wallMode || !(tool === 'line' || tool === 'rect' || tool === 'circle')) return null;
  if (sketchOn) {
    const where = sketchOn.plane ? t(`plane.${sketchOn.plane}`) : t('sketch.onFace', { name: findFeature(doc, sketchOn.body ?? '')?.name ?? '?' });
    return (
      <div className="plane-bar floating sketch-on" role="group" aria-label={t('sketch.on')} data-testid="plane-bar">
        <span>{t('sketch.on')}</span>
        <strong data-testid="sketch-on">{where}</strong>
        {!(tool === 'line' && splineMode) && <ShapeOptions />}
        <i className="plane-sep" aria-hidden="true" />
        <button className="chip on" onClick={() => setTool('select')} data-testid="sketch-end" data-tip-key="Esc" title={t('sketch.end')}>✓ {t('sketch.end')}</button>
      </div>
    );
  }
  return (
    <div className="plane-bar floating" role="group" aria-label={t('plane.label')} data-testid="plane-bar">
      <span>{t('plane.label')}</span>
      {(['auto', 'top', 'front', 'right'] as const).map((p) => (
        <button key={p} className={`chip ${plane === p ? 'on' : ''}`} aria-pressed={plane === p} data-testid={`plane-${p}`} title={t(`plane.${p}.title`)} onClick={() => runCommand(`plane.${p}`)}>
          {t(`plane.${p}`)}
        </button>
      ))}
      {plane !== 'auto' && <PlaneOffset />}
      {!(tool === 'line' && splineMode) && <ShapeOptions />}
    </div>
  );
}

/** Reference plane: the chosen main plane moved by a distance and turned by an angle. */
function PlaneOffset() {
  const t = useT();
  const offset = useStore((s) => s.planeOffset);
  const angle = useStore((s) => s.planeAngle);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  return (
    <>
      <i className="plane-sep" aria-hidden="true" />
      <InlineNumber
        label={t('plane.offset')}
        ariaLabel={t('plane.offset.title')}
        testId="plane-offset"
        text={formatLength(offset, unit, lang)}
        parse={(v) => parseLength(v, unit)}
        onCommit={(n) => setState({ planeOffset: n, draft: null, snap: null })}
      />
      <InlineNumber
        label={t('plane.angle')}
        ariaLabel={t('plane.angle.title')}
        testId="plane-angle"
        text={`${Math.round(angle * 100) / 100}°`.replace('.', lang === 'de' ? ',' : '.')}
        parse={(v) => {
          const x = Number(v.replace('°', '').trim());
          return Number.isFinite(x) && Math.abs(x) <= 90 ? x : null;
        }}
        onCommit={(n) => setState({ planeAngle: n, draft: null, snap: null })}
      />
    </>
  );
}

/** Second group of the sketch bar: how the active tool draws (centre rectangle, polygon, slot, construction line). */
function ShapeOptions() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const rectMode = useStore((s) => s.rectMode);
  const circleShape = useStore((s) => s.circleShape);
  const sides = useStore((s) => s.polygonSides);
  const slotWidth = useStore((s) => s.slotWidth);
  const ellipseRy = useStore((s) => s.ellipseRy);
  const construction = useStore((s) => s.construction);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const chip = (on: boolean, label: string, testId: string, onClick: () => void, title?: string) => (
    <button className={`chip ${on ? 'on' : ''}`} aria-pressed={on} data-testid={testId} title={title} onClick={onClick}>
      {label}
    </button>
  );
  return (
    <>
      <i className="plane-sep" aria-hidden="true" />
      {tool === 'rect' && (
        <>
          {chip(rectMode === 'corner', t('shape.rect.corner'), 'shape-rect-corner', () => setState({ rectMode: 'corner' }), t('shape.rect.corner.title'))}
          {chip(rectMode === 'center', t('shape.rect.center'), 'shape-rect-center', () => setState({ rectMode: 'center' }), t('shape.rect.center.title'))}
        </>
      )}
      {tool === 'circle' && (
        <>
          {chip(circleShape === 'circle', t('feature.circle'), 'shape-circle', () => setState({ circleShape: 'circle' }))}
          {chip(circleShape === 'polygon', t('feature.polygon'), 'shape-polygon', () => setState({ circleShape: 'polygon' }), t('shape.polygon.title'))}
          {chip(circleShape === 'slot', t('feature.slot'), 'shape-slot', () => setState({ circleShape: 'slot' }), t('shape.slot.title'))}
          {chip(circleShape === 'ellipse', t('feature.ellipse'), 'shape-ellipse', () => setState({ circleShape: 'ellipse' }), t('shape.ellipse.title'))}
          {circleShape === 'polygon' && (
            <InlineNumber
              label={t('shape.sides')}
              testId="shape-sides"
              text={String(sides)}
              parse={(v) => {
                const n = Number(v);
                return Number.isInteger(n) && n >= 3 && n <= 64 ? n : null;
              }}
              onCommit={(n) => setState({ polygonSides: n })}
            />
          )}
          {circleShape === 'ellipse' && (
            <InlineNumber
              label={t('shape.ellipse.ry')}
              testId="shape-ellipse-ry"
              text={ellipseRy > 0 ? formatLength(ellipseRy, unit, lang) : t('shape.auto')}
              parse={(v) => {
                if (!v || /^(auto|automatisch)$/i.test(v)) return 0;
                const n = parseLength(v, unit);
                return n !== null && n > 0 ? n : null;
              }}
              onCommit={(n) => setState({ ellipseRy: n })}
            />
          )}
          {circleShape === 'slot' && (
            <InlineNumber
              label={t('shape.width')}
              testId="shape-slot-width"
              text={slotWidth > 0 ? formatLength(slotWidth, unit, lang) : t('shape.auto')}
              parse={(v) => {
                if (!v || /^(auto|automatisch)$/i.test(v)) return 0;
                const n = parseLength(v, unit);
                return n !== null && n > 0 ? n : null;
              }}
              onCommit={(n) => setState({ slotWidth: n })}
            />
          )}
        </>
      )}
      {tool === 'line' && chip(construction, t('shape.construction'), 'shape-construction', () => setState({ construction: !construction }), t('shape.construction.title'))}
    </>
  );
}

function InlineNumber({ label, text, parse, onCommit, testId, ariaLabel }: { label: string; text: string; parse: (v: string) => number | null; onCommit: (n: number) => void; testId: string; ariaLabel?: string }) {
  const t = useT();
  const [v, setV] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const commit = () => {
    if (v === null) return;
    const n = parse(v.trim().replace(',', '.'));
    if (n === null) {
      setError(true);
      return;
    }
    setError(false);
    setV(null);
    onCommit(n);
  };
  return (
    <label className="plane-field">
      {label}
      <input
        aria-label={ariaLabel}
        data-testid={testId}
        value={v ?? text}
        aria-invalid={error}
        title={error ? t('props.invalidCount') : undefined}
        inputMode="decimal"
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setV(null);
            setError(false);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
    </label>
  );
}

/** "Did you know?": the third time a tool is started with the mouse, its key is shown once. */
const detourClicks = new Map<string, number>();
function noteDetour(cmd: string, name: string, t: ReturnType<typeof useT>) {
  const n = (detourClicks.get(cmd) ?? 0) + 1;
  detourClicks.set(cmd, n);
  const key = keyOf(cmd);
  if (n !== 3 || !key) return;
  let seen: string[] = [];
  try {
    seen = JSON.parse(localStorage.getItem('forma.tips.seen') ?? '[]');
  } catch {
    seen = [];
  }
  if (!Array.isArray(seen) || seen.includes(cmd)) return;
  localStorage.setItem('forma.tips.seen', JSON.stringify([...seen, cmd]));
  toast(t('tip.detour', { name, key }));
}

export function Toolbar() {
  const t = useT();
  useKeys();
  const tool = useStore((s) => s.tool);
  const mode = useStore((s) => s.segmentMode);
  const wallMode = useStore((s) => s.wallMode);
  const splineMode = useStore((s) => s.splineMode);
  const workspace = useStore((s) => s.workspace);
  const roomMode = useStore((s) => s.roomMode);
  const simple = useStore((s) => s.level === 'simple');
  return (
    <nav className={`toolbar floating ${simple ? 'simple' : ''}`} aria-label={t('toolbar.label')}>
      <div className="workspace-switch" role="group" aria-label={t('ws.label')}>
        {(['model', 'arch'] as const).map((w) => (
          <button key={w} className={workspace === w ? 'on' : ''} data-testid={`ws-${w}`} aria-pressed={workspace === w} onClick={() => setWorkspace(w)}>{t(`ws.${w}`)}</button>
        ))}
      </div>
      {TOOLS.filter((x) => (!x.only || x.only === workspace) && (!simple || (SIMPLE_TOOLS.includes(x.cmd) && (workspace === 'model' || !SIMPLE_NOT_ARCH.includes(x.cmd))))).map((x, i, list) => {
        const group = (y: (typeof TOOLS)[number]) => (y.id === 'select' ? 0 : y.id === 'measure' ? 4 : ['line', 'rect', 'circle'].includes(y.id) && !y.wall && !y.room ? 1 : y.only === 'arch' ? 3 : 2);
        const newGroup = i > 0 && group(list[i - 1]) !== group(x);
        const active = tool === x.id && (x.id !== 'rect' || roomMode === !!x.room) && (x.id !== 'line' || (wallMode === !!x.wall && splineMode === !!x.spline && (x.wall || x.spline || (mode === 'arc') === !!x.arc)));
        return (
        <Fragment key={x.label}>
        {newGroup && <span className="tool-sep" aria-hidden="true" />}
        <button
          className={`tool ${active ? 'active' : ''}`}
          onClick={(e) => {
            if (e.detail > 0) noteDetour(x.cmd, t(x.label), t);
            if (x.id === 'line' && tool === 'line' && getState().draft && wallMode === !!x.wall && splineMode === !!x.spline && !x.spline) {
              if ((mode === 'arc') !== !!x.arc) toggleSegmentMode();
            } else setTool(x.id, x.arc ? 'arc' : 'line', !!x.wall, !!x.spline, !!x.room);
          }}
          title={t(x.label)}
          data-tip-key={keyOf(x.cmd)}
          data-tip-desc={[!simple && termOf(x.cmd, t) && !t(`tip.${x.cmd}` as MessageKey).includes(termOf(x.cmd, t)) ? `${t('term.label')}: ${termOf(x.cmd, t)}.` : '', t(`tip.${x.cmd}` as MessageKey)].filter(Boolean).join(' ')}
          aria-pressed={active}
          data-testid={`tool-${x.arc ? 'arc' : x.wall ? 'wall' : x.spline ? 'spline' : x.room ? 'room' : x.id}`}
        >
          <x.icon />
          <span className="tool-label">{t(x.label)}</span>
          {keyOf(x.cmd) && <kbd>{keyOf(x.cmd)}</kbd>}
        </button>
        </Fragment>
        );
      })}
      <span className="tool-sep" aria-hidden="true" />
      <button className="tool tool-all" onClick={() => setState({ paletteOpen: true })} title={t('cmd.allFunctions')} data-testid="tool-all">
        <Icon.grid />
        <span className="tool-label">{t('tool.all')}</span>
      </button>
      <LevelSwitch />
    </nav>
  );
}

/** "[Enter]" in a hint is shown as a key cap. */
function withKeys(text: string) {
  return text.split(/\[([^\]]+)\]/).map((part, i) => (i % 2 ? <kbd key={i}>{part}</kbd> : part));
}

export function HintBar() {
  const t = useT();
  const { tool, draft, hint, snap } = useStore((s) => s);
  const defaults: Record<Tool, [MessageKey, MessageKey]> = {
    select: ['hint.select', 'hint.select'],
    line: ['hint.line.start', 'hint.line.next'],
    rect: ['hint.rect.start', 'hint.rect.end'],
    circle: ['hint.circle.center', 'hint.circle.edge'],
    pushpull: ['hint.pushpull.start', 'hint.pushpull.drag'],
    offset: ['hint.offset.start', 'hint.offset.drag'],
    door: ['hint.door', 'hint.door'],
    window: ['hint.window', 'hint.window'],
    stair: ['hint.stair', 'hint.stair'],
    trim: ['hint.trim', 'hint.trim'],
    hole: ['hint.hole', 'hint.hole'],
    measure: ['hint.measure.first', 'hint.measure.second'],
    dim: ['hint.dim.first', 'hint.dim.second'],
  };
  const wallMode = useStore((s) => s.wallMode);
  const inputMode = useStore((s) => s.inputMode);
  if (inputMode === 'touch') defaults.select = ['hint.select.touch', 'hint.select.touch'];
  if (tool === 'line' && wallMode) defaults.line = ['hint.wall.start', 'hint.wall.next'];
  if (tool === 'rect' && getState().roomMode) defaults.rect = ['hint.room.start', 'hint.room.end'];
  if (tool === 'line' && getState().splineMode) defaults.line = ['hint.spline.start', 'hint.spline.next'];
  const segmentMode = useStore((s) => s.segmentMode);
  const workPlane = useStore((s) => s.workPlane);
  if (!wallMode && (workPlane === 'front' || workPlane === 'right')) {
    defaults.rect = ['hint.plane', 'hint.rect.end'];
    defaults.circle = ['hint.plane', 'hint.circle.edge'];
    if (!getState().splineMode) defaults.line = ['hint.plane', 'hint.line.next'];
  }
  const fallback: MessageKey = tool === 'line' && segmentMode === 'arc' ? 'hint.line.arcMode' : draft?.kind === 'grip' ? 'hint.grip' : draft?.kind === 'cage' ? 'hint.cage' : draft?.kind === 'partMove' ? 'hint.partMove' : defaults[tool][draft ? 1 : 0];
  // tool-specific hints only while they apply; one-off warnings (e.g. base face) stay until the next action
  const transient = hint && hint !== 'hint.grip' && !Object.values(defaults).some(([a, b]) => a === hint || b === hint);
  const key: MessageKey = transient && !draft ? hint! : fallback;
  return (
    <div className="hintbar" role="status">
      {snap && tool !== 'select' && <span className="snap-chip">{t(snap.label)}</span>}
      <span>{withKeys(inputMode === 'touch' ? forTouch(t(key)) : t(key))}</span>
    </div>
  );
}

/** Hints say "tap" instead of "click" while working with a finger. */
function forTouch(text: string): string {
  return text
    .replace(/Doppelklick/g, 'Doppeltippen').replace(/Rechtsklick/g, 'Lange drücken').replace(/klicken/g, 'tippen').replace(/Klicken/g, 'Tippen').replace(/Klick/g, 'Tippen')
    .replace(/right-click/gi, 'press and hold').replace(/double-click/gi, 'double-tap').replace(/\bclick/g, 'tap').replace(/\bClick/g, 'Tap');
}

/** Live sizes at the mouse while drawing. Typing anywhere goes here; Tab jumps to the next value. */
export function MeasureBox() {
  const t = useT();
  const draft = useStore((s) => s.draft);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const segmentMode = useStore((s) => s.segmentMode);
  // typed text per field; kept in a ref too, so quick typing never works on an old value
  const [typed, show] = useState<{ text: string[]; at: number }>({ text: ['', ''], at: 0 });
  const cur = useRef(typed);
  const boxRef = useRef<HTMLDivElement>(null);
  const active = draft !== null;

  useEffect(() => {
    const set = (text: string[], at: number) => {
      cur.current = { text, at };
      show(cur.current);
    };
    set(['', ''], 0);
    if (!active) return;
    const write = (v: string) => {
      const { text, at } = cur.current;
      set(text.map((x, i) => (i === at ? v : x)), at);
    };
    const onKey = (e: KeyboardEvent) => {
      const d = getState().draft;
      if (!d || (e.target as HTMLElement).closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      const { text, at } = cur.current;
      const two = draftValues(d).length === 2;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (finishDraft(typedSize(d, text))) set(['', ''], 0);
      } else if (e.key === 'Tab' && two) {
        e.preventDefault();
        e.stopImmediatePropagation();
        set(text, 1 - at);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        if (two && at === 1 && !text[1]) set(text, 0);
        else write(text[at].slice(0, -1));
      } else if (two && /^[;x×]$/i.test(e.key)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        set(text, 1);
      } else if (e.key.length === 1 && /[0-9.,;x×+\-*/=() mc]/i.test(e.key)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        write(text[at] + e.key);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);

  // right below the mouse, turned to the other side at the edge of the window
  useLayoutEffect(() => {
    if (!active) return;
    const place = (x: number, y: number) => {
      const el = boxRef.current;
      if (!el) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const touch = getState().inputMode === 'touch';
      const left = x + 26 + w > window.innerWidth - 8 ? x - w - 26 : x + 26;
      const top = touch ? y - h - 40 : y + 26 + h > window.innerHeight - 100 ? y - h - 26 : y + 26;
      el.style.left = `${Math.max(8, left)}px`;
      el.style.top = `${Math.max(64, top)}px`;
    };
    const p = pointerAt();
    place(p?.x ?? window.innerWidth / 2, p?.y ?? window.innerHeight / 2);
    const onMove = (e: PointerEvent) => place(e.clientX, e.clientY);
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [active]);

  if (!draft) return null;
  const values = draftValues(draft);
  const label: MessageKey =
    draft.kind === 'rect' ? 'measure.rect'
    : draft.kind === 'grip' ? 'measure.position'
    : draft.kind === 'polyline' ? (segmentMode === 'arc' ? 'measure.arc' : 'measure.length')
    : draft.kind === 'circle' ? 'measure.radius'
    : draft.kind === 'offset' ? 'measure.offset'
    : draft.kind === 'cage' ? 'measure.cage'
    : draft.kind === 'partMove' ? 'measure.partMove'
    : 'measure.pushpull';
  const names = t(label).split(';').map((x) => x.trim());
  return (
    <div className="measure at-pointer floating" data-testid="measure-box" ref={boxRef}>
      <div className="measure-fields">
        {values.map((v, i) => (
          <div key={i} className={`measure-field ${values.length > 1 && typed.at === i ? 'on' : ''}`} data-testid={`measure-field-${i}`}>
            <label>{names[i] ?? names[0]}</label>
            <div className={`measure-value ${typed.text[i] ? 'typing' : ''}`}>{typed.text[i] || formatLength(v, unit, lang)}</div>
          </div>
        ))}
      </div>
      {!typed.text[0] && !typed.text[1] && <small>{t(values.length > 1 ? 'measure.placeholder2' : 'measure.placeholder')}</small>}
      {draft.kind === 'polyline' && (
        <div className="segment-mode">
          <span className={segmentMode === 'line' ? 'on' : ''}>{t('segment.line')}</span>
          <span className={segmentMode === 'arc' ? 'on' : ''}>{t('segment.arc')}</span>
          <small>{t('segment.toggle')}</small>
        </div>
      )}
    </div>
  );
}

/** What the box at the mouse shows: one value, or two for a rectangle and for positions. */
function draftValues(d: Draft): number[] {
  switch (d.kind) {
    case 'rect':
      return [Math.abs(d.end.x - d.start.x) * (d.center ? 2 : 1), Math.abs(d.end.y - d.start.y) * (d.center ? 2 : 1)];
    case 'grip':
      return [d.pos.x, d.pos.y];
    case 'partMove':
      return [d.delta[0], d.delta[2]];
    case 'polyline':
      return [d.cursor ? dist(d.points[d.points.length - 1], d.cursor) : 0];
    case 'circle':
      return [dist(d.center, d.edge)];
    case 'offset':
      return [d.distance];
    case 'cage':
      return [Math.hypot(...d.delta)];
    default:
      return [d.delta];
  }
}

/** Typed fields as one text for the drawing tools; an empty second field keeps what the mouse shows. */
export function typedSize(d: Draft, text: string[]): string {
  const live = draftValues(d);
  if (live.length === 1) return text[0];
  if (!text[0] && !text[1]) return '';
  // one number for a rectangle that has no size yet: a square
  if (d.kind === 'rect' && !text[1] && live[1] < 1e-6) return text[0];
  return text.map((x, i) => x || `${live[i].toFixed(6)}m`).join(';');
}

/**
 * Small pop-up next to the mouse that asks for the one value the last step needs: the height of a
 * shape just drawn, the wall thickness of a hollowed body, the radius of picked edges. Digits typed
 * anywhere go into it; Enter applies, Esc closes.
 */
/** Round to 1, 2 or 5 times a power of ten (0.005, 0.01, 0.02 …). */
export function niceLength(v: number): number {
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / e;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e;
}

/** Suggestions in the pop-up that fit the part: a 100 mm plate gets 25/50/100/200 mm, a house 0.5–3 m. */
function quickPresets(kind: 'extrude' | 'shell' | 'fillet' | 'hole', f: Feature | undefined, workspace: Workspace): number[] {
  if (kind === 'extrude' && isSketch(f)) {
    const pts = outlineOf(f).points;
    const size = Math.max(Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)));
    if (workspace === 'arch' && size > 1) return [0.5, 1, 2, 3];
    if (size > 0) return [...new Set([size / 4, size / 2, size, size * 2].map(niceLength))];
  }
  if (kind === 'extrude') return workspace === 'arch' ? [0.5, 1, 2, 3] : [0.005, 0.01, 0.02, 0.05];
  return workspace === 'arch' ? [0.01, 0.02, 0.05, 0.1] : [0.001, 0.002, 0.005, 0.01];
}

export function QuickPanel() {
  const t = useT();
  const quick = useStore((s) => s.quick);
  const doc = useStore((s) => s.doc);
  const draft = useStore((s) => s.draft);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const workspace = useStore((s) => s.workspace);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const f = quick ? findFeature(doc, quick.kind === 'extrude' ? quick.sketchId : quick.featureId) : undefined;
  const fillet = f?.type === 'fillet' ? f : undefined;
  // at the left edge like SolidWorks' PropertyManager, never on top of the model; draggable by its title
  const layout = useStore((s) => `${s.panelsHidden}${s.pinned}${s.sideOpen.left}`);
  const dock = useDock('quick', !!quick, layout);

  useEffect(() => setText(''), [quick]);

  const apply = (raw = text) => {
    if (!quick || !f) return;
    const v = parseLength(raw, unit, evalVariables(doc).values);
    if (v === null || (quick.kind !== 'extrude' && !(v > 0)) || (quick.kind === 'extrude' && Math.abs(v) < 1e-4)) {
      toast(t('props.invalid'), 'error');
      return;
    }
    if (quick.kind === 'extrude') extrudeSketch(quick.sketchId, v);
    else if (quick.kind === 'shell') {
      editFeature(quick.featureId, { thickness: v });
      closeQuick();
    } else {
      editFeature(quick.featureId, { radius: v });
      setText('');
    }
  };

  useEffect(() => {
    if (!quick || draft) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter' && quick.kind === 'hole') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finishHole();
      } else if (e.key === 'Enter' && text) {
        e.preventDefault();
        e.stopImmediatePropagation();
        apply();
      } else if (e.key === 'Escape') {
        // fillet/shell: Esc only ends picking and closes the pop-up; after drawing, Esc also does its usual job
        if (quick.kind !== 'extrude') e.stopImmediatePropagation();
        closeQuick();
      }
      else if (e.key === 'Backspace' && text) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setText((v) => v.slice(0, -1));
      } else if (e.key.length === 1 && /[0-9.,\-]/.test(e.key)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setText((v) => v + e.key);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!quick || !f || draft) return null;
  if (quick.kind === 'hole' && f.type === 'hole')
    return (
      <div className="quick floating" style={dock.pos} data-dock data-testid="quick-panel" role="dialog" aria-label={t('quick.hole')}>
        <div className="quick-head grab" onPointerDown={dock.onGrab} onDoubleClick={dock.reset} title={t('dock.tip')}>
          <strong>{t('quick.hole')}</strong>
          <button className="icon-btn" data-testid="quick-close" aria-label={t('quick.close')} onClick={() => closeQuick()}>×</button>
        </div>
        <p className="field-note" data-testid="hole-place-note">{t('hole.placeNote')}</p>
        <HolePosition hole={f} />
        <HoleEditor hole={f} />
        <div className="chips">
          <button className="btn primary small" data-testid="quick-done" onClick={() => finishHole()}>✓ {t('hole.ok')}</button>
          <button className="chip" data-testid="hole-another" onClick={() => finishHole(true)}>+ {t('hole.another')}</button>
        </div>
      </div>
    );
  const fmt = (v: number) => formatLength(v, unit, lang);
  if (quick.kind === 'hole') return null;
  const title: MessageKey = quick.kind === 'extrude' ? 'quick.extrude' : quick.kind === 'shell' ? 'quick.shell' : fillet?.mode === 'chamfer' ? 'quick.chamfer' : 'quick.fillet';
  const presets = quickPresets(quick.kind, f, workspace);
  const current = f.type === 'shell' ? f.thickness : f.type === 'fillet' ? f.radius : null;
  return (
    <div className="quick floating" style={dock.pos} data-dock data-testid="quick-panel" role="dialog" aria-label={t(title)}>
      <div className="quick-head grab" onPointerDown={dock.onGrab} onDoubleClick={dock.reset} title={t('dock.tip')}>
        <strong>{t(title)}</strong>
        <button className="icon-btn" data-testid="quick-close" aria-label={t('quick.close')} onClick={() => closeQuick()}>×</button>
      </div>
      {fillet && <p className="field-note" data-testid="quick-pick-note">{t('quick.pickNote', { n: fillet.points?.length ?? 0 })}</p>}
      <div className="quick-row">
        <input
          ref={inputRef}
          data-testid="quick-input"
          inputMode="decimal"
          placeholder={current !== null ? fmt(current) : t('quick.placeholder')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') apply((e.target as HTMLInputElement).value);
            if (e.key === 'Escape') closeQuick();
          }}
        />
        <button className="chip on" data-testid="quick-apply" onClick={() => apply()} disabled={!text}>{t(quick.kind === 'extrude' ? 'quick.doExtrude' : 'quick.apply')}</button>
      </div>
      <div className="chips compact">
        {presets.map((v) => (
          <button key={v} className="chip" data-testid={`quick-preset-${v}`} onClick={() => apply(String(v))}>{fmt(v)}</button>
        ))}
        {quick.kind === 'extrude' && <button className="chip" data-testid="quick-down" onClick={() => setText((x) => (x.startsWith('-') ? x.slice(1) : '-' + x))}>{t('quick.down')}</button>}
      </div>
      {fillet && (
        <div className="chips compact">
          {(['vertical', 'top', 'all'] as const).map((e) => (
            <button key={e} className="chip" data-testid={`quick-edges-${e}`} onClick={() => { editFeature(fillet.id, { edges: e }); closeQuick(); }}>{t(`edges.${e}`)}</button>
          ))}
          <button className="chip on" data-testid="quick-done" onClick={() => closeQuick()}>{t('props.pickDone')}</button>
        </div>
      )}
      <small className="muted">{t(quick.kind === 'extrude' ? 'quick.extrudeNote' : 'quick.note')}</small>
    </div>
  );
}

/** Type, screw size, diameter and depth of a hole (used in the pop-up and in Properties). */
/** ISO 286 fit for drawings, with the limit deviations at the current diameter. */
function FitSelect({ value, fits, d, onChange }: { value?: Fit; fits: Fit[]; d: number; onChange: (fit: Fit | undefined) => void }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const dev = value ? fitDeviations(value, d * 1000) : null;
  return (
    <>
      <label className="field">
        <span>{t('props.fit')}</span>
        <select data-testid="prop-fit" value={value ?? ''} onChange={(e) => onChange(isFit(e.target.value) ? e.target.value : undefined)}>
          <option value="">{t('props.fit.none')}</option>
          {fits.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
      </label>
      {dev && <p className="field-note" data-testid="fit-note">{t('props.fit.note', { up: deviationText(dev.upper, lang), low: deviationText(dev.lower, lang) })}</p>}
    </>
  );
}

/**
 * Where the hole sits, as two distances from the edges of its body (like the positions of the SolidWorks
 * Hole Wizard): typed values move the hole exactly. Only for faces lying along the main axes.
 */
function HolePosition({ hole }: { hole: import('../core/model').HoleFeature }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const body = useMemo(() => {
    const id = bodyIdOf(doc, hole.target) ?? hole.target;
    return rebuild(doc).solids.find((b) => b.id === id && b.outline.length >= 3);
  }, [doc, hole.target]);
  if (!body) return null;
  const n = hole.normal;
  const xs = body.outline.map((q) => q.x);
  const zs = body.outline.map((q) => q.y);
  const minX = Math.min(...xs);
  const minZ = Math.min(...zs);
  const p = hole.point;
  type Axis = { key: 'x' | 'y' | 'z'; from: number; label: string };
  const ax = (key: 'x' | 'y' | 'z'): Axis =>
    key === 'x' ? { key, from: minX, label: t('hole.fromLeft') } : key === 'z' ? { key, from: minZ, label: t('hole.fromBack') } : { key, from: body.y0, label: t('hole.fromBottom') };
  const along = Math.abs(n.y) > 0.999 ? [ax('x'), ax('z')] : Math.abs(n.z) > 0.999 ? [ax('x'), ax('y')] : Math.abs(n.x) > 0.999 ? [ax('z'), ax('y')] : null;
  if (!along) return null;
  return (
    <div className="hole-position" data-testid="hole-position">
      {along.map((a) => (
        <LengthField key={a.key} label={a.label} testId={`hole-pos-${a.key}`} value={p[a.key] - a.from} onCommit={(v) => editFeature(hole.id, { point: { ...p, [a.key]: a.from + v } })} />
      ))}
    </div>
  );
}

/** Hole too close to the edge: says how much is left and moves it to the nearest good place. */
function HoleEdgeNote({ hole }: { hole: import('../core/model').HoleFeature }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const edge = useMemo(() => holeEdge(hole, rebuild(doc).solids.find((b) => b.id === (bodyIdOf(doc, hole.target) ?? hole.target))), [doc, hole]);
  if (!edge || edge.wall >= edge.min - 1e-6) return null;
  const fmt = (v: number) => formatLength(v, unit, lang);
  return (
    <div className="hole-edge" role="status" data-testid="hole-edge">
      <Icon.warn />
      <p>{t(edge.wall <= 1e-6 ? 'hole.edge.open' : 'hole.edge.thin', { wall: fmt(edge.wall), min: fmt(edge.min) })}</p>
      {edge.fix ? (
        <button className="btn small" data-testid="hole-edge-fix" onClick={() => editFeature(hole.id, { point: edge.fix! })}>{t('hole.edge.fix')}</button>
      ) : (
        <p>{t('hole.edge.small')}</p>
      )}
    </div>
  );
}

function HoleEditor({ hole }: { hole: import('../core/model').HoleFeature }) {
  const t = useT();
  const size = hole.thread ?? 'M6';
  return (
    <>
      <HoleEdgeNote hole={hole} />
      <div className="field">
        <span>{t('hole.kind')}</span>
        <div className="chips compact" role="group">
          {(['simple', 'countersink', 'counterbore', 'thread'] as const).map((k) => (
            <button key={k} className={`chip ${hole.kind === k ? 'on' : ''}`} data-testid={`hole-kind-${k}`} onClick={() => editFeature(hole.id, holeSizes(k, size))}>{t(`hole.kind.${k}` as MessageKey)}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>{t('hole.screw')}</span>
        <div className="chips compact" role="group">
          {SCREWS.map((s) => (
            <button key={s.size} className={`chip ${hole.thread === s.size ? 'on' : ''}`} data-testid={`hole-size-${s.size}`} onClick={() => editFeature(hole.id, holeSizes(hole.kind, s.size))}>{s.size}</button>
          ))}
        </div>
      </div>
      <LengthField testId="prop-hole-dia" label={t(hole.kind === 'thread' ? 'hole.tapDrill' : 'hole.diameter')} value={hole.diameter} onCommit={(v) => v > 0 && editFeature(hole.id, { diameter: v, thread: hole.kind === 'thread' ? hole.thread : undefined })} />
      {(hole.kind === 'countersink' || hole.kind === 'counterbore') && (
        <LengthField testId="prop-hole-head" label={t('hole.head')} value={hole.headDiameter ?? 0} onCommit={(v) => v > hole.diameter && editFeature(hole.id, { headDiameter: v })} />
      )}
      {hole.kind === 'thread' && (
        <label className="check" title={t('hole.modelled.title')}>
          <input type="checkbox" data-testid="hole-modelled" checked={!!hole.modelled} onChange={(e) => editFeature(hole.id, { modelled: e.target.checked || undefined })} />
          {t('hole.modelled')}
        </label>
      )}
      {hole.kind !== 'thread' && <FitSelect value={hole.fit} fits={[...HOLE_FITS]} d={hole.diameter} onChange={(fit) => editFeature(hole.id, { fit })} />}
      {hole.kind === 'counterbore' && <LengthField testId="prop-hole-head-depth" label={t('hole.headDepth')} value={hole.headDepth ?? 0} onCommit={(v) => v > 0 && editFeature(hole.id, { headDepth: v })} />}
      <div className="field">
        <span>{t('hole.depth')}</span>
        <div className="chips compact" role="group">
          <button className={`chip ${hole.depth === undefined ? 'on' : ''}`} data-testid="hole-through" onClick={() => editFeature(hole.id, { depth: undefined })}>{t('hole.through')}</button>
          <button className={`chip ${hole.depth !== undefined ? 'on' : ''}`} data-testid="hole-blind" onClick={() => hole.depth === undefined && editFeature(hole.id, { depth: Math.max(0.005, hole.diameter * 2) })}>{t('hole.blind')}</button>
        </div>
      </div>
      {hole.depth !== undefined && <LengthField testId="prop-hole-depth" label={t('hole.depthValue')} value={hole.depth} onCommit={(v) => v > 0 && editFeature(hole.id, { depth: v })} />}
    </>
  );
}

/** Start/stop picking single edges in the viewport; picking ends when the panel closes. */
function EdgePicker({ filletId, count }: { filletId: string; count: number }) {
  const t = useT();
  const active = useStore((s) => s.edgePick === filletId);
  useEffect(() => () => setState({ edgePick: null }), [filletId]);
  return (
    <div className="field">
      <span data-testid="edge-count">{t('props.edgesPicked', { n: count })}</span>
      <div className="chips">
        <button className={`chip ${active ? 'on' : ''}`} data-testid="pick-edges" onClick={() => setState({ edgePick: active ? null : filletId })}>{t(active ? 'props.pickDone' : 'props.pickEdges')}</button>
        {count > 0 && <button className="chip" data-testid="pick-clear" onClick={() => editFeature(filletId, { points: [] })}>{t('props.pickClear')}</button>}
      </div>
      {active && <p className="field-note">{t('props.pickHint')}</p>}
    </div>
  );
}

/** Subdivision surface: smoothing level, sharp top/bottom rim, extra cage rings. */
function SubdField({ pp, kernel }: { pp: PushPullFeature; kernel: boolean }) {
  const t = useT();
  const sd = pp.subd ?? { levels: 0, crease: true };
  const set = (patch: Partial<NonNullable<PushPullFeature['subd']>>) => {
    const next = { ...sd, ...patch };
    editFeature(pp.id, { subd: next.levels > 0 ? next : undefined });
  };
  return (
    <>
      <div className="section-label"><Icon.subd /> {t('subd.title')}</div>
      <div className="field">
        <span>{t('subd.levels')}</span>
        <div className="chips compact" role="group">
          {[0, 1, 2, 3, 4].map((n) => (
            <button key={n} className={`chip ${sd.levels === n ? 'on' : ''}`} data-testid={`subd-${n}`} aria-pressed={sd.levels === n} onClick={() => set({ levels: n })}>{n === 0 ? t('subd.off') : n}</button>
          ))}
        </div>
      </div>
      {sd.levels > 0 && (
        <>
          <label className="check">
            <input type="checkbox" checked={sd.crease} onChange={(e) => set({ crease: e.target.checked })} data-testid="subd-crease" />
            {t('subd.crease')}
          </label>
          <CountField label={t('subd.rings')} testId="subd-rings" value={sd.rings ?? 0} onCommit={(r) => Number.isInteger(r) && r >= 0 && r <= 8 && set({ rings: r || undefined, moves: undefined })} />
          <p className="field-note">{t(kernel ? 'subd.kernelNote' : 'subd.cageNote')}</p>
          {sd.moves && (
            <button className="btn small" onClick={() => resetCage(pp.id)} data-testid="subd-cage-reset">
              {t('subd.cageReset', { n: Object.keys(sd.moves).length })}
            </button>
          )}
        </>
      )}
    </>
  );
}

const SECTION_KINDS: SectionKind[] = ['shs', 'rhs', 'chs', 'angle', 'flat', 'ipe', 'upe'];

/** Weldment: steel section, corner joints, turn of the section, cut list. */
function FrameOptions({ pp }: { pp: PushPullFeature }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => s.lang);
  const fr = pp.frame!;
  const set = (patch: Partial<typeof fr>) => editFeature(pp.id, { frame: { ...fr, ...patch } });
  const solid = rebuild(doc).solids.find((x) => x.id === pp.id);
  const rows = solid?.frame ? cutList([solid.frame], lang) : [];
  const num = (v: number, dp = 0) => (lang === 'de' ? v.toFixed(dp).replace('.', ',') : v.toFixed(dp));
  const total = rows.reduce((a, r) => a + r.mass * r.qty, 0);
  return (
    <>
      <label className="field">
        <span>{t('frame.section')}</span>
        <select data-testid="frame-section" value={fr.section} onChange={(e) => set({ section: e.target.value })}>
          {SECTION_KINDS.map((k) => (
            <optgroup key={k} label={t(`frame.kind.${k}` as MessageKey)}>
              {SECTIONS.filter((x) => x.kind === k).map((x) => (
                <option key={x.id} value={x.id}>{sectionLabel(x, lang)}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {solid?.frame && (
        <p className="field-note" data-testid="frame-norm">{t('frame.norm', { norm: solid.frame.def.norm, kgm: num(solid.frame.section.area * 7850, 2) })}</p>
      )}
      <div className="field">
        <span>{t('frame.corner')}</span>
        <div className="chips" role="group">
          {(['miter', 'butt'] as const).map((c) => (
            <button key={c} className={`chip ${(fr.corner ?? 'miter') === c ? 'on' : ''}`} data-testid={`frame-corner-${c}`} onClick={() => set({ corner: c === 'miter' ? undefined : c })}>{t(`frame.corner.${c}`)}</button>
          ))}
        </div>
      </div>
      <button className="btn small" data-testid="frame-roll" onClick={() => set({ roll: ((fr.roll ?? 0) + 90) % 360 || undefined })}>{t('frame.roll', { deg: fr.roll ?? 0 })}</button>
      <div className="field">
        <span>{t('frame.weld')}</span>
        <div className="chips" role="group">
          {[0, 3, 4, 5].map((a) => (
            <button
              key={a}
              className={`chip ${Math.round((fr.weld ?? 0) * 1000) === a ? 'on' : ''}`}
              data-testid={`frame-weld-${a}`}
              title={a ? t('frame.weldTip', { a }) : undefined}
              onClick={() => set(a ? { weld: a / 1000, corner: 'butt' } : { weld: undefined })}
            >
              {a ? `a${a}` : t('frame.weldOff')}
            </button>
          ))}
        </div>
      </div>
      {fr.weld ? (
        <p className="field-note" data-testid="frame-weld-length">
          {solid?.frame?.weldLength ? t('frame.weldLength', { m: num(solid.frame.weldLength, 2), a: num(fr.weld * 1000) }) : t('frame.weldNone')}
        </p>
      ) : null}
      {rows.length > 0 && (
        <div className="cut-list" data-testid="frame-cutlist">
          <div className="section-label">{t('frame.cutList')}</div>
          <table>
            <thead>
              <tr><th>{t('frame.qty')}</th><th>{t('frame.length')}</th><th>{t('frame.angles')}</th><th>kg</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} data-testid={`frame-cut-${i}`}>
                  <td>{r.qty}×</td>
                  <td>{num(r.length * 1000, 1)}</td>
                  <td>{r.angles.map((a) => `${num(a)}°`).join(' / ')}</td>
                  <td>{num(r.mass * r.qty, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="field-note" data-testid="frame-total">{t('frame.total', { kg: num(total, 2), section: rows[0].section })}</p>
        </div>
      )}
      <button className="btn small" data-testid="frame-csv" onClick={() => runCommand('cutList')}>{t('frame.csv')}</button>
    </>
  );
}

/** Sheet metal: thickness, inner bend radius, K-factor (DIN 6935 or own), side of the line, flat pattern. */
function SheetOptions({ pp }: { pp: PushPullFeature }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const sh = pp.sheet!;
  const set = (patch: Partial<typeof sh>) => editFeature(pp.id, { sheet: { ...sh, ...patch } });
  const solid = rebuild(doc).solids.find((x) => x.id === pp.id);
  return (
    <>
      <LengthField testId="sheet-thickness" label={t('sheet.thickness')} value={sh.thickness} onCommit={(v) => v > 0 && set({ thickness: v })} />
      <LengthField testId="sheet-radius" label={t('sheet.radius')} value={sh.radius} onCommit={(v) => v >= 0 && set({ radius: v })} />
      <label className="check">
        <input type="checkbox" data-testid="sheet-din" checked={sh.k === undefined} onChange={(e) => set({ k: e.target.checked ? undefined : Math.round(dinK(sh.radius, sh.thickness) * 100) / 100 })} />
        {t('sheet.din')}
      </label>
      {sh.k !== undefined && (
        <CountField label={t('sheet.k')} testId="sheet-k" value={sh.k} onCommit={(k) => (k > 0 && k <= 1 ? set({ k }) : toast(t('sheet.kRange'), 'error'))} />
      )}
      <button className="btn small" data-testid="sheet-flip" onClick={() => set({ flip: !sh.flip || undefined })}>{t('sheet.flip')}</button>
      <div className="section-label">{t('sheet.flanges')}</div>
      {(sh.flanges ?? []).map((fl, i) => {
        const patch = (p: Partial<typeof fl>) => set({ flanges: (sh.flanges ?? []).map((x, k) => (k === i ? { ...x, ...p } : x)) });
        return (
          <div key={i} className="flange-row" data-testid={`sheet-flange-${i}`}>
            <span className="flange-title">{t('sheet.flange.row', { n: fl.piece + 1, edge: t(fl.edge === 'top' ? 'sheet.flange.top' : 'sheet.flange.bottom') })}</span>
            <LengthField testId={`sheet-flange-length-${i}`} label={t('sheet.flange.length')} value={fl.length} onCommit={(v) => v > 0 && patch({ length: v })} />
            <div className="chips">
              <button className="chip" data-testid={`sheet-flange-flip-${i}`} onClick={() => patch({ flip: !fl.flip || undefined })}>{t('sheet.flange.flip')}</button>
              <button className="icon-btn ghost small" aria-label={t('history.delete')} title={t('history.delete')} data-testid={`sheet-flange-del-${i}`} onClick={() => set({ flanges: (sh.flanges ?? []).filter((_, k) => k !== i) })}><Icon.trash /></button>
            </div>
          </div>
        );
      })}
      <p className="field-note">{t('sheet.flange.hint')}</p>
      {solid?.sheet && (
        <p className="field-note" data-testid="sheet-flat">
          {t('sheet.flatInfo', { l: formatLength(solid.sheet.flatLength, unit, lang), h: formatLength(solid.y1 - solid.y0, unit, lang), n: solid.sheet.bends.length })}
        </p>
      )}
      <button className="btn small" data-testid="sheet-dxf" onClick={() => runCommand('flatPattern')}>{t('sheet.dxf')}</button>
    </>
  );
}

/** Extrude options like in SolidWorks: mid plane, draft angle, thin feature. */
function ExtrudeOptions({ pp }: { pp: PushPullFeature }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const idx = doc.features.findIndex((x) => x.id === pp.id);
  // bodies earlier in the history that the extrusion can run up to
  const bodies = doc.features.slice(0, idx).filter((x) => (x.type === 'pushpull' || x.type === 'import' || x.type === 'revolve' || x.type === 'loft' || x.type === 'sweep') && bodyIdOf(doc, x.id) === x.id);
  return (
    <>
      {bodies.length > 0 && (
        <label className="field">
          <span>{t('props.upTo')}</span>
          <select data-testid="prop-upto" value={pp.upTo ?? ''} onChange={(e) => editFeature(pp.id, { upTo: e.target.value || undefined })}>
            <option value="">{t('props.upTo.distance')}</option>
            {bodies.map((b) => (
              <option key={b.id} value={b.id}>{t('props.upTo.body', { name: b.name })}</option>
            ))}
          </select>
        </label>
      )}
      {pp.upTo && <p className="field-note">{t('props.upTo.note')}</p>}
      <label className="check">
        <input type="checkbox" checked={!!pp.midplane} onChange={(e) => editFeature(pp.id, { midplane: e.target.checked || undefined })} data-testid="prop-midplane" />
        {t('props.midplane')}
      </label>
      <CountField
        label={t('props.draft')}
        testId="prop-draft"
        value={pp.draft ?? 0}
        onCommit={(v) => (Math.abs(v) < 89 ? editFeature(pp.id, { draft: v || undefined }) : toast(t('props.draftRange'), 'error'))}
      />
      <LengthField testId="prop-thin" label={t('props.thin')} value={pp.thin ?? 0} onCommit={(v) => editFeature(pp.id, { thin: v > 0 ? v : undefined })} />
    </>
  );
}

function CountField({ value, onCommit, label, testId }: { value: number; onCommit: (v: number) => void; label?: string; testId?: string }) {
  const t = useT();
  const [v, setV] = useState(String(value));
  const [error, setError] = useState(false);
  useEffect(() => setV(String(value)), [value]);
  const commit = () => {
    const n = Number(v.replace(',', '.'));
    if (!Number.isFinite(n) || (!label && (!Number.isInteger(n) || n < 2 || n > 200))) {
      setError(true);
      return;
    }
    setError(false);
    if (n !== value) onCommit(n);
  };
  return (
    <label className="field">
      <span>{label ?? t('props.count')}</span>
      <input data-testid={testId ?? 'prop-count'} value={v} aria-invalid={error} inputMode="decimal" onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      {error && <em className="field-error">{t('props.invalidCount')}</em>}
    </label>
  );
}

function LengthField({
  label,
  value,
  onCommit,
  bind,
  testId,
}: {
  label: string;
  value: number;
  onCommit?: (v: number) => void;
  /** link the field to a feature parameter: formulas with variables stay live */
  bind?: { featureId: string; key: string };
  testId?: string;
}) {
  const t = useT();
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const doc = useStore((s) => s.doc);
  const [editing, setEditingState] = useState<string | null>(null);
  // the latest typed text: Enter can arrive before React re-renders after the last keystroke
  const editingRef = useRef<string | null>(null);
  const setEditing = (v: string | null) => {
    editingRef.current = v;
    setEditingState(v);
  };
  const [error, setError] = useState(false);
  const feature = bind ? findFeature(doc, bind.featureId) : undefined;
  const formula = bind && feature && 'params' in feature ? feature.params?.[bind.key]?.expr : undefined;
  const shown = editing ?? formatLength(value, unit, lang);
  const commit = () => {
    const editing = editingRef.current;
    if (editing === null) return;
    if (bind) {
      if (editing === (formula ?? formatLength(value, unit, lang))) {
        setEditing(null);
        return;
      }
      if (!editParam(bind.featureId, bind.key, editing)) {
        setError(true);
        return;
      }
      setError(false);
      setEditing(null);
      return;
    }
    const v = parseLength(editing, unit, evalVariables(doc).values);
    if (v === null) {
      setError(true);
      return;
    }
    setError(false);
    setEditing(null);
    if (Math.abs(v - value) > 1e-9) onCommit?.(v);
  };
  // arrow keys and dragging the label change the value in steps that fit the unit (Shift ×10, Alt ÷10)
  const step = (e: { shiftKey: boolean; altKey: boolean }) => (unit === 'mm' ? 0.001 : unit === 'cm' ? 0.01 : 0.1) * (e.shiftKey ? 10 : 1) * (e.altKey ? 0.1 : 1);
  const current = () => parseLength(editingRef.current ?? formatLength(value, unit, lang), unit, evalVariables(doc).values) ?? value;
  const nudge = (v: number) => setEditing(formatLength(Math.round(v * 1e6) / 1e6, unit, lang));
  const scrub = useRef<{ x: number; start: number } | null>(null);
  const scrubbed = useRef(false);
  return (
    <label className="field">
      <span
        className="scrub"
        title={t('field.scrub')}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          scrub.current = { x: e.clientX, start: value };
          scrubbed.current = false;
        }}
        onPointerMove={(e) => {
          const sc = scrub.current;
          if (!sc) return;
          const n = Math.round((e.clientX - sc.x) / 4);
          if (n !== 0) scrubbed.current = true;
          if (n !== 0 || editingRef.current !== null) nudge(Math.max(sc.start > 0 ? step(e) : -Infinity, sc.start + n * step(e)));
        }}
        onPointerUp={() => {
          if (!scrub.current) return;
          scrub.current = null;
          if (editingRef.current !== null) commit();
        }}
        onClick={(e) => {
          // a drag is not a click into the field
          if (scrubbed.current) e.preventDefault();
          scrubbed.current = false;
        }}
      >
        {label}
      </span>
      <input
        data-testid={testId}
        value={shown}
        aria-invalid={error}
        className={formula ? 'has-formula' : undefined}
        onFocus={(e) => {
          setEditing(formula ?? formatLength(value, unit, lang));
          // select() would take the focus back when the field was left before the next frame
          requestAnimationFrame(() => document.activeElement === e.target && e.target.select());
        }}
        onChange={(e) => setEditing(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setEditing(null);
            setError(false);
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const v = current() + (e.key === 'ArrowUp' ? 1 : -1) * step(e);
            nudge(value > 0 ? Math.max(step(e), v) : v);
          }
        }}
      />
      {formula && editing === null && <em className="field-formula" data-testid={testId ? `${testId}-formula` : undefined}>ƒ {formula}</em>}
      {error && <em className="field-error">{t('props.invalid')}</em>}
    </label>
  );
}

function NameField({ feature }: { feature: Feature }) {
  const t = useT();
  const [v, setV] = useState(feature.name);
  useEffect(() => setV(feature.name), [feature.name]);
  const simple = useStore((s) => s.level === 'simple');
  if (simple) return null;
  return (
    <label className="field">
      <span>{t('props.name')}</span>
      <input
        value={v}
        data-testid="prop-name"
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v.trim() && v !== feature.name && editFeature(feature.id, { name: v.trim() })}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    </label>
  );
}

/**
 * Selection filter, shown while selecting once there are bodies: whole bodies, or single faces, edges or
 * corners of them (the way SolidWorks/Fusion users expect to click into a body).
 */
export function SelectBar() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const filter = useStore((s) => s.pickFilter);
  const draft = useStore((s) => !!s.draft);
  const photo = useStore((s) => !!s.photo);
  const edgePick = useStore((s) => !!s.edgePick);
  const doc = useStore((s) => s.doc);
  const hasBody = useMemo(() => rebuild(doc).solids.length > 0, [doc]);
  const simple = useStore((s) => s.level === 'simple');
  if (tool !== 'select' || draft || photo || edgePick || !hasBody || (simple && filter === 'body')) return null;
  return (
    <div className="plane-bar floating" role="group" aria-label={t('pick.label')} data-testid="select-bar">
      <span>{t('pick.label')}</span>
      {(['body', 'face', 'edge', 'vertex'] as PickFilter[]).map((k) => (
        <button key={k} className={`chip ${filter === k ? 'on' : ''}`} aria-pressed={filter === k} data-testid={`pick-${k}`} title={t(`pick.${k}.title` as MessageKey)} onClick={() => setPickFilter(k)}>
          {t(`pick.${k}` as MessageKey)}
        </button>
      ))}
    </div>
  );
}

const DIRS: [string, [number, number, number]][] = [
  ['dir.up', [0, 1, 0]],
  ['dir.down', [0, -1, 0]],
  ['dir.front', [0, 0, 1]],
  ['dir.back', [0, 0, -1]],
  ['dir.right', [1, 0, 0]],
  ['dir.left', [-1, 0, 0]],
];

/** What was picked with the selection filter: sizes, the distance between two, and what to do with it. */
/** Is this body a sheet-metal part (push/pull with sheet options)? */
function isSheetBody(doc: import('../core/model').FormaDocument, id: string): boolean {
  return doc.features.some((f) => f.id === id && f.type === 'pushpull' && !!f.sheet);
}

function SubSelPanel({ items }: { items: SubElement[] }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const fmt = (v: number) => formatLength(v, unit, lang);
  if (items.length === 2) {
    const d = distanceBetween(items[0], items[1]);
    return (
      <aside className="panel right floating" data-testid="subsel-panel">
        <h2>{t('sub.two')}</h2>
        <p className="muted small">{items.map((x) => t(`sub.${x.kind}` as MessageKey)).join(' · ')}</p>
        <dl className="readonly">
          <dt>{d.parallel ? t('sub.parallel') : d.centers ? t('sub.centers') : t('sub.distance')}</dt>
          <dd data-testid="sub-distance">{fmt(d.distance)}</dd>
          {d.delta && (
            <>
              <dt>ΔX</dt>
              <dd>{fmt(Math.abs(d.delta[0]))}</dd>
              <dt>ΔY</dt>
              <dd>{fmt(Math.abs(d.delta[2]))}</dd>
              <dt>ΔZ</dt>
              <dd>{fmt(Math.abs(d.delta[1]))}</dd>
            </>
          )}
        </dl>
      </aside>
    );
  }
  const el = items[0];
  const facing = el.normal ? DIRS.find(([, v]) => v[0] * el.normal![0] + v[1] * el.normal![1] + v[2] * el.normal![2] > 0.999)?.[0] ?? 'dir.slanted' : null;
  return (
    <aside className="panel right floating" data-testid="subsel-panel">
      <h2>{t(`sub.${el.kind}` as MessageKey)}</h2>
      <dl className="readonly">
        {el.kind === 'face' && (
          <>
            <dt>{t('sub.area')}</dt>
            <dd data-testid="sub-area">{formatArea(el.area ?? 0, unit, lang)}</dd>
            <dt>{t('sub.kind')}</dt>
            <dd>{el.normal ? t('sub.flat') : t('sub.curved')}</dd>
            {facing && (
              <>
                <dt>{t('sub.facing')}</dt>
                <dd>{t(facing as MessageKey)}</dd>
              </>
            )}
          </>
        )}
        {el.kind === 'edge' && (
          <>
            <dt>{t('sub.length')}</dt>
            <dd data-testid="sub-length">{fmt(el.length ?? 0)}</dd>
            {el.radius && (
              <>
                <dt>{t('sub.radius')}</dt>
                <dd data-testid="sub-radius">{fmt(el.radius)}</dd>
                <dt>{t('sub.diameter')}</dt>
                <dd>{fmt(el.radius * 2)}</dd>
              </>
            )}
          </>
        )}
        {el.kind === 'vertex' && el.pts && (
          <>
            <dt>X</dt>
            <dd data-testid="sub-x">{fmt(el.pts[0])}</dd>
            <dt>Y</dt>
            <dd data-testid="sub-y">{fmt(el.pts[2])}</dd>
            <dt>Z</dt>
            <dd data-testid="sub-z">{fmt(el.pts[1])}</dd>
          </>
        )}
      </dl>
      <div className="chips">
        {el.kind === 'face' && (
          <>
            <button className="chip" data-testid="sub-draw" disabled={!el.normal} onClick={() => runCommand('sketch')}>{t('cmd.sketch')}</button>
            <button className="chip" data-testid="sub-pushpull" onClick={() => runCommand('tool.pushpull')}>{t('sub.pushpull')}</button>
            {el.normal && <button className="chip" data-testid="sub-moveface" onClick={() => moveFacePicked()}><Icon.pushpull /> {t('sub.moveFace')}</button>}
            {el.normal && <button className="chip" data-testid="sub-split" onClick={() => addSplit()}><Icon.split /> {t('sub.split')}</button>}
            {el.normal && Math.abs(el.normal[1]) > 0.999 && <button className="chip" data-testid="sub-convert" onClick={() => runCommand('convertEntities')} title={t('cmd.convertEntities')}>{t('sub.convert')}</button>}
          </>
        )}
        {el.kind === 'edge' && (
          <>
            <button className="chip" data-testid="sub-fillet" onClick={() => filletPickedEdge('round')}>{t('sub.fillet')}</button>
            <button className="chip" data-testid="sub-chamfer" onClick={() => filletPickedEdge('chamfer')}>{t('sub.chamfer')}</button>
            <button className="chip" data-testid="sub-convert" onClick={() => runCommand('convertEntities')} title={t('cmd.convertEntities')}>{t('sub.convert')}</button>
            {isSheetBody(doc, el.body) && <button className="chip" data-testid="sub-flange" onClick={() => runCommand('sheetFlange')}>{t('cmd.sheetFlange')}</button>}
          </>
        )}
        <button className="chip" data-testid="sub-measure" onClick={() => runCommand('tool.measure')}>{t('sub.measure')}</button>
      </div>
      {el.kind === 'face' && <ThreadSection key={`t${el.body}:${(el.center ?? []).map((v) => v.toFixed(5)).join(',')}:${el.area ?? 0}`} face={el} />}
      {el.kind === 'face' && <PmiSection key={`${el.body}:${(el.center ?? []).map((v) => v.toFixed(5)).join(',')}:${el.area ?? 0}`} face={el} />}
      <p className="muted small">{t('sub.more')}</p>
    </aside>
  );
}

/** External thread on a picked shaft face: size from the diameter, start at the free end, cosmetic or real. */
function ThreadSection({ face }: { face: SubElement }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => (s.lang === 'en' ? 'en' : 'de'));
  const anchor = useMemo(() => faceAnchor(face), [face]);
  const cyl = anchor?.cyl && !anchor.cyl.hole ? anchor.cyl : null;
  const dMm = cyl ? nominal(cyl.radius) : 0;
  const [size, setSize] = useState(() => threadSizeFor(dMm) ?? '');
  const [len, setLen] = useState<number | null>(null);
  const [modelled, setModelled] = useState(false);
  const [flip, setFlip] = useState(false);
  if (!cyl) return null;
  const solid = rebuild(doc).solids.find((x) => x.id === face.body);
  const base = face.body.replace(/~\d+$/, '');
  // the free end: farther from the middle of the body (a bolt's tip, not its head)
  const box = solid ? solidBox(solid) : null;
  const mid: [number, number, number] = box ? [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2] : cyl.center;
  const midW = solid?.place ? toWorld(solid.place, mid, [0, 1, 0]).p : mid;
  const auto = threadEnds(face.tris ?? [], cyl, midW);
  const ends = flip ? { start: [0, 1, 2].map((i) => auto.start[i] + auto.dir[i] * auto.length) as [number, number, number], dir: auto.dir.map((v) => -v) as [number, number, number], length: auto.length } : auto;
  const length = len ?? ends.length;
  const own = (doc.threads ?? []).filter((x) => x.body === base);
  const add = () => {
    if (!size) return;
    const local = toBody(solid?.place, ends.start, ends.dir);
    addThread({ body: base, size, start: local.p, dir: local.n, length: Math.min(length, ends.length), ...(modelled ? { modelled: true } : {}) });
  };
  return (
    <div className="pmi-section" data-testid="thread-section">
      <div className="section-label">{t('thread.title')}</div>
      <label className="field">
        <span>{t('thread.size')}</span>
        <select value={size} onChange={(e) => setSize(e.target.value)} data-testid="thread-size">
          {!threadSizeFor(dMm) && <option value="">{t('thread.noFit', { d: String(dMm).replace('.', lang === 'de' ? ',' : '.') })}</option>}
          {THREAD_SIZES.map((x) => <option key={x} value={x}>{x} × {String(METRIC_COARSE[x]).replace('.', lang === 'de' ? ',' : '.')}</option>)}
        </select>
      </label>
      <LengthInline label={t('thread.length')} value={length} onChange={(v) => setLen(Math.max(0.0005, Math.min(v, ends.length)))} testId="thread-length" unit={unit} lang={lang} />
      <label className="check" title={t('thread.modelled.title')}>
        <input type="checkbox" checked={modelled} onChange={(e) => setModelled(e.target.checked)} data-testid="thread-modelled" /> {t('thread.modelled')}
      </label>
      <div className="chips">
        <button className="chip" onClick={() => setFlip(!flip)} aria-pressed={flip} title={t('thread.flip.title')} data-testid="thread-flip">{t('thread.flip')}</button>
        <button className="chip on" disabled={!size} onClick={add} data-testid="thread-add">{t('thread.add')}</button>
      </div>
      {own.length > 0 && (
        <ul className="pmi-list" data-testid="thread-list">
          {own.map((x) => (
            <li key={x.id}>
              <span className="pmi-tag">{x.size} × {formatLength(x.length, unit, lang)}</span>
              <span className="row-actions">
                <label className="check small" title={t('thread.modelled.title')}>
                  <input type="checkbox" checked={!!x.modelled} onChange={(e) => updateThread(x.id, { modelled: e.target.checked || undefined })} data-testid={`thread-real-${x.id}`} /> {t('thread.real')}
                </label>
                <button className="icon-btn ghost small" onClick={() => removeThread(x.id)} title={t('history.delete')} aria-label={t('history.delete')} data-testid={`thread-del-${x.id}`}><Icon.trash /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Small length field: shows the value in the display unit, takes typed numbers in that unit. */
function LengthInline({ label, value, onChange, testId, unit, lang }: { label: string; value: number; onChange: (v: number) => void; testId: string; unit: ReturnType<typeof getState>['displayUnit']; lang: 'de' | 'en' }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="field">
      <span>{label}</span>
      <input
        inputMode="decimal"
        value={text ?? formatLength(value, unit, lang)}
        onFocus={(e) => { setText(formatLength(value, unit, lang)); e.target.select(); }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = text === null ? null : parseLength(text, unit);
          setText(null);
          if (v !== null && v > 0) onChange(v);
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        data-testid={testId}
      />
    </label>
  );
}

/** Tolerances on a picked face (model-based definition): fit on round faces, geometric tolerance, datum, surface. */
function PmiSection({ face }: { face: SubElement }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => (s.lang === 'en' ? 'en' : 'de'));
  const anchor = useMemo(() => faceAnchor(face), [face]);
  const cyl = anchor?.cyl ?? null;
  const d = cyl ? nominal(cyl.radius) : 0;
  const [kind, setKind] = useState<PmiKind>(cyl ? 'fit' : 'gdt');
  const [fit, setFit] = useState<string>('');
  const syms = GDT_SYMS.filter((x) => cyl || (!GDT_ROUND.includes(x) && x !== 'position'));
  const [sym, setSym] = useState<GdtSym>(cyl ? 'cylindricity' : 'flatness');
  const [value, setValue] = useState('0,05');
  const letters = datumLetters(doc);
  const [datum, setDatum] = useState('');
  const [ra, setRa] = useState(1.6);
  if (!anchor) return null;
  const solid = rebuild(doc).solids.find((x) => x.id === face.body);
  const base = face.body.replace(/~\d+$/, '');
  const local = toBody(solid?.place, anchor.p, anchor.n);
  const cylLocal = cyl ? (() => { const c = toBody(solid?.place, cyl.center, cyl.axis); return { d, axis: c.n, c: c.p, hole: cyl.hole }; })() : undefined;
  const fits = fitsFor(cyl?.hole ?? true);
  const curFit = (fits as string[]).includes(fit) ? (fit as Fit) : fits[0];
  const dev = cyl ? fitDeviations(curFit, d) : null;
  const needs = GDT_NEEDS_DATUM.includes(sym);
  const num = Number(value.replace(',', '.'));
  const ok = kind !== 'gdt' || (num > 0 && (!needs || !!datum));
  const add = () => {
    const at = { body: base, p: local.p, n: local.n };
    if (kind === 'fit' && cylLocal) addPmi({ ...at, kind: 'fit', fit: curFit, cyl: cylLocal });
    else if (kind === 'gdt') addPmi({ ...at, kind: 'gdt', sym, value: num, ...(datum && needs ? { datum } : {}), ...(cylLocal ? { cyl: cylLocal } : {}) });
    else if (kind === 'datum') addPmi({ ...at, kind: 'datum', letter: nextDatum(doc) });
    else if (kind === 'surface') addPmi({ ...at, kind: 'surface', ra });
  };
  const onBody = (doc.pmi ?? []).filter((n) => n.body === base);
  return (
    <div className="pmi-section" data-testid="pmi-section">
      <div className="section-label">{t('pmi.title')}</div>
      {cyl && <p className="small" data-testid="pmi-cyl">{t(cyl.hole ? 'pmi.bore' : 'pmi.shaft', { d: String(d).replace('.', lang === 'de' ? ',' : '.') })}</p>}
      <div className="chips" role="group" aria-label={t('pmi.title')}>
        {(['fit', 'gdt', 'datum', 'surface'] as const).filter((k) => k !== 'fit' || cyl).map((k) => (
          <button key={k} className={`chip ${kind === k ? 'on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`pmi-kind-${k}`}>{t(`pmi.kind.${k}`)}</button>
        ))}
      </div>
      {kind === 'fit' && cyl && (
        <label className="field">
          <span>{t('props.fit')}</span>
          <select value={curFit} onChange={(e) => setFit(e.target.value)} data-testid="pmi-fit">
            {fits.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
      )}
      {kind === 'fit' && dev && <p className="field-note" data-testid="pmi-fit-note">{t('props.fit.note', { up: deviationText(dev.upper, lang), low: deviationText(dev.lower, lang) })}</p>}
      {kind === 'gdt' && (
        <>
          <label className="field">
            <span>{t('pmi.sym')}</span>
            <select value={syms.includes(sym) ? sym : syms[0]} onChange={(e) => setSym(e.target.value as GdtSym)} data-testid="pmi-sym">
              {syms.map((x) => <option key={x} value={x}>{GDT_CHARS[x]} {t(`gdt.${x}` as MessageKey)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t('pmi.value')}</span>
            <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} data-testid="pmi-value" />
          </label>
          {needs && (
            <label className="field">
              <span>{t('pmi.datum')}</span>
              <select value={datum} onChange={(e) => setDatum(e.target.value)} data-testid="pmi-datum">
                <option value="">{letters.length ? '–' : t('pmi.noDatum')}</option>
                {letters.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
          )}
        </>
      )}
      {kind === 'datum' && <p className="small">{t('pmi.datumNext', { l: nextDatum(doc) })}</p>}
      {kind === 'surface' && (
        <label className="field">
          <span>Ra (µm)</span>
          <select value={ra} onChange={(e) => setRa(Number(e.target.value))} data-testid="pmi-ra">
            {PMI_RA.map((v) => <option key={v} value={v}>{String(v).replace('.', lang === 'de' ? ',' : '.')}</option>)}
          </select>
        </label>
      )}
      <div className="chips">
        <button className="chip on" disabled={!ok} onClick={add} data-testid="pmi-add">{t('pmi.add')}</button>
      </div>
      {onBody.length > 0 && (
        <ul className="pmi-list" data-testid="pmi-list">
          {onBody.map((n) => (
            <li key={n.id}>
              <span className={`pmi-tag ${n.kind}`}>{pmiText(n, lang)}</span>
              <button className="icon-btn ghost small" onClick={() => removePmi(n.id)} title={t('history.delete')} aria-label={t('history.delete')} data-testid={`pmi-del-${n.id}`}><Icon.trash /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One-click repair under a broken history step. */
function FixButton({ featureId, code, index }: { featureId: string; code: string; index: number }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const fix = fixFor(doc, featureId, code);
  return (
    <button
      className="fix-btn"
      data-testid={`fix-${index}`}
      onClick={(e) => {
        e.stopPropagation();
        applyFix(featureId, code);
      }}
    >
      {t(fix.key, { v: fix.length !== undefined ? formatLength(fix.length, unit, lang) : '', n: fix.count ?? '' })}
    </button>
  );
}

/** Properties of a placed standard part: size and choices can be changed afterwards, like the Toolbox in SolidWorks. */
/** Calculator tab for a standard part: screws → bolted joint, deep groove ball bearings → life. */
function calcFor(cat: string, item: string, size: string): ['bolt' | 'bearing', { bolt?: string; bearing?: string }] | null {
  if (cat === 'screws' && THREAD_SIZES.includes(size)) return ['bolt', { bolt: size }];
  if (item.startsWith('iso15-') && BEARINGS.some((b) => b.code === size)) return ['bearing', { bearing: size }];
  return null;
}

function StdPartPanel({ part }: { part: Part }) {
  const t = useT();
  const lang = useStore((s) => (s.lang === 'en' ? 'en' : 'de'));
  const std = part.std!;
  const item = tbItem(std.item);
  if (!item) return null;
  const p = tbParams(item, std.size, std.params ?? {});
  return (
    <aside className="panel right floating" data-testid="std-props">
      <h2>{t('std.part')}</h2>
      <label className="field">
        <span>{t('props.name')}</span>
        <input defaultValue={part.name} key={part.name} onBlur={(e) => e.target.value.trim() && e.target.value !== part.name && updatePart(part.id, { name: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} data-testid="std-prop-name" />
      </label>
      <p className="muted small"><span className="tb-std">{item.std}</span> {lang === 'en' ? item.en : item.de}</p>
      <label className="field">
        <span>{t('std.size')}</span>
        <select value={std.size} onChange={(e) => changeStdPart(part.id, e.target.value, {})} data-testid="std-prop-size">
          {item.sizes.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </label>
      {(item.params ?? []).map((q) => (
        <label className="field" key={q.key}>
          <span>{lang === 'en' ? q.en : q.de}</span>
          <select value={p[q.key]} onChange={(e) => changeStdPart(part.id, std.size, { ...p, [q.key]: Number(e.target.value) })} data-testid={`std-prop-${q.key}`}>
            {q.values(std.size).map((v) => <option key={v} value={v}>{v}{q.unit ? ` ${q.unit}` : ''}</option>)}
          </select>
        </label>
      ))}
      <label className="field">
        <span>{t('std.qty')}</span>
        <input type="number" min={1} max={999} step={1} defaultValue={part.qty ?? 1} key={`q${part.qty ?? 1}`} onBlur={(e) => { const n = Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 1))); if (n !== (part.qty ?? 1)) updatePart(part.id, { qty: n > 1 ? n : undefined }); }} data-testid="std-prop-qty" />
      </label>
      <p className="small" data-testid="std-prop-dims">{tbDims(item, std.size, p, lang)}</p>
      {item.note && <p className="muted small">{lang === 'en' ? item.note.en : item.note.de}</p>}
      <div className="chips">
        <button className="chip" onClick={() => std.features[0] && select(std.features[0])} data-testid="std-prop-steps">{t('std.editSteps')}</button>
        {calcFor(item.cat, item.id, std.size) && (
          <button className="chip" onClick={() => openCalc(...calcFor(item.cat, item.id, std.size)!)} data-testid="std-prop-calc">{t('std.calc')}</button>
        )}
        <button className="chip" onClick={() => deleteStdPart(part.id)} data-testid="std-prop-delete"><Icon.trash /> {t('history.delete')}</button>
      </div>
    </aside>
  );
}

export function PropertiesPanel() {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  const subSel = useStore((s) => s.subSel);
  const quickOpen = useStore((s) => s.quick?.kind === 'hole' && s.selection[0] === s.quick.featureId);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const measuring = useStore((s) => s.tool === 'measure');
  if (measuring) return null;
  if (subSel.length) return <SubSelPanel items={subSel} />;
  if (!selection.length) return null;
  // a standard part from the library: its own card (size, choices, main dimensions) instead of the single steps
  const stdPart = (doc.parts ?? []).find((p) => p.std && selection.every((id) => p.bodies.includes(id)));
  if (stdPart) return <StdPartPanel part={stdPart} />;
  if (selection.length > 1)
    return (
      <aside className="panel right floating">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <p className="muted">{t('props.multi', { n: selection.length })}</p>
        {new Set(selection.map((id) => bodyIdOf(doc, id)).filter(Boolean)).size >= 2 && (
          <>
            <div className="section-label">{t('props.combine')}</div>
            <div className="chips">
              {(['union', 'subtract', 'intersect'] as const).map((op) => (
                <button key={op} className="chip" data-testid={`combine-${op}`} onClick={() => combineBodies(op)}>{t(`op.${op}`)}</button>
              ))}
            </div>
            <p className="muted small">{t('props.combineHint')}</p>
          </>
        )}
        {(() => {
          // two profiles plus at most one guide curve (open line on a vertical plane)
          const sks = selection.map((id) => findFeature(doc, id)).filter((x) => isSketch(x) && !pushPullFor(doc, x!.id));
          const guides = sks.filter((x) => x?.type === 'polyline' && !x.closed && x.face && !x.face.tilt);
          return sks.length === 3 && guides.length === 1 && sks.length === selection.length;
        })() && (
          <div className="chips">
            <button className="chip" data-testid="make-loft" onClick={() => addLoft()}><Icon.loft /> {t('props.makeLoftGuided')}</button>
          </div>
        )}
        {selection.filter((id) => isSketch(findFeature(doc, id)) && !pushPullFor(doc, id)).length === 2 && (
          <div className="chips">
            <button className="chip" data-testid="make-loft" onClick={() => addLoft()}><Icon.loft /> {t('props.makeLoft')}</button>
            <button className="chip" data-testid="make-sweep" onClick={() => addSweep()}><Icon.sweep /> {t('props.makeSweep')}</button>
            {selection.every((id) => { const x = findFeature(doc, id); return x?.type === 'polyline' && !x.closed; }) && <button className="chip" data-testid="make-surface" onClick={() => addLoft()}><Icon.loft /> {t('cmd.surface')}</button>}
          </div>
        )}
        {selection.some((id) => findFeature(doc, id)?.type === 'polyline' && !pushPullFor(doc, id)) && selection.some((id) => bodyIdOf(doc, id)) && (
          <>
            <div className="section-label">{t('props.pathPattern')}</div>
            <div className="chips">
              <button className="chip" data-testid="make-point-pattern" onClick={() => addPathPattern('points')}><Icon.pattern /> {t('pattern.points')}</button>
              <button className="chip" data-testid="make-curve-pattern" onClick={() => addPathPattern('curve')}><Icon.pattern /> {t('pattern.curve')}</button>
            </div>
          </>
        )}
      </aside>
    );
  const f = findFeature(doc, selection[0]);
  if (!f) return null;
  const fmt = (v: number) => formatLength(v, unit, lang);
  if (f.type === 'boolean')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <div className="field">
          <span>{t('props.op')}</span>
          <div className="chips" role="group">
            {(['union', 'subtract', 'intersect'] as const).map((op) => (
              <button key={op} className={`chip ${f.op === op ? 'on' : ''}`} data-testid={`op-${op}`} onClick={() => editFeature(f.id, { op, name: f.name.replace(t(`feature.boolean.${f.op}`), t(`feature.boolean.${op}`)) })}>{t(`op.${op}`)}</button>
            ))}
          </div>
        </div>
      </aside>
    );
  if (f.type === 'wall')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <LengthField testId="prop-thickness" label={t('props.thickness')} value={f.thickness} bind={{ featureId: f.id, key: 'thickness' }} />
        <LengthField testId="prop-wall-height" label={t('props.wallHeight')} value={f.height} bind={{ featureId: f.id, key: 'height' }} />
        <LengthField testId="prop-elevation" label={t('props.elevation')} value={f.elevation ?? 0} bind={{ featureId: f.id, key: 'elevation' }} />
        <div className="field">
          <span>{t('props.justify')}</span>
          <div className="chips" role="group">
            {(['left', 'center', 'right'] as const).map((j) => (
              <button key={j} className={`chip ${f.justify === j ? 'on' : ''}`} data-testid={`justify-${j}`} onClick={() => editFeature(f.id, { justify: j })}>{t(`justify.${j}`)}</button>
            ))}
          </div>
        </div>
        <dl className="readonly">
          <dt>{t('props.length')}</dt>
          <dd>{fmt(polylineLength(f.points, f.closed, f.bulges))}</dd>
        </dl>
        <MaterialPicker key={f.id} featureId={f.id} value={f.material} />
        <div className="chips">
          <button className="chip" data-testid="wall-add-door" onClick={() => setTool('door')}><Icon.door /> {t('tool.door')}</button>
          <button className="chip" data-testid="wall-add-window" onClick={() => setTool('window')}><Icon.window /> {t('tool.window')}</button>
          {f.closed && (
            <>
              <button className="chip" data-testid="wall-add-floor" onClick={() => addSlab('floor')}><Icon.slab /> {t('props.makeFloor')}</button>
              <button className="chip" data-testid="wall-add-ceiling" onClick={() => addSlab('ceiling')}><Icon.slab /> {t('props.makeCeiling')}</button>
              <button className="chip" data-testid="wall-add-roof" onClick={() => addRoof('gable')}><Icon.roof /> {t('props.makeRoof')}</button>
            </>
          )}
        </div>
      </aside>
    );
  if (f.type === 'slab')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <LengthField testId="prop-thickness" label={t('props.slabThickness')} value={f.thickness} bind={{ featureId: f.id, key: 'thickness' }} />
        <MaterialPicker key={f.id} featureId={f.id} value={f.material} />
        <div className="field">
          <span>{t('props.slabKind')}</span>
          <div className="chips" role="group">
            {(['floor', 'ceiling'] as const).map((k) => (
              <button key={k} className={`chip ${f.kind === k ? 'on' : ''}`} data-testid={`slab-${k}`} onClick={() => editFeature(f.id, { kind: k, name: f.name.replace(t(`feature.slab.${f.kind}`), t(`feature.slab.${k}`)) })}>{t(`feature.slab.${k}`)}</button>
            ))}
          </div>
        </div>
      </aside>
    );
  if (f.type === 'revolve' || f.type === 'loft' || f.type === 'sweep')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        {f.type === 'loft' && f.thickness !== undefined && <LengthField testId="prop-surface-thickness" label={t('props.thickness')} value={f.thickness} bind={{ featureId: f.id, key: 'thickness' }} />}
        {f.type === 'loft' && f.thickness === undefined && (
          <label className="field">
            <span>{t('props.loftGuide')}</span>
            <select data-testid="loft-guide" value={f.guide ?? ''} onChange={(e) => editFeature(f.id, { guide: e.target.value || undefined })}>
              <option value="">{t('props.loftGuide.none')}</option>
              {doc.features.filter((x) => x.type === 'polyline' && !x.closed && x.face && !x.face.tilt).map((x) => (
                <option key={x.id} value={x.id}>{x.name}</option>
              ))}
            </select>
          </label>
        )}
        {f.type === 'revolve' && <CountField label={t('props.revolveAngle')} testId="prop-angle" value={f.angle} onCommit={(angle) => angle > 0 && angle <= 360 && editFeature(f.id, { angle })} />}
        {f.type === 'revolve' && (
          <>
            <div className="field">
              <span>{t('props.revolveAxis')}</span>
              <div className="chips" role="group">
                {(['left', 'right', 'top', 'bottom'] as const).map((e) => (
                  <button key={e} className={`chip ${(f.axisEdge ?? 'left') === e ? 'on' : ''}`} data-testid={`revolve-${e}`} onClick={() => editFeature(f.id, { axisEdge: e })}>{t(`revolve.edge.${e}`)}</button>
                ))}
              </div>
            </div>
            <LengthField testId="prop-axis-gap" label={t('props.revolveGap')} value={f.axisGap ?? 0} bind={{ featureId: f.id, key: 'axisGap' }} />
          </>
        )}
        {f.type === 'sweep' && (
          <>
            <CountField label={t('props.twist')} testId="prop-twist" value={f.twist ?? 0} onCommit={(twist) => Number.isFinite(twist) && Math.abs(twist) <= 3600 && editFeature(f.id, { twist: twist || undefined })} />
            <CountField label={t('props.endScale')} testId="prop-end-scale" value={Math.round((f.scale ?? 1) * 100)} onCommit={(v) => v > 0 && v <= 1000 && editFeature(f.id, { scale: v === 100 ? undefined : v / 100 })} />
          </>
        )}
        <p className="field-note">{t(f.type === 'revolve' ? 'props.revolveNote' : f.type === 'sweep' ? 'props.sweepNote' : 'props.loftNote')}</p>
        <MaterialPicker key={f.id} featureId={f.id} value={f.material} />
        <div className="chips">
          <button className="chip" data-testid="make-fillet" onClick={() => addFillet('round')}><Icon.fillet /> {t('props.makeFillet')}</button>
          <button className="chip" data-testid="make-shell" onClick={() => addShell()}><Icon.shell /> {t('props.makeShell')}</button>
          <button className="chip" data-testid="make-mirror" onClick={() => addPattern('mirror')}><Icon.mirror /> {t('props.makeMirror')}</button>
          <button className="chip" data-testid="make-linear" onClick={() => addPattern('linear')}><Icon.pattern /> {t('props.makeLinear')}</button>
          <button className="chip" data-testid="make-circular" onClick={() => addPattern('circular')}><Icon.circular /> {t('props.makeCircular')}</button>
        </div>
      </aside>
    );
  if (f.type === 'roof')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <div className="field">
          <span>{t('props.roofKind')}</span>
          <div className="chips" role="group">
            {(['flat', 'shed', 'gable'] as const).map((k) => (
              <button key={k} className={`chip ${f.kind === k ? 'on' : ''}`} data-testid={`roof-${k}`} onClick={() => editFeature(f.id, { kind: k, ...(k === 'shed' && f.pitch === 35 ? { pitch: 15 } : k === 'gable' && f.pitch === 15 ? { pitch: 35 } : {}) })}>{t(`roof.${k}`)}</button>
            ))}
          </div>
        </div>
        {f.kind !== 'flat' && <CountField label={t('props.pitch')} testId="prop-pitch" value={f.pitch} onCommit={(pitch) => editFeature(f.id, { pitch })} />}
        <LengthField testId="prop-overhang" label={t('props.overhang')} value={f.overhang} bind={{ featureId: f.id, key: 'overhang' }} />
        <LengthField testId="prop-thickness" label={t('props.roofThickness')} value={f.thickness} bind={{ featureId: f.id, key: 'thickness' }} />
        {f.kind !== 'flat' && (
          <div className="field">
            <span>{t('props.ridge')}</span>
            <div className="chips" role="group">
              {(['x', 'y'] as const).map((r) => (
                <button key={r} className={`chip ${f.ridge === r ? 'on' : ''}`} data-testid={`ridge-${r}`} onClick={() => editFeature(f.id, { ridge: r })}>{t(`ridge.${r}`)}</button>
              ))}
            </div>
          </div>
        )}
        <MaterialPicker key={f.id} featureId={f.id} value={f.material} />
        {f.kind !== 'flat' && (
          <div className="chips">
            <button className="chip" data-testid="add-dormer" onClick={() => addDormer()}><Icon.roof /> {t('props.addDormer')}</button>
          </div>
        )}
      </aside>
    );
  if (f.type === 'dormer') {
    const host = findFeature(doc, f.target);
    const sides = host?.type === 'roof' ? dormerSides(host) : [];
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <div className="field">
          <span>{t('props.dormerKind')}</span>
          <div className="chips" role="group">
            {(['shed', 'gable', 'hip', 'flat'] as const).map((k) => (
              <button key={k} className={`chip ${f.kind === k ? 'on' : ''}`} data-testid={`dormer-${k}`} onClick={() => editFeature(f.id, { kind: k, ...((k === 'gable' || k === 'hip') && f.pitch < 25 ? { pitch: 40 } : k === 'shed' && f.pitch >= 25 ? { pitch: 12 } : {}) })}>{t(`dormer.kind.${k}`)}</button>
            ))}
          </div>
        </div>
        {sides.length > 1 && (
          <div className="field">
            <span>{t('dormer.side')}</span>
            <div className="chips" role="group">
              {sides.map((sd) => (
                <button key={sd} className={`chip ${f.side === sd ? 'on' : ''}`} data-testid={`dormer-side-${sd}`} onClick={() => editFeature(f.id, { side: sd })}>{t(`roiguard.side.${sd}`)}</button>
              ))}
            </div>
          </div>
        )}
        <LengthField testId="dormer-offset" label={t('dormer.offset')} value={f.offset} bind={{ featureId: f.id, key: 'offset' }} />
        <LengthField testId="dormer-width" label={t('dormer.width')} value={f.width} bind={{ featureId: f.id, key: 'width' }} />
        <LengthField testId="dormer-height" label={t('dormer.height')} value={f.height} bind={{ featureId: f.id, key: 'height' }} />
        <LengthField testId="dormer-setback" label={t('dormer.setback')} value={f.setback} bind={{ featureId: f.id, key: 'setback' }} />
        {f.kind !== 'flat' && <CountField label={t('dormer.pitch')} testId="dormer-pitch" value={f.pitch} onCommit={(pitch) => pitch >= 0 && pitch < 80 && editFeature(f.id, { pitch })} />}
        <MaterialPicker key={f.id} featureId={f.id} value={f.material} />
        <div className="chips">
          <button className="chip" data-testid="add-dormer" onClick={() => addDormer()}><Icon.roof /> {t('props.addDormer')}</button>
        </div>
        <More>
          <LengthField testId="dormer-overhang" label={t('dormer.overhang')} value={f.overhang} bind={{ featureId: f.id, key: 'overhang' }} />
          <LengthField testId="dormer-wall" label={t('dormer.wall')} value={f.wall} bind={{ featureId: f.id, key: 'wall' }} />
          <LengthField testId="dormer-window-w" label={t('dormer.windowWidth')} value={f.windowWidth} bind={{ featureId: f.id, key: 'windowWidth' }} />
          <LengthField testId="dormer-window-h" label={t('dormer.windowHeight')} value={f.windowHeight} bind={{ featureId: f.id, key: 'windowHeight' }} />
          <p className="field-note">{t('dormer.note')}</p>
        </More>
      </aside>
    );
  }
  if (f.type === 'stair') {
    const c = stairComfort(f);
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <LengthField testId="prop-width" label={t('props.stairWidth')} value={f.width} bind={{ featureId: f.id, key: 'width' }} />
        <LengthField testId="prop-stair-height" label={t('props.stairHeight')} value={f.height} bind={{ featureId: f.id, key: 'height' }} />
        <CountField label={t('props.steps')} testId="prop-steps" value={f.steps} onCommit={(steps) => Number.isInteger(steps) && steps >= 2 && steps <= 60 && editFeature(f.id, { steps })} />
        <LengthField testId="prop-going" label={t('props.going')} value={f.going} bind={{ featureId: f.id, key: 'going' }} />
        <div className="field">
          <span>{t('props.stairShape')}</span>
          <div className="chips" role="group">
            {(['straight', 'L', 'U', 'spiral'] as const).map((k) => (
              <button key={k} className={`chip ${(f.shape ?? 'straight') === k ? 'on' : ''}`} data-testid={`stair-shape-${k}`} onClick={() => editFeature(f.id, { shape: k })}>{t(`stair.shape.${k}` as MessageKey)}</button>
            ))}
          </div>
        </div>
        {(f.shape ?? 'straight') !== 'straight' && (
          <div className="field">
            <span>{t('props.stairTurn')}</span>
            <div className="chips" role="group">
              {(['left', 'right'] as const).map((k) => (
                <button key={k} className={`chip ${(f.turn ?? 'left') === k ? 'on' : ''}`} data-testid={`stair-turn-${k}`} onClick={() => editFeature(f.id, { turn: k })}>{t(`stair.turn.${k}` as MessageKey)}</button>
              ))}
            </div>
          </div>
        )}
        <div className="field">
          <span>{t('props.direction')}</span>
          <div className="chips" role="group">
            {[0, 90, 180, 270].map((a) => (
              <button key={a} className={`chip ${((f.angle % 360) + 360) % 360 === a ? 'on' : ''}`} data-testid={`stair-dir-${a}`} onClick={() => editFeature(f.id, { angle: a })} aria-label={t(`dir.${a}` as MessageKey)}>{['→', '↓', '←', '↑'][a / 90]}</button>
            ))}
          </div>
        </div>
        <dl className="readonly">
          <dt>{t('props.rise')}</dt>
          <dd>{fmt(c.rise)}</dd>
          <dt>{t('props.stepRule')}</dt>
          <dd data-testid="stair-rule" className={c.ok ? 'ok' : 'warn'}>{fmt(c.rule)} {c.ok ? '✓' : '⚠'}</dd>
          {(f.shape ?? 'straight') === 'straight' && (
            <>
              <dt>{t('props.run')}</dt>
              <dd>{fmt(stairRun(f) + f.going)}</dd>
            </>
          )}
        </dl>
        <p className="field-note">{t(c.ok ? 'stair.ok' : 'stair.warn')}</p>
        <MaterialPicker key={f.id} featureId={f.id} value={f.material} />
      </aside>
    );
  }
  if (f.type === 'opening')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <LengthField testId="prop-width" label={t('props.w')} value={f.width} bind={{ featureId: f.id, key: 'width' }} />
        <LengthField testId="prop-height" label={t('props.openingHeight')} value={f.height} bind={{ featureId: f.id, key: 'height' }} />
        <LengthField testId="prop-sill" label={t('props.sill')} value={f.sill} bind={{ featureId: f.id, key: 'sill' }} />
        <LengthField testId="prop-offset" label={t('props.openingOffset')} value={f.offset} bind={{ featureId: f.id, key: 'offset' }} />
      </aside>
    );
  if (f.type === 'moveface')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <LengthField testId="prop-face-distance" label={t('props.faceDistance')} value={f.distance} bind={{ featureId: f.id, key: 'distance' }} />
        <p className="muted small">{t('props.faceDistanceHint')}</p>
      </aside>
    );
  if (f.type === 'split')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <div className="field">
          <span>{t('props.splitAxis')}</span>
          <div className="chips" role="group">
            {(['y', 'x', 'z'] as const).map((a) => (
              <button key={a} className={`chip ${f.axis === a ? 'on' : ''}`} data-testid={`split-${a}`} onClick={() => editFeature(f.id, { axis: a })}>{t(`split.axis.${a}`)}</button>
            ))}
          </div>
        </div>
        <LengthField testId="prop-split-offset" label={t('props.splitOffset')} value={f.offset} bind={{ featureId: f.id, key: 'offset' }} />
        <div className="field">
          <span>{t('props.splitKeep')}</span>
          <div className="chips" role="group">
            {(['below', 'above', 'both'] as const).map((k) => (
              <button key={k} className={`chip ${f.keep === k ? 'on' : ''}`} data-testid={`keep-${k}`} onClick={() => editFeature(f.id, { keep: k })}>{t(`split.keep.${k}`)}</button>
            ))}
          </div>
        </div>
        {f.keep === 'both' && <LengthField testId="prop-split-gap" label={t('props.splitGap')} value={f.gap ?? 0} bind={{ featureId: f.id, key: 'gap' }} />}
        <p className="muted small">{t('props.splitHint')}</p>
      </aside>
    );
  if (f.type === 'mold')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <LengthField testId="prop-mold-parting" label={t('props.moldParting')} value={f.parting} bind={{ featureId: f.id, key: 'parting' }} />
        <LengthField testId="prop-mold-margin" label={t('props.moldMargin')} value={f.margin} bind={{ featureId: f.id, key: 'margin' }} />
        <label className="field">
          <span>{t('props.moldShrink')}</span>
          <select data-testid="prop-mold-shrink" value={String(f.shrink)} onChange={(e) => editFeature(f.id, { shrink: Number(e.target.value) })}>
            {[0, 0.002, 0.005, 0.01, 0.015, 0.02].map((v) => (
              <option key={v} value={String(v)}>{`${String(Math.round(v * 1000) / 10).replace('.', lang === 'de' ? ',' : '.')} %`}{v === 0.005 ? ` (${t('props.moldShrinkTypical')})` : ''}</option>
            ))}
          </select>
        </label>
        <LengthField testId="prop-mold-gap" label={t('props.moldGap')} value={f.gap} bind={{ featureId: f.id, key: 'gap' }} />
        <p className="muted small">{t('props.moldHint')}</p>
        <button className="btn small" data-testid="mold-draft" onClick={() => toggleAnalysis('draft')}>{t('cmd.draftAnalysis')}</button>
      </aside>
    );
  if (f.type === 'dome' || f.type === 'rib')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        {f.type === 'dome' ? (
          <LengthField testId="prop-dome-height" label={t('props.domeHeight')} value={f.height} bind={{ featureId: f.id, key: 'height' }} />
        ) : (
          <LengthField testId="prop-thickness" label={t('props.thickness')} value={f.thickness} bind={{ featureId: f.id, key: 'thickness' }} />
        )}
        <p className="muted small">{t(f.type === 'dome' ? 'props.domeHint' : 'props.ribHint')}</p>
      </aside>
    );
  if (f.type === 'shell')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <LengthField testId="prop-thickness" label={t('props.thickness')} value={f.thickness} bind={{ featureId: f.id, key: 'thickness' }} />
        <p className="muted small">{t('props.shellHint')}</p>
      </aside>
    );
  if (f.type === 'hole')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        {quickOpen ? (
          <p className="field-note">{t('hint.hole.size')}</p>
        ) : (
          <>
            <HolePosition hole={f} />
            <HoleEditor hole={f} />
          </>
        )}
      </aside>
    );
  if (f.type === 'pattern')
    return (
      <aside className="panel right floating" data-testid="properties">
        <h2>{t('props.title')}<PanelTools side="right" /></h2>
        <NameField feature={f} />
        <div className="field">
          <span>{t('props.patternKind')}</span>
          <div className="chips" role="group">
            {((f.kind === 'points' || f.kind === 'curve' ? ['points', 'curve'] : ['linear', 'circular', 'mirror']) as PatternFeature['kind'][]).map((k) => (
              <button key={k} className={`chip ${f.kind === k ? 'on' : ''}`} data-testid={`pattern-${k}`} onClick={() => editFeature(f.id, { kind: k, name: f.name.replace(t(`feature.pattern.${f.kind}`), t(`feature.pattern.${k}`)) })}>{t(`pattern.${k}`)}</button>
            ))}
          </div>
        </div>
        {(f.kind === 'points' || f.kind === 'curve') && (
          <p className="muted small" data-testid="pattern-path">{t('props.patternPath', { name: findFeature(doc, f.path ?? '')?.name ?? '?' })}</p>
        )}
        {f.kind !== 'mirror' && f.kind !== 'points' && <CountField value={f.count} onCommit={(count) => editFeature(f.id, { count })} />}
        {f.kind === 'linear' && (
          <>
            <LengthField testId="prop-dx" label={t('props.dx')} value={f.dx} bind={{ featureId: f.id, key: 'dx' }} />
            <LengthField testId="prop-dy" label={t('props.dy')} value={f.dy} bind={{ featureId: f.id, key: 'dy' }} />
          </>
        )}
        {f.kind === 'circular' && <CountField label={t('props.angle')} testId="prop-angle" value={f.angle} onCommit={(angle) => editFeature(f.id, { angle })} />}
        {f.kind === 'mirror' && (
          <div className="field">
            <span>{t('props.axis')}</span>
            <div className="chips" role="group">
              {(['x', 'y'] as const).map((a) => (
                <button key={a} className={`chip ${f.axis === a ? 'on' : ''}`} data-testid={`axis-${a}`} onClick={() => editFeature(f.id, { axis: a })}>{t(`axis.${a}`)}</button>
              ))}
            </div>
          </div>
        )}
        {(f.kind === 'circular' || f.kind === 'mirror') && (
          <>
            <LengthField testId="prop-pcx" label={t(f.kind === 'mirror' ? 'props.mirrorX' : 'props.cx')} value={f.cx} bind={{ featureId: f.id, key: 'cx' }} />
            <LengthField testId="prop-pcy" label={t(f.kind === 'mirror' ? 'props.mirrorY' : 'props.cy')} value={f.cy} bind={{ featureId: f.id, key: 'cy' }} />
          </>
        )}
      </aside>
    );
  const fillet = f.type === 'fillet' ? f : undefined;
  const base = fillet ? findFeature(doc, fillet.target) : f;
  const sketch = !base ? undefined : isSketch(base) ? base : base.type === 'pushpull' ? findFeature(doc, base.target) : undefined;
  const pp = base?.type === 'pushpull' ? base : sketch ? pushPullFor(doc, sketch.id) : undefined;
  const isBody = !!pp && bodyIdOf(doc, pp.id) === pp.id;
  // the main sizes come first: height, then width and depth or diameter
  const distance = pp && !pp.frame && (
    <LengthField testId="prop-distance" label={t(pp.sheet ? 'sheet.width' : isBody ? 'props.distance' : 'props.depth')} value={isBody ? pp.distance : -pp.distance} bind={isBody ? { featureId: pp.id, key: 'distance' } : undefined} onCommit={(v) => editFeature(pp.id, { distance: -Math.abs(v) })} />
  );
  const dims = (
    <>
      {sketch?.type === 'rect' && (
        <>
          <LengthField testId="prop-w" label={t('props.w')} value={sketch.w} bind={{ featureId: sketch.id, key: 'w' }} />
          <LengthField testId="prop-h" label={t('props.h')} value={sketch.h} bind={{ featureId: sketch.id, key: 'h' }} />
        </>
      )}
      {sketch?.type === 'circle' && <LengthField testId="prop-d" label={t('props.d')} value={2 * sketch.r} onCommit={(d) => d > 0 && editFeature(sketch.id, { r: d / 2 })} />}
      {sketch?.type === 'polyline' && ellipseOf(sketch) && (() => {
        const e = ellipseOf(sketch)!;
        const set = (p: Partial<typeof e>) => {
          const n = { ...e, ...p };
          if (n.rx > 0 && n.ry > 0) editFeature(sketch.id, { ellipse: n, points: ellipsePoints(n) });
        };
        return (
          <>
            <LengthField testId="prop-ellipse-rx" label={t('prop.ellipse.rx')} value={e.rx} onCommit={(v) => set({ rx: v })} />
            <LengthField testId="prop-ellipse-ry" label={t('prop.ellipse.ry')} value={e.ry} onCommit={(v) => set({ ry: v })} />
            <LengthField label={t('props.cx')} value={e.cx} onCommit={(v) => set({ cx: v })} />
            <LengthField label={t('props.cy')} value={e.cy} onCommit={(v) => set({ cy: v })} />
          </>
        );
      })()}
    </>
  );
  const simple = getState().level === 'simple';
  const flat = sketch?.type === 'rect' || sketch?.type === 'circle' ? sketchStatus(sketch) : null;
  const relations = flat ? <SketchStatusLine status={flat} hint /> : sketch?.type === 'polyline' && !sketch.smooth && !ellipseOf(sketch) && <ConstraintsField sketch={sketch} />;
  return (
    <aside className="panel right floating" data-testid="properties">
      <h2>{t('props.title')}<PanelTools side="right" /></h2>
      <NameField feature={f} />
      {fillet && (
        <>
          <LengthField testId="prop-radius" label={t(fillet.mode === 'round' ? 'props.fillet.radius' : 'props.fillet.size')} value={fillet.radius} bind={{ featureId: fillet.id, key: 'radius' }} />
          <div className="field">
            <span>{t('props.edges')}</span>
            <div className="chips" role="group">
              {(['vertical', 'top', 'all', 'picked'] as const).map((e) => (
                <button key={e} className={`chip ${fillet.edges === e ? 'on' : ''}`} data-testid={`edges-${e}`} onClick={() => {
                  editFeature(fillet.id, { edges: e });
                  setState({ edgePick: e === 'picked' ? fillet.id : null });
                }}>{t(`edges.${e}`)}</button>
              ))}
            </div>
          </div>
          {fillet.mode === 'round' && (
            <label className="check">
              <input type="checkbox" data-testid="prop-variable" checked={fillet.radius2 !== undefined} onChange={(e) => editFeature(fillet.id, { radius2: e.target.checked ? Math.round(fillet.radius * 2 * 1e5) / 1e5 : undefined })} />
              {t('props.variable')}
            </label>
          )}
          {fillet.mode === 'round' && fillet.radius2 !== undefined && <LengthField testId="prop-radius2" label={t('props.radius2')} value={fillet.radius2} bind={{ featureId: fillet.id, key: 'radius2' }} />}
          {fillet.edges === 'picked' && <EdgePicker filletId={fillet.id} count={fillet.points?.length ?? 0} />}
          <div className="field">
            <span>{t('props.mode')}</span>
            <div className="chips" role="group">
              {(['round', 'chamfer'] as const).map((m) => (
                <button key={m} className={`chip ${fillet.mode === m ? 'on' : ''}`} data-testid={`mode-${m}`} onClick={() => editFeature(fillet.id, { mode: m })}>{t(`mode.${m}`)}</button>
              ))}
            </div>
          </div>
        </>
      )}
      {!fillet && distance}
      {!fillet && dims}
      {isBody && !fillet && pp?.sheet && <SheetOptions pp={pp} />}
      {isBody && !fillet && pp?.frame && <FrameOptions pp={pp} />}
      {isBody && !fillet && <MaterialPicker key={pp.id} featureId={pp.id} value={pp.material} />}
      {isBody && !fillet && !simple && (
        <div className="chips">
          <button className="chip" data-testid="make-fillet" onClick={() => addFillet('round')}><Icon.fillet /> {t('props.makeFillet')}</button>
          <button className="chip" data-testid="make-chamfer" onClick={() => addFillet('chamfer')}>{t('props.makeChamfer')}</button>
          <button className="chip" data-testid="make-shell" onClick={() => addShell()}><Icon.shell /> {t('props.makeShell')}</button>
          <button className="chip" data-testid="make-mirror" onClick={() => addPattern('mirror')}><Icon.mirror /> {t('props.makeMirror')}</button>
          <button className="chip" data-testid="make-linear" onClick={() => addPattern('linear')}><Icon.pattern /> {t('props.makeLinear')}</button>
          <button className="chip" data-testid="make-circular" onClick={() => addPattern('circular')}><Icon.circular /> {t('props.makeCircular')}</button>
        </div>
      )}
      {isSketch(sketch) && !sketch.face && !pp && sketch.id === f.id && (
        <div className="chips">
          <button className="chip" data-testid="make-revolve" onClick={() => addRevolve()}><Icon.revolve /> {t('props.makeRevolve')}</button>
          <button className="chip" data-testid="make-cam" onClick={() => openCam()}>{t('cam.title')}</button>
          {sketch.type === 'polyline' && !sketch.closed && !sketch.smooth && !(sketch.bulges ?? []).some((b) => Math.abs(b) > 1e-9) && (
            <button className="chip" data-testid="make-sheet" title={t('props.makeSheetTip')} onClick={() => addSheetMetal()}>{t('props.makeSheet')}</button>
          )}
        </div>
      )}
      {isSketch(sketch) && !pp && sketch.id === f.id && sketch.type === 'polyline' && !sketch.smooth && !(sketch.bulges ?? []).some((b) => Math.abs(b) > 1e-9) && (
        <div className="chips">
          <button className="chip" data-testid="make-frame" title={t('props.makeFrameTip')} onClick={() => addFrame()}>{t('props.makeFrame')}</button>
        </div>
      )}
      {/* a sketch being worked on: its relations are the main thing */}
      {!pp && relations}
      <More>
        {fillet && distance}
        {fillet && dims}
        {isBody && !fillet && !pp.sheet && !pp.frame && isSketch(sketch) && !sketch.face && !pp.subd?.levels && <ExtrudeOptions pp={pp} />}
        {isBody && !fillet && !pp.sheet && !pp.frame && <SubdField pp={pp} kernel={rebuild(doc).solids.some((x) => x.id === pp.id && needsKernel(x))} />}
        {isBody && !fillet && (
          <div className="chips">
            <button className="chip" data-testid="make-split" onClick={() => addSplit()}><Icon.split /> {t('cmd.split')}</button>
            <button className="chip" data-testid="make-mold" onClick={() => addMold()}><Icon.mold /> {t('cmd.mold')}</button>
            <button className="chip" data-testid="make-study" onClick={() => openStudy()}>{t('fem.open')}</button>
          </div>
        )}
        {isSketch(sketch) && <div className="section-label">{t('props.sketch')}: {sketch.name}</div>}
        {isSketch(sketch) && (
          <label className="field">
            <span>{t('layers.layer')}</span>
            <select data-testid="prop-layer" value={sketch.layer ?? DEFAULT_LAYER} onChange={(e) => moveSelectionToLayer(e.target.value)}>
              {layersOf(doc).map((l) => (
                <option key={l.id} value={l.id}>{l.id === DEFAULT_LAYER ? t('layers.default') : l.name}</option>
              ))}
            </select>
          </label>
        )}
        {isSketch(sketch) && !sketch.face && (
          <LengthField testId="prop-elevation" label={t('props.elevation')} value={sketch.elevation ?? 0} bind={{ featureId: sketch.id, key: 'elevation' }} />
        )}
        {isSketch(sketch) && sketch.face && (
          <p className="muted" data-testid="prop-on-face">
            {!sketch.face.host && Math.hypot(sketch.face.origin.x, sketch.face.origin.y) < 1e-9 && Math.abs(sketch.face.u.y) < 1e-9
              ? t('props.onPlaneFront')
              : !sketch.face.host && Math.hypot(sketch.face.origin.x, sketch.face.origin.y) < 1e-9 && Math.abs(sketch.face.u.x) < 1e-9
                ? t('props.onPlaneRight')
                : t('props.onFace')}
          </p>
        )}
        {sketch?.type === 'rect' && (
          <>
            <LengthField testId="prop-x" label={t('props.x')} value={sketch.x} bind={{ featureId: sketch.id, key: 'x' }} />
            <LengthField testId="prop-y" label={t('props.y')} value={sketch.y} bind={{ featureId: sketch.id, key: 'y' }} />
          </>
        )}
        {(sketch?.type === 'rect' || (sketch?.type === 'polyline' && !ellipseOf(sketch))) && (
          <LengthField testId="prop-corner" label={t('props.cornerRadius')} value={sketch.cornerRadius ?? 0} bind={{ featureId: sketch.id, key: 'cornerRadius' }} />
        )}
        {sketch?.type === 'circle' && (
          <>
            <LengthField testId="prop-r" label={t('props.r')} value={sketch.r} bind={{ featureId: sketch.id, key: 'r' }} />
            <LengthField label={t('props.cx')} value={sketch.cx} bind={{ featureId: sketch.id, key: 'cx' }} />
            <LengthField label={t('props.cy')} value={sketch.cy} bind={{ featureId: sketch.id, key: 'cy' }} />
            <ConcentricPicker circle={sketch} />
            <FitSelect value={sketch.fit} fits={[...HOLE_FITS, ...SHAFT_FITS]} d={2 * sketch.r} onChange={(fit) => editFeature(sketch.id, { fit })} />
          </>
        )}
        {sketch?.type === 'polyline' && !ellipseOf(sketch) && (
          <label className="check">
            <input type="checkbox" checked={!!sketch.smooth} onChange={(e) => editFeature(sketch.id, { smooth: e.target.checked || undefined })} data-testid="prop-smooth" />
            {t('props.smooth')}
          </label>
        )}
        {sketch?.type === 'polyline' && !sketch.smooth && (
          <label className="check">
            <input type="checkbox" checked={!!sketch.construction} disabled={!sketch.construction && !!pushPullFor(doc, sketch.id)} onChange={(e) => editFeature(sketch.id, { construction: e.target.checked || undefined })} data-testid="prop-construction" />
            {t('shape.construction')}
          </label>
        )}
        {sketch?.type === 'polyline' && !ellipseOf(sketch) && (
          <dl className="readonly">
            <dt>{t('props.points')}</dt>
            <dd>{sketch.points.length}</dd>
            <dt>{t('props.length')}</dt>
            <dd>{fmt(polylineLength(sketch.points, sketch.closed, sketch.bulges))}</dd>
            <dt>{t('props.closed')}</dt>
            <dd>{t(sketch.closed ? 'props.closed' : 'props.open')}</dd>
          </dl>
        )}
        {pp && relations}
      </More>
    </aside>
  );
}

/** Everything that is rarely needed, folded away; stays open once someone opened it. */
const MORE_KEY = 'forma.more';
function More({ children }: { children: React.ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(MORE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const simple = useStore((s) => s.level === 'simple');
  if (simple)
    return (
      <button className="props-more-toggle to-pro" onClick={() => setLevel('pro')} data-testid="props-to-pro"><Icon.sliders /> {t('level.all')}</button>
    );
  const toggle = () => {
    try {
      localStorage.setItem(MORE_KEY, open ? '0' : '1');
    } catch {
      /* private mode: for this visit only */
    }
    setOpen(!open);
  };
  return (
    <section className={`props-more ${open ? 'open' : ''}`}>
      <button className="props-more-toggle" aria-expanded={open} onClick={toggle} data-testid="props-more"><Icon.chevron /> {t(open ? 'props.less' : 'props.more')}</button>
      {open && children}
    </section>
  );
}

/** Sketch relations of a polyline: status (degrees of freedom), add per segment, list with delete. */
/** Concentric: puts the centre of this circle on the centre of another circle (and onto its sketch plane height). */
function ConcentricPicker({ circle }: { circle: import('../core/model').CircleFeature }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const others = doc.features.filter((f): f is import('../core/model').CircleFeature => f.type === 'circle' && f.id !== circle.id && JSON.stringify(f.face ?? null) === JSON.stringify(circle.face ?? null));
  if (!others.length) return null;
  return (
    <label className="field">
      <span>{t('props.centerOn')}</span>
      <select
        value=""
        data-testid="prop-concentric"
        onChange={(e) => {
          const o = others.find((f) => f.id === e.target.value);
          if (!o) return;
          editFeature(circle.id, { cx: o.cx, cy: o.cy });
          toast(t('props.centerOn.done'));
        }}
      >
        <option value="">{t('props.centerOn.none')}</option>
        {others.map((f) => (
          <option key={f.id} value={f.id}>{f.name}</option>
        ))}
      </select>
    </label>
  );
}

/** Like the SolidWorks status bar: under defined (n degrees of freedom left), fully defined, over defined. */
function SketchStatusLine({ status, hint }: { status: SketchStatus; hint?: boolean }) {
  const t = useT();
  const text = status.state === 'over' ? t('constraints.over') : status.state === 'full' ? t('constraints.full') : status.dof === 1 ? t('constraints.dof1') : t('constraints.dof', { n: status.dof });
  return (
    <>
      <p className={`constraint-status ${status.state}`} data-testid="constraint-status" data-state={status.state}>{text}</p>
      {hint && status.state === 'under' && <p className="constraint-hint" data-testid="constraint-hint">{t('constraints.posHint')}</p>}
    </>
  );
}

function ConstraintsField({ sketch }: { sketch: PolylineFeature }) {
  const t = useT();
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const n = sketch.points.length;
  const segs = segmentCount(n, sketch.closed);
  const bulges = sketch.bulges ?? [];
  const [seg, setSeg] = useState(0);
  const [other, setOther] = useState(1);
  const [pointP, setPointP] = useState(0);
  const [pointQ, setPointQ] = useState(1);
  const cs = sketch.constraints ?? [];
  const status = useMemo(() => sketchStatus(sketch) ?? { state: 'under' as const, dof: 0 }, [sketch]);
  if (segs < 1) return null;
  const s = Math.min(seg, segs - 1);
  const o = Math.min(other, segs - 1);
  const p = Math.min(pointP, n - 1);
  const q = Math.min(pointQ, n - 1);
  const add = (c: SketchConstraint) => addConstraint(sketch.id, c);
  const ok = (c: SketchConstraint) => constraintValid(c, n, sketch.closed, bulges);
  const deg = (r: number) => `${(Math.round(((r * 180) / Math.PI) * 100) / 100).toLocaleString(lang)}°`;
  const segName = (i: number) => t('constraints.segN', { n: i + 1 });
  const ptName = (i: number) => t('constraints.pointN', { n: i + 1 });
  const label = (c: SketchConstraint) => {
    switch (c.type) {
      case 'horizontal':
      case 'vertical':
        return `${t(`constraints.${c.type}`)} · ${segName(c.seg)}`;
      case 'length':
      case 'radius':
        return `${t(`constraints.${c.type}`)} · ${segName(c.seg)}`;
      case 'angle':
        return `${t('constraints.angle')} · ${segName(c.a)} / ${c.b + 1}`;
      case 'fix':
        return `${t('constraints.fix')} · ${ptName(c.point)}`;
      case 'coord':
        return `${t('constraints.coord')} ${c.axis} · ${ptName(c.point)}`;
      case 'midpoint':
      case 'onLine':
        return `${t(`constraints.${c.type}`)} · ${ptName(c.point)} → ${segName(c.seg)}`;
      case 'coincident':
        return `${t('constraints.coincident')} · ${ptName(c.p)} / ${c.q + 1}`;
      case 'symmetric':
        return `${t('constraints.symmetric')} · ${ptName(c.p)} / ${c.q + 1} ↔ ${segName(c.seg)}`;
      default:
        return `${t(`constraints.${c.type}`)} · ${segName(c.a)} / ${c.b + 1}`;
    }
  };
  const segOptions = Array.from({ length: segs }, (_, i) => <option key={i} value={i}>{segName(i)}{Math.abs(bulges[i] ?? 0) > 1e-9 ? ` (${t('constraints.arc')})` : ''}</option>);
  const ptOptions = Array.from({ length: n }, (_, i) => <option key={i} value={i}>{ptName(i)}</option>);
  const chip = (c: SketchConstraint, testId: string, text: string, title?: string) => (
    <button className="chip" disabled={!ok(c)} onClick={() => add(c)} data-testid={testId} title={title ?? text}>{text}</button>
  );
  const sArc = Math.abs(bulges[s] ?? 0) > 1e-9;
  const arcs = bulges.filter((b) => Math.abs(b) > 1e-9).length;
  return (
    <>
      <div className="section-label">{t('constraints.title')}</div>
      <SketchStatusLine status={status} />
      <label className="field">
        <span>{t('constraints.segment')}</span>
        <select value={s} onChange={(e) => setSeg(Number(e.target.value))} data-testid="constraint-seg">{segOptions}</select>
      </label>
      <div className="chips">
        {chip({ type: 'horizontal', seg: s }, 'c-horizontal', `— ${t('constraints.horizontal')}`)}
        {chip({ type: 'vertical', seg: s }, 'c-vertical', `| ${t('constraints.vertical')}`)}
        {chip({ type: 'length', seg: s, value: segmentLength(sketch.points, s) }, 'c-length', `↔ ${t('constraints.length')}`)}
        {sArc && chip({ type: 'radius', seg: s, value: segmentRadius(sketch.points, bulges, s) }, 'c-radius', `R ${t('constraints.radius')}`)}
        {chip({ type: 'fix', point: s, at: sketch.points[s] }, 'c-fix', `⚓ ${t('constraints.fixStart')}`)}
      </div>
      {segs > 1 && (
        <>
          <label className="field">
            <span>{t('constraints.relativeTo')}</span>
            <select value={o} onChange={(e) => setOther(Number(e.target.value))} data-testid="constraint-other">{segOptions}</select>
          </label>
          <div className="chips">
            {chip({ type: 'parallel', a: s, b: o }, 'c-parallel', `∥ ${t('constraints.parallel')}`)}
            {chip({ type: 'perpendicular', a: s, b: o }, 'c-perpendicular', `⊥ ${t('constraints.perpendicular')}`)}
            {chip({ type: 'equal', a: s, b: o }, 'c-equal', `= ${t('constraints.equal')}`)}
            {chip({ type: 'angle', a: s, b: o, value: s === o ? 0 : segmentAngle(sketch.points, s, o) }, 'c-angle', `∠ ${t('constraints.angle')}`)}
            {arcs > 0 && chip({ type: 'tangent', a: s, b: o }, 'c-tangent', `◠ ${t('constraints.tangent')}`, t('constraints.tangent.title'))}
            {arcs > 1 && chip({ type: 'concentric', a: s, b: o }, 'c-concentric', `◎ ${t('constraints.concentric')}`, t('constraints.concentric.title'))}
          </div>
        </>
      )}
      <label className="field">
        <span>{t('constraints.point')}</span>
        <select value={p} onChange={(e) => setPointP(Number(e.target.value))} data-testid="constraint-point">{ptOptions}</select>
      </label>
      <div className="chips">
        {chip({ type: 'midpoint', point: p, seg: s }, 'c-midpoint', `⊙ ${t('constraints.midpointOf', { seg: s + 1 })}`, t('constraints.midpoint.title'))}
        {chip({ type: 'onLine', point: p, seg: s }, 'c-online', `⋯ ${t('constraints.onLineOf', { seg: s + 1 })}`, t('constraints.onLine.title'))}
      </div>
      <label className="field">
        <span>{t('constraints.andPoint')}</span>
        <select value={q} onChange={(e) => setPointQ(Number(e.target.value))} data-testid="constraint-point2">{ptOptions}</select>
      </label>
      <div className="chips">
        {chip({ type: 'coincident', p, q }, 'c-coincident', `● ${t('constraints.coincident')}`, t('constraints.coincident.title'))}
        {chip({ type: 'symmetric', p, q, seg: s }, 'c-symmetric', `⇋ ${t('constraints.symmetricTo', { seg: s + 1 })}`, t('constraints.symmetric.title'))}
      </div>
      <div className="chips">
        <button className="chip" onClick={() => {
          const auto = autoConstraints(sketch.points, sketch.closed, cs, 3);
          if (auto.length) addConstraint(sketch.id, auto);
          else toast(t('constraints.autoNone'));
        }} data-testid="c-auto">{t('constraints.auto')}</button>
      </div>
      {cs.length > 0 && (
        <ul className="constraint-list" data-testid="constraint-list">
          {cs.map((c, i) => (
            <li key={i}>
              <span>{label(c)}</span>
              {c.type === 'length' || c.type === 'radius' ? (
                <InlineNumber
                  label=""
                  ariaLabel={label(c)}
                  testId={`c-value-${i}`}
                  text={formatLength(c.value, unit, lang)}
                  parse={(v) => {
                    const x = parseLength(v, unit);
                    return x !== null && x > 0 ? x : null;
                  }}
                  onCommit={(v) => setConstraintValue(sketch.id, i, v)}
                />
              ) : c.type === 'angle' ? (
                <InlineNumber
                  label=""
                  ariaLabel={label(c)}
                  testId={`c-value-${i}`}
                  text={deg(c.value)}
                  parse={(v) => {
                    const x = Number(v.replace('°', '').trim());
                    return Number.isFinite(x) && Math.abs(x) <= 360 ? (x * Math.PI) / 180 : null;
                  }}
                  onCommit={(v) => setConstraintValue(sketch.id, i, v)}
                />
              ) : null}
              <button className="icon-btn ghost small" onClick={() => removeConstraint(sketch.id, i)} title={t('history.delete')} aria-label={t('history.delete')} data-testid={`c-remove-${i}`}><Icon.trash /></button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function VarInput({ value, onCommit, testId, invalid, label, placeholder }: { value: string; onCommit: (v: string) => void; testId: string; invalid?: boolean; label: string; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      data-testid={testId}
      aria-label={label}
      aria-invalid={invalid}
      placeholder={placeholder}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() && v !== value && onCommit(v.trim())}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setV(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

/** Collapsible section of the left panel: title with count, actions on the right, state remembered. */
export function PanelSection({ id, title, count, actions, defaultOpen, children, className = '' }: { id: string; title: string; count?: number; actions?: React.ReactNode; defaultOpen?: boolean; children: React.ReactNode; className?: string }) {
  const t = useT();
  const key = `forma.section.${id}`;
  const [open, setOpen] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem(key);
      if (v !== null) return v === '1';
    } catch {
      /* private mode */
    }
    return defaultOpen ?? (count ?? 0) > 0;
  });
  // a new entry (e.g. after "+") opens the section so it can be seen and named
  const prev = useRef(count ?? 0);
  useEffect(() => {
    if ((count ?? 0) > prev.current && !open) setOpen(true);
    prev.current = count ?? 0;
  }, [count, open]);
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(key, open ? '0' : '1');
    } catch {
      /* private mode */
    }
  };
  return (
    <section className={`vars psec ${open ? 'open' : ''} ${className}`} data-testid={id}>
      <h3>
        <button className="psec-toggle" onClick={toggle} aria-expanded={open} title={t('section.toggle')} data-testid={`${id}-toggle`}>
          <Icon.chevron />
          <span>{title}</span>
          {count !== undefined && <span className="psec-count">{count}</span>}
        </button>
        {actions && <span className="h3-actions">{actions}</span>}
      </h3>
      {open && children}
    </section>
  );
}

function VariablesSection() {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const vars = doc.variables ?? [];
  const { values, errors } = useMemo(() => evalVariables(doc), [doc]);
  return (
    <PanelSection id="variables" title={t('vars.title')} count={vars.length} actions={<button className="icon-btn ghost" onClick={() => addVariable()} title={vars.length ? t('vars.add') : t('vars.empty')} aria-label={t('vars.add')} data-testid="var-add">+</button>}>
      {!vars.length && <p className="muted small">{t('vars.empty')}</p>}
      {vars.map((v, i) => {
        const err = errors[v.id];
        const val = values[v.name.toLowerCase()];
        return (
          <div key={v.id} className="var-row" title={err ? t(`vars.error.${err}`) : undefined}>
            <VarInput testId={`var-name-${i}`} label={t('vars.name')} value={v.name} invalid={err === 'name' || err === 'duplicate'} onCommit={(name) => updateVariable(v.id, { name })} />
            <VarInput testId={`var-expr-${i}`} label={t('vars.expr')} value={v.expr} invalid={err === 'expr'} onCommit={(expr) => updateVariable(v.id, { expr })} />
            <span className="var-value" data-testid={`var-value-${i}`}>{err ? '⚠' : formatLength(val, unit, lang)}</span>
            <button className="icon-btn ghost" onClick={() => removeVariable(v.id)} title={t('history.delete')} aria-label={t('history.delete')}><Icon.trash /></button>
          </div>
        );
      })}
      {vars.length > 0 && <p className="muted small">{t('vars.hint')}</p>}
    </PanelSection>
  );
}

/**
 * Where a part sits in the assembly. Shown like the rest of FORMA: X and Y in the plan, Z up
 * (world: x, z, y). Turning happens around the part's own centre.
 */
/** Lasting mates of a part: what it lies on or is lined up with; gap of a stack mate; remove. */
function MateList({ part }: { part: Part }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const mates = (doc.mates ?? []).filter((m) => m.part === part.id);
  const broken = useMemo(() => new Set(solveMates(doc).broken), [doc]);
  if (!mates.length) return null;
  const refName = (r: MateRef) => {
    const n = findFeature(doc, r.feature)?.name ?? '?';
    if (r.end) return `${n} (${t(r.end === 'y1' ? 'mate.top' : 'mate.bottom')})`;
    if (r.side !== undefined) return `${n} (${t('mate.side', { n: r.side + 1 })})`;
    return r.plane ? `${n} (${t('mate.plane')})` : n;
  };
  return (
    <div className="mate-list" data-testid="mate-list">
      <div className="section-label">{t('mate.title')}</div>
      {mates.map((m, i) => (
        <div key={m.id} className={`mate-row ${broken.has(m.id) ? 'broken' : ''}`} data-testid={`mate-${i}`}>
          <span>{t(m.kind === 'stack' ? 'mate.stack' : m.kind === 'flush' ? 'mate.flush' : m.kind === 'angle' ? 'mate.angle' : 'mate.concentric', { a: refName(m.a), b: refName(m.b) })}{broken.has(m.id) ? ` – ${t('mate.broken')}` : ''}</span>
          {(m.kind === 'stack' || m.kind === 'flush') && <LengthField testId={`mate-offset-${i}`} label={t('mate.offset')} value={m.offset ?? 0} onCommit={(v) => updateMate(m.id, { offset: v || undefined })} />}
          {m.kind === 'angle' && (
            <label className="mate-angle">
              <span>{t('mate.angleField')}</span>
              <VarInput testId={`mate-angle-${i}`} label={t('mate.angleField')} value={`${Math.round((m.angle ?? 0) * 100) / 100}°`} onCommit={(v) => {
                const n = Number(v.replace(',', '.').replace('°', '').trim());
                if (Number.isFinite(n)) updateMate(m.id, { angle: Math.max(0, Math.min(180, n)) });
              }} />
            </label>
          )}
          {m.kind !== 'concentric' && (
            <button className="chip" onClick={() => toggleMateAngle(m.id)} data-tip-desc={m.kind === 'angle' ? undefined : t('mate.toAngleTip')} title={m.kind === 'angle' ? t('mate.toContact') : t('mate.toAngleTip')} data-testid={`mate-kind-${i}`}>
              {m.kind === 'angle' ? t('mate.toContact') : t('mate.toAngle')}
            </button>
          )}
          <button className="icon-btn ghost small" onClick={() => removeMate(m.id)} title={t('history.delete')} aria-label={t('history.delete')} data-testid={`mate-remove-${i}`}><Icon.trash /></button>
        </div>
      ))}
    </div>
  );
}

function PartPlacement({ part, onClose }: { part: Part; onClose: () => void }) {
  const t = useT();
  const move = part.move ?? [0, 0, 0];
  const turn = part.turn ?? [0, 0, 0];
  // UI axis → world index: X → x (0), Y → z (2), Z → y (1)
  const axes: { label: string; w: 0 | 1 | 2 }[] = [
    { label: 'X', w: 0 },
    { label: 'Y', w: 2 },
    { label: 'Z', w: 1 },
  ];
  const setMove = (w: number, v: number) => {
    const m = [...move] as [number, number, number];
    m[w] = v;
    updatePart(part.id, { move: m });
  };
  const setTurn = (w: number, v: number) => {
    const r = [...turn] as [number, number, number];
    r[w] = ((((v + 180) % 360) + 360) % 360) - 180;
    updatePart(part.id, { turn: r });
  };
  return (
    <div className="part-place" data-testid="part-place">
      <div className="quick-head">
        <strong>{t('parts.place', { name: part.name })}</strong>
        <button className="icon-btn" aria-label={t('quick.close')} onClick={onClose}>×</button>
      </div>
      {axes.map((a) => (
        <LengthField key={a.label} label={t('parts.move', { a: a.label })} value={move[a.w]} onCommit={(v) => setMove(a.w, v)} testId={`part-move-${a.label.toLowerCase()}`} />
      ))}
      {axes.map((a) => (
        <div key={a.label} className="part-turn">
          <span>{t('parts.turn', { a: a.label })}</span>
          <button className="chip" onClick={() => setTurn(a.w, turn[a.w] - 90)} data-testid={`part-turn-${a.label.toLowerCase()}-minus`}>−90°</button>
          <VarInput testId={`part-turn-${a.label.toLowerCase()}`} label={t('parts.turn', { a: a.label })} value={String(Math.round(turn[a.w] * 100) / 100)} onCommit={(v) => {
            const n = Number(v.replace(',', '.').replace('°', ''));
            if (Number.isFinite(n)) setTurn(a.w, n);
          }} />
          <button className="chip" onClick={() => setTurn(a.w, turn[a.w] + 90)} data-testid={`part-turn-${a.label.toLowerCase()}-plus`}>+90°</button>
        </div>
      ))}
      <MateList part={part} />
      <PartCopies part={part} />
      <p className="muted small">{t('parts.dragTip')}</p>
      <div className="chips">
        <button className="chip" onClick={() => addPartCopy(part.id)} data-testid="part-copy-add">{t('parts.copy.add')}</button>
        <button className="chip" onClick={() => startMate(part.id)} data-testid="part-mate">{t('parts.mate')}</button>
        <button className="chip" onClick={() => updatePart(part.id, { move: undefined, turn: undefined })} data-testid="part-place-reset">{t('parts.placeReset')}</button>
      </div>
    </div>
  );
}

/** Instances of a part: same shape, own position. Change the original and every copy follows. */
function PartCopies({ part }: { part: Part }) {
  const t = useT();
  const copies = part.copies ?? [];
  if (!copies.length) return null;
  const axes: { label: string; w: 0 | 1 | 2 }[] = [
    { label: 'X', w: 0 },
    { label: 'Y', w: 2 },
    { label: 'Z', w: 1 },
  ];
  return (
    <div className="part-copies" data-testid="part-copies">
      <div className="section-label">{t('parts.copy.title', { n: copies.length })}</div>
      {copies.map((c, i) => (
        <div key={i} className="part-copy" data-testid={`part-copy-${i}`}>
          <div className="part-copy-head">
            <span>{t('parts.copy.name', { name: part.name, n: i + 1 })}</span>
            <button className="icon-btn ghost small" onClick={() => removePartCopy(part.id, i)} title={t('history.delete')} aria-label={t('history.delete')} data-testid={`part-copy-remove-${i}`}><Icon.trash /></button>
          </div>
          {axes.map((a) => (
            <LengthField key={a.label} label={t('parts.move', { a: a.label })} value={c.move[a.w]} onCommit={(v) => {
              const m = [...c.move] as [number, number, number];
              m[a.w] = v;
              updatePartCopy(part.id, i, { move: m });
            }} testId={`part-copy-${i}-${a.label.toLowerCase()}`} />
          ))}
          <div className="part-copy-turn">
            <span>{t('parts.turn', { a: 'Z' })}: {Math.round(c.turn[1])}°</span>
            <button className="chip" onClick={() => updatePartCopy(part.id, i, { turn: [c.turn[0], ((c.turn[1] + 90 + 180) % 360) - 180, c.turn[2]] })} data-testid={`part-copy-${i}-turn`}>+90°</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function PartsSection() {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const explode = useStore((s) => s.explode);
  const parts = useMemo(() => liveParts(doc, rebuild(doc).solids), [doc]);
  const [placing, setPlacing] = useState<string | null>(null);
  const placed = parts.find((p) => p.id === placing);
  const collisions = useStore((s) => s.collisions);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const nameOf = (id: string) => instanceName(doc, id);
  return (
    <PanelSection id="parts" title={t('parts.title')} count={parts.length} actions={<button className="icon-btn ghost" onClick={() => addPart()} title={parts.length ? t('parts.add') : t('parts.empty')} aria-label={t('parts.add')} data-testid="part-add">+</button>}>
      {!parts.length && <p className="muted small">{t('parts.empty')}</p>}
      {parts.map((p, i) => (
        <div key={p.id} className="part-row" title={t('parts.bodies', { n: p.bodies.length })}>
          <button className="ghost view-go" onClick={() => { setState({ selection: p.bodies }); setPlacing(p.id); }} title={t('parts.bodies', { n: p.bodies.length })} data-testid={`part-select-${i}`}>{i + 1}</button>
          <VarInput testId={`part-name-${i}`} label={t('vars.name')} value={p.name} onCommit={(name) => updatePart(p.id, { name })} />
          <VarInput testId={`part-qty-${i}`} label={t('parts.qty')} value={String(p.qty ?? 1)} onCommit={(v) => {
            const n = Math.round(Number(v.replace(',', '.')));
            if (Number.isFinite(n) && n >= 1 && n <= 100000) updatePart(p.id, { qty: n });
          }} />
          <button className="icon-btn ghost small" onClick={() => removePart(p.id)} title={t('history.delete')} aria-label={t('history.delete')}><Icon.trash /></button>
        </div>
      ))}
      {placed && <PartPlacement part={placed} onClose={() => setPlacing(null)} />}
      {parts.length > 0 && (
        <>
          {parts.length > 1 && (
            <label className="range-row">
              <span>{t('parts.explode')}</span>
              <input type="range" min={0} max={1} step={0.05} value={explode} onChange={(e) => setState({ explode: Number(e.target.value) })} data-testid="explode" />
            </label>
          )}
          <div className="view-actions">
            <button className="chip" onClick={() => runCommand('bom')} data-testid="show-bom">{t('parts.bom')}</button>
            <button className="chip" onClick={() => runCommand('collisions')} data-testid="check-collisions">{t('cmd.collisions')}</button>
          </div>
        </>
      )}
      {collisions && collisions.length > 0 && (
        <div className="collisions" data-testid="collisions">
          <div className="section-label">{t('collisions.title')}</div>
          {collisions.map((c, i) => (
            <button key={`${c.a}-${c.b}`} className="collision-row" data-testid={`collision-${i}`} onClick={() => setState({ selection: [c.a, c.b] })}>
              {t('collisions.row', { a: nameOf(c.a), b: nameOf(c.b), v: formatVolume(c.volume, unit, lang) })}
            </button>
          ))}
          <button className="chip" onClick={() => setState({ collisions: null })}>{t('collisions.clear')}</button>
        </div>
      )}
    </PanelSection>
  );
}

function ViewsSection() {
  const t = useT();
  const views = useStore((s) => s.doc.views) ?? [];
  return (
    <PanelSection id="views" title={t('views.title')} count={views.length} actions={<button className="icon-btn ghost" onClick={() => runCommand('saveView')} title={views.length ? t('views.add') : t('views.empty')} aria-label={t('views.add')} data-testid="view-add">+</button>}>
      {!views.length && <p className="muted small">{t('views.empty')}</p>}
      {views.map((v, i) => (
        <div key={v.id} className="view-row">
          <button className="ghost view-go" onClick={() => flyToView(v.id)} title={v.name} data-testid={`view-go-${i}`}>{i + 1}</button>
          <VarInput testId={`view-name-${i}`} label={t('vars.name')} value={v.name} onCommit={(name) => updateView(v.id, { name })} />
          <button className="icon-btn ghost small" onClick={() => removeView(v.id)} title={t('history.delete')} aria-label={t('history.delete')}><Icon.trash /></button>
        </div>
      ))}
      {views.length > 1 && (
        <div className="view-actions">
          <button className="chip" onClick={() => runCommand('playTour')} data-testid="tour-play">{t('views.play')}</button>
          <button className="chip" onClick={() => runCommand('exportVideo')} data-testid="tour-video">{t('views.video')}</button>
        </div>
      )}
    </PanelSection>
  );
}

function StoreysSection() {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const active = useStore((s) => s.activeStorey);
  const only = useStore((s) => s.onlyActiveStorey);
  const roomAuto = useStore((s) => s.roomAuto);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const list = storeysOf(doc);
  return (
    <PanelSection
      id="storeys"
      title={t('storey.title')}
      count={list.length}
      defaultOpen
      actions={<button className="icon-btn ghost" onClick={() => addStorey()} title={t('storey.add')} aria-label={t('storey.add')} data-testid="storey-add">+</button>}
    >
      <div className="chips storey-io" role="group" aria-label={t('storey.io')}>
        <button className="chip" onClick={() => runCommand('importPdf')} title={t('cmd.importPdf')} data-testid="import-pdf">{t('storey.io.pdf')}</button>
        <button className="chip" onClick={() => runCommand('importIfc')} title={t('cmd.importIfc')} data-testid="import-ifc">{t('storey.io.ifcIn')}</button>
        <button className="chip" onClick={() => runCommand('exportIfc')} title={t('cmd.exportIfc')} data-testid="export-ifc">{t('storey.io.ifcOut')}</button>
        <button className="chip" onClick={() => runCommand('exportPlan')} title={t('cmd.exportPlan')} data-testid="storey-plan">{t('storey.io.plan')}</button>
        <button className="chip" onClick={() => runCommand('archSheet')} title={t('cmd.archSheet')} data-testid="arch-sheet">{t('storey.io.sheet')}</button>
      </div>
      {[...list].reverse().map((st) => {
        const i = list.indexOf(st);
        return (
          <div key={st.id} className={`storey-row ${st.id === active ? 'active' : ''}`}>
            <input type="radio" name="active-storey" checked={st.id === active} onChange={() => setActiveStorey(st.id)} title={t('storey.active')} aria-label={t('storey.active')} data-testid={`storey-active-${i}`} />
            <VarInput testId={`storey-name-${i}`} label={t('vars.name')} value={st.name || t('storey.ground')} onCommit={(name) => updateStorey(st.id, { name })} />
            <VarInput
              testId={`storey-height-${i}`}
              label={t('storey.height')}
              value={formatLength(st.height, unit, lang)}
              onCommit={(txt) => {
                const v = parseLength(txt, unit, evalVariables(doc).values);
                if (v && v > 0) updateStorey(st.id, { height: v });
              }}
            />
            <span className="var-value" title={t('storey.elevation')}>{formatLength(st.elevation, unit, lang)}</span>
            {list.length > 1 ? (
              <button className="icon-btn ghost small" onClick={() => removeStorey(st.id)} title={t('history.delete')} aria-label={t('history.delete')}><Icon.trash /></button>
            ) : (
              <span />
            )}
          </div>
        );
      })}
      <label className="check">
        <input type="checkbox" checked={only} onChange={(e) => setState({ onlyActiveStorey: e.target.checked })} data-testid="storey-only" />
        {t('storey.only')}
      </label>
      <label className="check" title={t('room.autoTitle')}>
        <input type="checkbox" checked={roomAuto} onChange={(e) => setRoomAuto(e.target.checked)} data-testid="room-auto" />
        {t('room.auto')}
      </label>
    </PanelSection>
  );
}

const ROIGUARD_KEY = 'forma.roiguardUrl';

/** Roof faces measured for the Roiguard-Flächengenerator (ordering pre-made roof membranes) and a link to it. */
function RoiguardSection() {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const [url, setUrl] = useState(() => {
    try {
      return localStorage.getItem(ROIGUARD_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [editing, setEditing] = useState(false);
  const faces = allRoofFaces(doc);
  const sideName = (side: RoofFace['side']) => t(`roiguard.side.${side}`);
  const saveUrl = (v: string) => {
    const clean = v.trim();
    if (clean && !/^https:\/\//.test(clean)) return toast(t('roiguard.badLink'), 'error');
    setUrl(clean);
    setEditing(false);
    try {
      localStorage.setItem(ROIGUARD_KEY, clean);
    } catch {
      /* private mode */
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(roofFacesText(faces, sideName));
      toast(t('roiguard.copied'));
    } catch {
      toast(t('roiguard.copyFailed'), 'error');
    }
  };
  return (
    <PanelSection
      id="roiguard"
      className="roiguard"
      defaultOpen
      title={t('roiguard.title')}
      count={faces.length}
      actions={
        <button className="icon-btn ghost small-text" onClick={() => setEditing((e) => !e)} title={t('roiguard.setLink')} aria-label={t('roiguard.setLink')} data-testid="roiguard-link-edit">
          <Icon.link />
        </button>
      }
    >
      {(editing || !url) && (
        <label className="roiguard-link">
          <span>{t('roiguard.linkLabel')}</span>
          <VarInput testId="roiguard-url" label={t('roiguard.linkLabel')} placeholder="https://claude.ai/artifact/…" value={url} onCommit={saveUrl} />
        </label>
      )}
      {faces.length === 0 ? (
        <p className="muted">{t('roiguard.empty')}</p>
      ) : (
        <table className="roof-faces" data-testid="roiguard-faces">
          <thead>
            <tr>
              <th>{t('roiguard.face')}</th>
              <th title={t('roiguard.eaveTitle')}>{t('roiguard.eave')}</th>
              <th title={t('roiguard.rafterTitle')}>{t('roiguard.rafter')}</th>
              <th>m²</th>
            </tr>
          </thead>
          <tbody>
            {faces.map((f, i) => (
              <tr key={`${f.roofId}-${i}`}>
                <td>{roofFaceName(f, sideName, t('roiguard.wing'))}</td>
                <td>{formatLength(f.eave, unit, lang)}</td>
                <td>{formatLength(f.rafter, unit, lang)}</td>
                <td>{f.area.toFixed(1).replace('.', lang === 'de' ? ',' : '.')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="view-actions">
        <button className="chip" disabled={!faces.length} onClick={copy} data-testid="roiguard-copy">{t('roiguard.copy')}</button>
        <button className="chip" disabled={!url} onClick={() => window.open(url, '_blank', 'noopener')} data-testid="roiguard-open">{t('roiguard.open')}</button>
      </div>
    </PanelSection>
  );
}

function LayersSection() {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const active = useStore((s) => s.activeLayer);
  const layers = layersOf(doc);
  return (
    <PanelSection id="layers" title={t('layers.title')} count={layers.length} defaultOpen={layers.length > 1} actions={<button className="icon-btn ghost" onClick={() => addLayer()} title={t('layers.add')} aria-label={t('layers.add')} data-testid="layer-add">+</button>}>
      {layers.map((l, i) => (
        <div key={l.id} className={`layer-row ${l.id === active ? 'active' : ''}`}>
          <input type="radio" name="active-layer" checked={l.id === active} onChange={() => setActiveLayer(l.id)} title={t('layers.active')} aria-label={t('layers.active')} data-testid={`layer-active-${i}`} />
          {l.id === DEFAULT_LAYER ? (
            <span className="layer-name">{t('layers.default')}</span>
          ) : (
            <VarInput testId={`layer-name-${i}`} label={t('vars.name')} value={l.name} onCommit={(name) => updateLayer(l.id, { name })} />
          )}
          <button className="icon-btn small" onClick={() => updateLayer(l.id, { visible: !l.visible })} title={t(l.visible ? 'layers.hide' : 'layers.show')} aria-label={t(l.visible ? 'layers.hide' : 'layers.show')} aria-pressed={!l.visible} data-testid={`layer-visible-${i}`}>
            {l.visible ? <Icon.eye /> : <Icon.eyeOff />}
          </button>
          <button className="icon-btn small" onClick={() => updateLayer(l.id, { locked: !l.locked })} title={t(l.locked ? 'layers.unlock' : 'layers.lock')} aria-label={t(l.locked ? 'layers.unlock' : 'layers.lock')} aria-pressed={l.locked} data-testid={`layer-lock-${i}`}>
            {l.locked ? <Icon.lock /> : <Icon.unlock />}
          </button>
          {l.id !== DEFAULT_LAYER ? (
            <button className="icon-btn ghost small" onClick={() => removeLayer(l.id)} title={t('history.delete')} aria-label={t('history.delete')}><Icon.trash /></button>
          ) : (
            <span />
          )}
        </div>
      ))}
    </PanelSection>
  );
}

/** Empty model: friendly start instead of an empty list (lives in the timeline, never covers the model). */
const HELP_PICTURES = import.meta.glob<string>('../assets/help/*.webp', { eager: true, import: 'default' });
const EXAMPLE_IMAGES = { bearing: bearingImg, house: houseImg, vase: vaseImg, cell: cellImg };

function StartCard() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const recent = useMemo(() => recentList(), []);
  const when = (at: number) => new Date(at).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { day: 'numeric', month: 'short' });
  return (
    <div className="start-card" data-testid="start-card">
      <p className="start-lead">{t('start.lead')}</p>
      <div className="start-actions">
        <button className="start-btn" onClick={() => { setWorkspace('model'); setTool('rect'); }} data-testid="start-part"><Icon.pushpull /><span>{t('start.part')}</span></button>
        <button className="start-btn" onClick={() => { setWorkspace('arch'); setTool('rect', 'line', false, false, true); }} data-testid="start-house"><Icon.roof /><span>{t('start.house')}</span></button>
        <button className="start-btn" onClick={() => runCommand('open')} data-testid="start-open"><Icon.open /><span>{t('start.open')}</span></button>
        <button className="start-btn" onClick={() => setTutorialStep(0, 'basics')} data-testid="start-tutorial"><Icon.help /><span>{t('start.tutorial')}</span></button>
      </div>
      <div className="start-sub">{t('start.examples')}</div>
      <div className="start-examples">
        {EXAMPLES.map((e) => (
          <button key={e.id} className="start-example" onClick={() => runCommand(`example.${e.id}`)} data-testid={`start-example-${e.id}`}>
            <img src={EXAMPLE_IMAGES[e.id]} alt="" width={128} height={88} />
            <span>{t(`example.${e.id}` as MessageKey)}</span>
          </button>
        ))}
      </div>
      {recent.length > 0 && (
        <>
          <div className="start-sub">{t('start.recent')}</div>
          <ul className="start-recent">
            {recent.map((r, i) => (
              <li key={r.name}>
                <button onClick={() => void openRecent(r)} data-testid={`start-recent-${i}`}>
                  <span>{r.name.replace(/\.forma$/, '')}</span>
                  <small>{when(r.at)}</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="muted small">{t('history.empty')}</p>
    </div>
  );
}

/**
 * Rollback bar (as in SolidWorks): drag it up to see and edit the model as it was at that step; new steps
 * are inserted there. Arrow keys move it, End puts it back under the last step.
 */
function RollbackBar({ listRef }: { listRef: React.RefObject<HTMLOListElement | null> }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const n = doc.features.length;
  const at = doc.rollback ?? n;
  const indexAt = (y: number) => {
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('li[data-fi]') ?? [])];
    let i = 0;
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      if (y > b.top + b.height / 2) i = Number(r.dataset.fi) + 1;
    }
    return i;
  };
  return (
    <li className={`rollback-bar ${doc.rollback !== undefined ? 'active' : ''}`} aria-hidden={false}>
      <button
        role="slider"
        aria-label={t('tree.rollback')}
        aria-valuemin={0}
        aria-valuemax={n}
        aria-valuenow={at}
        aria-valuetext={t('tree.rollbackValue', { n: at, total: n })}
        title={t('tree.rollback')}
        data-testid="rollback-bar"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const move = (ev: PointerEvent) => {
            const i = indexAt(ev.clientY);
            if (i !== (getState().doc.rollback ?? getState().doc.features.length)) setRollback(i >= n ? null : i);
          };
          const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        }}
        onKeyDown={(e) => {
          const next = e.key === 'ArrowUp' ? at - 1 : e.key === 'ArrowDown' ? at + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n : null;
          if (next === null) return;
          e.preventDefault();
          setRollback(next >= n ? null : Math.max(0, next));
          // the bar moves to another place in the list (new element): keep the keyboard on it
          requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="rollback-bar"]')?.focus());
        }}
      />
    </li>
  );
}

export function HistoryPanel() {
  const t = useT();
  const workspace = useStore((s) => s.workspace);
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const simple = useStore((s) => s.level === 'simple');
  const kernelErrors = useStore((s) => s.kernelErrors);
  const errors = useMemo(
    () => new Map([...rebuild(doc).errors.map((e) => [e.featureId, e.code] as const), ...Object.entries(kernelErrors)]),
    [doc, kernelErrors],
  );
  const listRef = useRef<HTMLOListElement>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  // standard parts from the library build from several steps: shown as one row that opens on demand
  const [openStd, setOpenStd] = useState<Set<string>>(() => new Set());
  const stdOf = useMemo(() => {
    const m = new Map<string, Part & { std: NonNullable<Part['std']> }>();
    for (const p of doc.parts ?? []) if (p.std?.features.length) for (const id of p.std.features) m.set(id, p as Part & { std: NonNullable<Part['std']> });
    return m;
  }, [doc.parts]);
  const firstOfStd = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of doc.features) {
      const p = stdOf.get(f.id);
      if (p && !m.has(p.id)) m.set(p.id, f.id);
    }
    return m;
  }, [doc.features, stdOf]);
  return (
    <aside className="panel left floating" data-testid="history">
      <h2>{t('history.title')}<PanelTools side="left" /></h2>
      {!doc.features.length && <StartCard />}
      <ol className="history" ref={listRef}>
        {doc.features.map((f, fi) => {
          const sp = stdOf.get(f.id);
          const stdErr = !!sp && sp.std.features.some((id) => errors.has(id));
          const stdOpen = !!sp && (openStd.has(sp.id) || stdErr);
          const stdFirst = !!sp && firstOfStd.get(sp.id) === f.id;
          if (sp && !stdFirst && !stdOpen) return null;
          const stdRow = sp && stdFirst && (
            <li className={`std-group ${sp.bodies.some((b) => selection.includes(b)) ? 'selected' : ''} ${stdErr ? 'has-error' : ''}`} data-testid={`stdgroup-${fi}`}>
              <button
                className={`icon-btn ghost std-toggle ${stdOpen ? 'open' : ''}`}
                onClick={() => setOpenStd((v) => {
                  const n = new Set(v);
                  if (n.has(sp.id)) n.delete(sp.id);
                  else n.add(sp.id);
                  return n;
                })}
                aria-expanded={stdOpen}
                title={t('history.stdSteps', { n: sp.std.features.length })}
                aria-label={t('history.stdSteps', { n: sp.std.features.length })}
                data-testid={`stdgroup-toggle-${fi}`}
              >
                <Icon.chevron />
              </button>
              <button className="history-item" onClick={(e) => (e.shiftKey ? sp.bodies.forEach((b) => select(b, true)) : setState({ selection: [...sp.bodies] }))} title={t('history.stdHint')}>
                <Icon.cube />
                <span className="history-name">{sp.name}</span>
                <span className="history-summary">{t('history.stdSteps', { n: sp.std.features.length })}</span>
                {stdErr && <span className="history-warn"><Icon.warn /></span>}
              </button>
              <span className="history-actions">
                <button className="icon-btn ghost" onClick={() => deleteStdPart(sp.id)} title={t('history.delete')} aria-label={t('history.delete')} data-testid={`stdgroup-delete-${fi}`}>
                  <Icon.trash />
                </button>
              </span>
            </li>
          );
          if (sp && !stdOpen) return <Fragment key={f.id}>{doc.rollback === fi && <RollbackBar listRef={listRef} />}{stdRow}</Fragment>;
          const err = errors.get(f.id);
          const off = inactiveReason(doc, f.id);
          const fmt = (v: number) => formatLength(v, unit, lang);
          const elevOf = (id: string) => {
            const sk = findFeature(doc, id);
            return isSketch(sk) ? (sk.elevation ?? 0) : 0;
          };
          const summary =
            f.type === 'rect'
              ? `${fmt(f.w)} × ${fmt(f.h)}`
              : f.type === 'circle'
                ? `r ${fmt(f.r)}`
                : f.type === 'polyline' && ellipseOf(f)
                  ? `${fmt(ellipseOf(f)!.rx)} × ${fmt(ellipseOf(f)!.ry)}`
                  : f.type === 'polyline'
                  ? fmt(f.smooth ? polylineLength(outlineOf(f).points, f.closed) : polylineLength(f.points, f.closed, f.bulges))
                  : f.type === 'fillet'
                    ? `${f.mode === 'round' ? 'R' : 'F'} ${fmt(f.radius)}`
                    : f.type === 'boolean'
                      ? t(`op.${f.op}`)
                      : f.type === 'shell'
                        ? fmt(f.thickness)
                        : f.type === 'pattern'
                          ? f.kind === 'mirror'
                            ? t('pattern.mirror')
                            : `${f.count}×`
                          : f.type === 'wall'
                            ? `${fmt(f.thickness)} · ${fmt(f.height)}`
                            : f.type === 'opening'
                              ? `${fmt(f.width)} × ${fmt(f.height)}`
                              : f.type === 'slab'
                                ? fmt(f.thickness)
                                : f.type === 'roof'
                                  ? f.kind === 'flat' ? t('roof.flat') : `${String(Math.round(f.pitch * 10) / 10).replace('.', lang === 'de' ? ',' : '.')}°`
                                  : f.type === 'dormer'
                                    ? `${t(`dormer.kind.${f.kind}`)} · ${fmt(f.width)}`
                                  : f.type === 'stair'
                                    ? `${f.steps} × ${fmt(f.height / f.steps)}`
                                    : f.type === 'revolve'
                                      ? `${f.angle}°`
                                      : f.type === 'sweep'
                                        ? t('feature.sweep')
                                      : f.type === 'hole'
                                        ? `${f.thread ?? '⌀ ' + fmt(f.diameter)}${f.depth === undefined ? ' ↧' : ' × ' + fmt(f.depth)}`
                                      : f.type === 'loft'
                                        ? f.thickness !== undefined ? `t ${fmt(f.thickness)}` : fmt(Math.abs(elevOf(f.tool) - elevOf(f.target)))
                                        : f.type === 'import'
                                          ? f.format.toUpperCase()
                                          : f.type === 'dome'
                                            ? `↑ ${fmt(f.height)}`
                                            : f.type === 'rib'
                                              ? fmt(f.thickness)
                                              : f.type === 'split'
                                                ? `${f.axis.toUpperCase()} ${fmt(f.offset)}`
                                                : f.type === 'mold'
                                                ? `${t('mold.parting')} ${fmt(f.parting)}`
                                                : f.type === 'moveface'
                                                  ? `${f.distance > 0 ? '+' : ''}${fmt(f.distance)}`
                                                  : f.type === 'pushpull' && f.frame
                                                    ? (sectionById(f.frame.section) ? sectionLabel(sectionById(f.frame.section)!, lang) : '?')
                                                  : f.type === 'pushpull' && f.sheet
                                                    ? `t ${fmt(f.sheet.thickness)}`
                                                  : f.type === 'pushpull' && f.upTo
                                                    ? `→ ${findFeature(doc, f.upTo)?.name ?? '?'}`
                                                    : fmt(f.distance);
          const FIcon = { rect: Icon.rect, circle: Icon.circle, pushpull: Icon.pushpull, fillet: Icon.fillet, boolean: Icon.boolean, shell: Icon.shell, wall: Icon.wall, slab: Icon.slab, roof: Icon.roof, dormer: Icon.roof, stair: Icon.stair, revolve: Icon.revolve, loft: Icon.loft, sweep: Icon.sweep, hole: Icon.hole, import: Icon.cube, dome: Icon.shell, rib: Icon.wall, split: Icon.split, mold: Icon.mold, moveface: Icon.pushpull, polyline: f.type === 'polyline' && f.smooth ? Icon.spline : Icon.line, opening: f.type === 'opening' && f.kind === 'window' ? Icon.window : Icon.door, pattern: f.type === 'pattern' && f.kind === 'circular' ? Icon.circular : f.type === 'pattern' && f.kind === 'mirror' ? Icon.mirror : Icon.pattern }[f.type];
          return (
            <Fragment key={f.id}>
            {doc.rollback === fi && <RollbackBar listRef={listRef} />}
            {stdRow}
            <li
              data-fi={fi}
              className={`${sp ? 'std-member ' : ''}${selection.includes(f.id) ? 'selected' : ''} ${err && !off ? 'has-error' : ''} ${off ? `off ${off}` : ''} ${dropAt === fi ? 'drop-target' : ''}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/x-forma-feature', f.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes('text/x-forma-feature')) return;
                e.preventDefault();
                setDropAt(fi);
              }}
              onDragLeave={() => setDropAt((v) => (v === fi ? null : v))}
              onDrop={(e) => {
                e.preventDefault();
                setDropAt(null);
                const id = e.dataTransfer.getData('text/x-forma-feature');
                const from = doc.features.findIndex((x) => x.id === id);
                if (id && from >= 0 && id !== f.id) reorderFeature(id, fi);
              }}
            >
              <button
                className="history-item"
                onClick={(e) => select(f.id, e.shiftKey)}
                onDoubleClick={() => f.type === 'hole' && openQuick({ kind: 'hole', featureId: f.id })}
                onKeyDown={(e) => {
                  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                  e.preventDefault();
                  reorderFeature(f.id, fi + (e.key === 'ArrowUp' ? -1 : 1));
                }}
                title={off ? t(`tree.reason.${off}`) : err ? t(`error.${err}`) : undefined}
                data-testid={`feature-${fi}`}
              >
                <FIcon />
                <span className="history-name">{f.name}</span>
                <span className="history-summary">{summary}</span>
                {err && <span className="history-warn"><Icon.warn /></span>}
              </button>
              <span className="history-actions">
                <button
                  className={`icon-btn ghost ${off === 'suppressed' ? 'on' : ''}`}
                  onClick={() => toggleSuppress([f.id])}
                  title={t(off === 'suppressed' ? 'tree.unsuppress' : 'tree.suppress')}
                  aria-label={t(off === 'suppressed' ? 'tree.unsuppress' : 'tree.suppress')}
                  aria-pressed={off === 'suppressed'}
                  data-testid={`suppress-${fi}`}
                >
                  {off === 'suppressed' ? <Icon.eyeOff /> : <Icon.eye />}
                </button>
                <button className="icon-btn ghost" onClick={() => deleteFeature(f.id)} title={t('history.delete')} aria-label={t('history.delete')}>
                  <Icon.trash />
                </button>
              </span>
              {err && !off && (
                <p className="history-error">
                  {t(`error.${err}`)}
                  <FixButton featureId={f.id} code={err} index={fi} />
                </p>
              )}
            </li>
            </Fragment>
          );
        })}
        {doc.features.length > 0 && doc.rollback === undefined && <RollbackBar listRef={listRef} />}
      </ol>
      {workspace === 'arch' && <StoreysSection />}
      {workspace === 'arch' && !simple && <RoiguardSection />}
      {!simple && (
        <>
          <ViewsSection />
          <VersionsSection />
          <PartsSection />
          <VariablesSection />
          <LayersSection />
        </>
      )}
    </aside>
  );
}

/** One sentence on what a command does, in everyday words. */
export function commandText(id: string, t: ReturnType<typeof useT>): string {
  for (const key of [`cat.${id}`, `tip.${id}`, `cat.${id.split('.')[0]}`]) {
    const s = t(key);
    if (s !== key) return s;
  }
  return '';
}

/** The word engineers use for it, shown in Pro next to the everyday name ("Extrudieren" for "Hochziehen"). */
export function termOf(id: string, t: ReturnType<typeof useT>): string {
  const s = t(`term.${id}`);
  return s === `term.${id}` ? '' : s;
}

function CommandPicture({ id }: { id: string }) {
  const example = EXAMPLES.find((e) => `example.${e.id}` === id);
  if (example) return <img className="pic" src={EXAMPLE_IMAGES[example.id]} alt="" loading="lazy" />;
  return hasPicture(id) ? <Picture id={id} /> : <span className="pic" />;
}

export function CommandPalette() {
  const t = useT();
  const simple = useStore((x) => x.level === 'simple');
  const open = useStore((s) => s.paletteOpen);
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const cmds = useMemo(() => searchCommands(q, (k) => t(k)), [q, t]);
  // questions also find help articles ("wie mache ich eine Bohrung")
  const topics = useMemo(() => (q.trim().length > 2 ? searchHelp(questionWords(q), (k) => t(k)).slice(0, 4) : []), [q, t]);
  // nothing typed: every function, grouped (Sketch, Solids, Modify, …) so it can be browsed
  const browsing = !q.trim();
  const results: ({ kind: 'cmd'; id: string; title: MessageKey; shortcut?: string; group?: MessageKey } | { kind: 'help'; id: string; title: MessageKey; group?: undefined })[] = browsing
    ? groupedCommands().flatMap((g) => g.items.map((c, i) => ({ kind: 'cmd' as const, id: c.id, title: c.title, shortcut: c.shortcut, group: i === 0 ? g.title : undefined })))
    : [...cmds.map((c) => ({ kind: 'cmd' as const, id: c.id, title: c.title, shortcut: c.shortcut })), ...topics.map((h) => ({ kind: 'help' as const, id: h.id, title: h.title }))];
  // before the next key press, so nothing typed right after Ctrl+K gets lost
  useLayoutEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
      inputRef.current?.focus();
    }
  }, [open]);
  const listRef = useRef<HTMLUListElement>(null);
  if (!open) return null;
  const move = (by: number) => {
    const next = Math.max(0, Math.min(results.length - 1, idx + by));
    setIdx(next);
    listRef.current?.querySelectorAll('button')[next]?.scrollIntoView({ block: 'nearest' });
  };
  const close = () => setState({ paletteOpen: false });
  const run = (r: (typeof results)[number]) => {
    close();
    if (r.kind === 'help') setState({ helpOpen: true, helpTopic: r.id });
    else runCommand(r.id);
  };
  return (
    <div className="overlay" onMouseDown={close}>
      <div className={`palette ${browsing ? 'wide' : ''}`} role="dialog" aria-label={t('top.commands')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-input">
          <Icon.search />
          <input
            ref={inputRef}
            data-testid="palette-input"
            value={q}
            placeholder={t('cmd.palette.placeholder')}
            onChange={(e) => {
              setQ(e.target.value);
              setIdx(0);
            }}
            onKeyDown={(e) => {
              // in the catalogue up and down move a row, left and right one picture
              const row = browsing && listRef.current ? getComputedStyle(listRef.current).gridTemplateColumns.split(' ').length : 1;
              if (e.key === 'ArrowDown') move(row);
              else if (e.key === 'ArrowUp') move(-row);
              else if (browsing && e.key === 'ArrowRight') move(1);
              else if (browsing && e.key === 'ArrowLeft') move(-1);
              else if (e.key === 'Enter' && results[idx]) run(results[idx]);
              else if (e.key === 'Escape') close();
              else return;
              e.preventDefault();
            }}
          />
        </div>
        {browsing && <PictureDefs />}
        <ul className={`palette-list ${browsing ? 'catalog' : ''}`} ref={listRef}>
          {results.map((c, i) => (
            <Fragment key={`${c.kind}-${c.id}`}>
            {browsing && c.group && <li className="palette-group" data-testid="palette-group" id={`cat-${i}`}>{t(c.group)}</li>}
            <li>
              {c.kind === 'help' && (i === 0 || results[i - 1].kind !== 'help') && <div className="palette-group">{t('palette.help')}</div>}
              <button className={i === idx ? 'active' : ''} onMouseEnter={() => setIdx(i)} onClick={() => run(c)} data-testid={c.kind === 'help' ? `palette-help-${c.id}` : undefined}>
                {c.kind === 'help' ? (
                  <span><Icon.help />{t(c.title)}</span>
                ) : (
                  <>
                    <CommandPicture id={c.id} />
                    <span className="cat-text">
                      <strong>{t(c.title)}</strong>
                      {!simple && termOf(c.id, t) && <em>{termOf(c.id, t)}</em>}
                      <small>{commandText(c.id, t)}</small>
                    </span>
                  </>
                )}
                {c.kind === 'cmd' && c.shortcut && <kbd>{c.shortcut}</kbd>}
              </button>
            </li>
            </Fragment>
          ))}
          {!results.length && <li className="muted pad">{t('cmd.palette.none')}</li>}
        </ul>
      </div>
    </div>
  );
}

export function Tutorial() {
  const t = useT();
  const step = useStore((s) => s.tutorialStep);
  const id = useStore((s) => s.tutorialId);
  const st = useStore((s) => s);
  const tut = tutorialById(id);
  useEffect(() => {
    if (step === null) return;
    const check = tut.done[step];
    if (check && check(st)) setTutorialStep(step + 1);
  }, [step, st, tut]);
  if (step === null) return null;
  const n = tut.steps.length;
  const last = step >= n - 1;
  return (
    <div className="tutorial floating" data-testid="tutorial" data-tutorial={tut.id}>
      <div className="tutorial-head">
        <strong>{t(tut.title)}</strong>
        <span className="muted">{t('tutorial.step', { i: Math.min(step, n - 1) + 1, n })}</span>
      </div>
      <div className="progress"><div style={{ width: `${((Math.min(step, n - 1) + 1) / n) * 100}%` }} /></div>
      <p>{t(tut.steps[Math.min(step, n - 1)])}</p>
      <button className="btn" onClick={() => setTutorialStep(null)}>{t(last ? 'tutorial.done' : 'tutorial.skip')}</button>
    </div>
  );
}

type HelpTab = 'topics' | 'tutorials' | 'keys';

/** Shortcut list in the help: search, click a key to give the command a new one, × removes it. */
function KeyList() {
  const t = useT();
  useKeys();
  const [query, setQuery] = useState('');
  const [capture, setCapture] = useState<string | null>(null);
  useEffect(() => {
    if (!capture) return;
    setState({ keyCapture: true });
    const onKey = (e: KeyboardEvent) => {
      const combo = comboFromEvent(e);
      if (!combo) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setCapture(null);
      if (combo === 'Escape') return;
      if (combo === 'Ctrl+K') return toast(t('keys.reserved', { key: combo }), 'error');
      const lost = setKey(capture, combo);
      const name = (id: string) => t(commands.find((c) => c.id === id)!.title);
      toast(lost ? t('keys.moved', { key: keyOf(capture) ?? combo, name: name(capture), other: name(lost) }) : t('keys.set', { key: keyOf(capture) ?? combo, name: name(capture) }));
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      setState({ keyCapture: false });
    };
  }, [capture, t]);
  const q = query.trim().toLowerCase();
  const list = groupedCommands()
    .flatMap((g) => g.items)
    .filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i)
    .filter((c) => !q || t(c.title).toLowerCase().includes(q) || c.keywords.includes(q) || (c.shortcut ?? '').toLowerCase() === q)
    .sort((a, b) => Number(!a.shortcut) - Number(!b.shortcut));
  return (
    <>
      <div className="keys-head">
        <h3>{t('help.shortcuts')}</h3>
        <button className="btn ghost small" onClick={resetKeys} data-testid="keys-reset">{t('keys.reset')}</button>
      </div>
      <p className="muted small">{t('keys.howto')}</p>
      <input className="help-search keys-search" type="search" value={query} placeholder={t('keys.search')} aria-label={t('keys.search')} onChange={(e) => setQuery(e.target.value)} data-testid="keys-search" />
      <ul className="shortcut-list">
        {!q && (
          <li>
            <span>{t('top.commands')}</span>
            <kbd>Ctrl+K</kbd>
          </li>
        )}
        {list.map((c) => (
          <li key={c.id} className={isCustom(c.id) ? 'custom' : ''}>
            <span>{t(c.title)}</span>
            <span className="key-cell">
              <button className={`key-btn ${capture === c.id ? 'capturing' : ''}`} onClick={() => setCapture(capture === c.id ? null : c.id)} title={t('keys.change')} data-testid={`key-${c.id}`}>
                {capture === c.id ? t('keys.press') : c.shortcut ? <kbd>{c.shortcut}</kbd> : <span className="muted">–</span>}
              </button>
              {c.shortcut && capture !== c.id ? <button className="key-clear" onClick={() => setKey(c.id, null)} title={t('keys.clear')} aria-label={t('keys.clear')} data-testid={`key-clear-${c.id}`}>×</button> : <span className="key-clear-space" />}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function HelpDialog() {
  const t = useT();
  const open = useStore((s) => s.helpOpen);
  const nav = useStore((s) => s.navPreset);
  const [tab, setTab] = useState<HelpTab>('topics');
  const [query, setQuery] = useState('');
  const [topicId, setTopicId] = useState(HELP_TOPICS[0].id);
  const wanted = useStore((s) => s.helpTopic);
  useEffect(() => {
    if (!open || !wanted) return;
    setTab('topics');
    setQuery('');
    setTopicId(wanted);
    setState({ helpTopic: null });
  }, [open, wanted]);
  const found = useMemo(() => searchHelp(query, (k) => t(k)), [query, t]);
  if (!open) return null;
  const close = () => setState({ helpOpen: false });
  const topic = found.find((x) => x.id === topicId) ?? found[0];
  return (
    <div className="overlay overlay-top" onMouseDown={close}>
      <div className="dialog help-center" role="dialog" aria-label={t('help.title')} onMouseDown={(e) => e.stopPropagation()} data-testid="help-center">
        <div className="help-head">
          <h2>{t('help.title')}</h2>
          <div className="chips" role="tablist">
            {(['topics', 'tutorials', 'keys'] as const).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)} data-testid={`help-tab-${k}`}>
                {t(k === 'topics' ? 'help.tabTopics' : k === 'tutorials' ? 'help.tabTutorials' : 'help.tabKeys')}
              </button>
            ))}
          </div>
        </div>
        {tab === 'topics' && (
          <div className="help-body">
            <nav className="help-nav">
              <input className="help-search" type="search" placeholder={t('help.search')} aria-label={t('help.search')} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus data-testid="help-search" />
              {HELP_CATEGORIES.map((cat) => {
                const list = found.filter((x) => x.cat === cat);
                if (!list.length) return null;
                return (
                  <div key={cat} className="help-cat">
                    <div className="section-label">{t(`help.cat.${cat}`)}</div>
                    {list.map((x) => (
                      <button key={x.id} className={`help-link ${topic?.id === x.id ? 'on' : ''}`} onClick={() => setTopicId(x.id)} data-testid={`help-topic-${x.id}`}>{t(x.title)}</button>
                    ))}
                  </div>
                );
              })}
              {!found.length && <p className="muted small" data-testid="help-empty">{t('help.noResults')}</p>}
            </nav>
            {topic && (
              <article className="help-article" data-testid="help-article">
                <h3>{t(topic.title)}</h3>
                {topic.strip && (
                  <ol className="help-strip" data-testid="help-strip">
                    {[1, 2, 3].map((n) => (
                      <li key={n}>
                        <img src={HELP_PICTURES[`../assets/help/${topic.strip}-${n}.webp`]} width={560} height={360} alt="" loading="lazy" />
                        <span>{t(`help.strip.${topic.strip}.${n}`)}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <p>{t(topic.text)}</p>
                {topic.command && (
                  <button className="btn" onClick={() => { close(); runCommand(topic.command!); }} data-testid="help-try">{t('help.tryIt')}: {t(commands.find((c) => c.id === topic.command)?.title ?? 'help.tryIt')}</button>
                )}
              </article>
            )}
          </div>
        )}
        {tab === 'tutorials' && (
          <div className="tutorial-cards">
            {TUTORIALS.map((tu) => (
              <div key={tu.id} className="tutorial-card" data-testid={`tutorial-card-${tu.id}`}>
                <strong>{t(tu.title)}</strong>
                <p>{t(tu.intro)}</p>
                <div className="tutorial-card-foot">
                  <span className="muted small">{t('tutorials.steps', { n: tu.steps.length - 1 })}</span>
                  <button className="btn primary" onClick={() => setTutorialStep(0, tu.id)} data-testid={`tutorial-start-${tu.id}`}>{t('tutorials.start')}</button>
                </div>
              </div>
            ))}
          </div>
        )}
        {tab === 'keys' && (
          <div className="help-keys">
            <h3>{t('help.navigation')}</h3>
            <p>{t(`nav.${nav}`)}</p>
            <div className="chips">
              {(['forma', 'solidworks', 'fusion', 'autocad', 'blender', 'sketchup'] as const).map((p) => (
                <button key={p} className={`chip ${nav === p ? 'on' : ''}`} onClick={() => runCommand(`nav.${p}`)}>
                  {p === 'forma' ? 'FORMA' : p === 'solidworks' ? 'SolidWorks' : p === 'autocad' ? 'AutoCAD' : p[0].toUpperCase() + p.slice(1)}
                </button>
              ))}
            </div>
            <KeyList />
          </div>
        )}
        <div className="dialog-actions">
          <button className="btn primary" onClick={close} data-testid="help-close">{t('help.close')}</button>
        </div>
      </div>
    </div>
  );
}

export function ToastView() {
  const toast = useStore((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const h = setTimeout(() => setVisible(false), toast.kind === 'error' ? 5000 : 2800);
    return () => clearTimeout(h);
  }, [toast]);
  if (!toast || !visible) return null;
  return (
    <div className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'} key={toast.id}>
      {toast.text}
    </div>
  );
}


/** Radial quick menu (right-click). Items depend on the selection. */
/** The 3–6 actions that fit the selection, shown right above it (below it if there is no room). */
export function selectionActions(doc: import('../core/model').FormaDocument, selection: string[]): string[] {
  const feats = selection.map((id) => findFeature(doc, id)).filter((f): f is Feature => !!f);
  if (!feats.length) return [];
  const body = (f: Feature) => ['pushpull', 'revolve', 'loft', 'sweep', 'boolean', 'shell', 'pattern', 'fillet', 'hole'].includes(f.type);
  if (feats.length === 2 && feats.every(body)) return ['union', 'subtract', 'intersect', 'delete'];
  if (feats.length > 1) return ['delete'];
  const f = feats[0];
  if (isSketch(f)) return f.type === 'polyline' && !f.closed ? (f.face && !f.face.tilt ? ['rib', 'tool.offset', 'delete'] : ['tool.offset', 'sweep', 'delete']) : ['tool.pushpull', 'revolve', 'tool.offset', 'delete'];
  if (body(f)) return ['sketch', 'fillet', 'tool.hole', 'shell', 'mirror', 'circularPattern', 'delete'];
  if (f.type === 'wall') return f.closed ? ['tool.door', 'tool.window', 'floorSlab', 'roof', 'delete'] : ['tool.door', 'tool.window', 'delete'];
  return [];
}

const ACTION_ICONS: Record<string, () => React.JSX.Element> = {
  union: Icon.boolean, subtract: Icon.boolean, intersect: Icon.boolean, delete: Icon.trash,
  'tool.offset': Icon.offset, sweep: Icon.sweep, 'tool.pushpull': Icon.pushpull, revolve: Icon.revolve,
  sketch: Icon.rect, fillet: Icon.fillet, 'tool.hole': Icon.hole, shell: Icon.shell, mirror: Icon.mirror, circularPattern: Icon.circular,
  'tool.door': Icon.door, 'tool.window': Icon.window, floorSlab: Icon.slab, roof: Icon.roof,
};

export function ActionBar() {
  const t = useT();
  useKeys();
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  const busy = useStore((s) => !!s.draft || s.tool !== 'select' || !!s.edgePick || !!s.quick || !!s.contextMenu || s.subSel.length > 0);
  const rect = useSyncExternalStore(selectionRect.subscribe, selectionRect.get);
  const ids = useMemo(() => selectionActions(doc, selection), [doc, selection]);
  const unit = useStore((s) => s.displayUnit);
  const lang = useStore((s) => s.lang);
  const lastFace = useStore((s) => s.lastFace);
  const phone = isPhone();
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [selection]);
  const ref = useRef<HTMLDivElement>(null);
  // like SolidWorks' context toolbar: fades out as the mouse moves away, comes back when it nears
  const sheetPx = useStore((x) => x.sheetPx);
  const [fade, setFade] = useState(1);
  // where the body was clicked: the bar stays in full view while the mouse is there
  const click = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
        const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
        const c = click.current;
        const d = Math.min(Math.hypot(dx, dy), c ? Math.hypot(c.x - e.clientX, c.y - e.clientY) : Infinity);
        setFade(d > 180 ? 0 : 1); // there or gone: half faded text cannot be read
      });
    };
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  const byClick = lastFace && lastFace.body === selection[0];
  useEffect(() => {
    click.current = byClick ? pointerAt() : null;
    setFade(1);
  }, [selection, byClick]);
  // the real width is known once the bar is there
  const shown = !busy && !!rect && ids.length >= 2;
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (shown && ref.current && ref.current.offsetWidth !== width) setWidth(ref.current.offsetWidth);
  });
  if (!shown || !rect) return null;
  const w = width || ids.length * 40;
  const cx = (rect.x0 + rect.x1) / 2;
  const left = Math.min(Math.max(cx - w / 2, 8), window.innerWidth - w - 8);
  // above the selection and clear of its dimension lines (they sit ~26 px outside the edge); under the top bar there is no room → below it
  // on a phone the property sheet takes the lower part, the bar stays above it
  const lowest = window.innerHeight - 140 - (phone ? sheetPx : 0);
  const above = [rect.y0 - 92, rect.y0 - 52].find((y) => y > 64);
  let top = Math.min(above ?? rect.y1 + 12, lowest);
  // on a big body its edge is far from the mouse: the bar comes to the click, below it (the pull arrow is there too)
  const at = byClick ? pointerAt() : null;
  const near = click.current ?? at;
  if (near && !phone && Math.max(top - near.y, near.y - top - 44) > 180) top = Math.min(near.y + 40, lowest);
  // the size of the clicked face, the three likeliest tools with their name, the rest behind the dots
  const dim = selection.length === 1 ? faceDim(doc, selection[0], lastFace?.body === selection[0] ? lastFace.pull?.face : undefined) : null;
  const main = ids.filter((id) => id !== 'delete').slice(0, 3);
  const rest = ids.filter((id) => id !== 'delete' && !main.includes(id));
  const items = [...main, ...(all ? rest : []), ...(ids.includes('delete') ? ['delete'] : [])].map((id) => commands.find((c) => c.id === id)!).filter(Boolean);
  return (
    <div ref={ref} className={`action-bar floating ${fade < 0.15 ? 'faded' : ''}`} style={{ left, top, opacity: fade }} data-fade={fade < 0.15 ? 'out' : 'in'} role="toolbar" aria-label={t('actions.label')} data-testid="action-bar">
      {dim && (
        <LengthInline
          key={`${selection[0]}-${dim.key}`}
          label={t(`face.${dim.key}`)}
          value={dim.value}
          unit={unit}
          lang={lang}
          testId="face-dim"
          onChange={(v) => {
            const e = dim.set(v);
            editFeature(e.id, e.patch);
          }}
        />
      )}
      {items.map((c) => {
        const I = ACTION_ICONS[c.id] ?? Icon.select;
        return (
          <button key={c.id} className={`icon-btn ${c.id === 'delete' ? 'danger' : ''} ${main.includes(c.id) && !phone ? 'named' : ''}`} onClick={() => runCommand(c.id)} title={t(c.title)} data-tip-key={c.shortcut} data-tip-desc={c.id === 'sketch' ? t('tip.sketch') : undefined} aria-label={t(c.title)} data-testid={`action-${c.id}`}>
            <I />
            {main.includes(c.id) && !phone && <span>{t(`act.${c.id}`)}</span>}
          </button>
        );
      })}
      {rest.length > 0 && !all && <button className="icon-btn" onClick={() => setAll(true)} title={t('actions.more')} aria-label={t('actions.more')} data-testid="action-more"><Icon.more /></button>}
      <button className="icon-btn" onClick={() => (phone ? setState({ panelsHidden: true }) : openSide('right', true))} title={t('side.openRight')} aria-label={t('side.openRight')} data-testid="action-settings"><Icon.sliders /></button>
    </div>
  );
}

export function ContextMenu() {
  const t = useT();
  const menu = useStore((s) => s.contextMenu);
  const hasSelection = useStore((s) => s.selection.length > 0);
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setState({ contextMenu: null });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);
  if (!menu) return null;
  const fitting = selectionActions(doc, selection);
  const ids = menu.plane
    ? [`sketch.${menu.plane}`, `view.${menu.plane}`, 'zoomFit', 'showPlanes']
    : hasSelection
    ? [...fitting, ...['zoomFit', 'undo'].filter(() => fitting.length < 7)].slice(0, 8).concat(fitting.length ? [] : ['tool.pushpull', 'delete', 'view.top', 'tool.select'])
    : ['tool.line', 'tool.arc', 'tool.rect', 'tool.circle', 'tool.pushpull', 'zoomFit', 'view.iso', 'undo'];
  const items = ids.map((id) => commands.find((c) => c.id === id)!).filter(Boolean);
  const RX = items.length > 6 ? 140 : 120;
  const RY = items.length > 6 ? 105 : 90;
  return (
    <div className="ctx-overlay" onMouseDown={() => setState({ contextMenu: null })} onContextMenu={(e) => e.preventDefault()}>
      <div className="ctx" style={{ left: menu.x, top: menu.y }} role="menu" aria-label={t('ctx.title')} data-testid="context-menu">
        <button className="ctx-center" onMouseDown={(e) => e.stopPropagation()} onClick={() => setState({ contextMenu: null })} aria-label={t('ctx.close')}>
          ×
        </button>
        {items.map((c, i) => {
          const a = (i / items.length) * Math.PI * 2 - Math.PI / 2;
          return (
            <button
              key={c.id}
              role="menuitem"
              className="ctx-item"
              style={{ transform: `translate(${Math.cos(a) * RX}px, ${Math.sin(a) * RY}px)` }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => runContextItem(c.id)}
            >
              {t(c.title)}
              {c.shortcut && <kbd>{c.shortcut}</kbd>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
