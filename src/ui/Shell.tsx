import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { cancelDraft, finishDraft, getState, openSide, setLevel, setPinned, setState, useStore, type AppState } from '../core/store';
import { niceRound } from '../core/draft';
import { faceHandle } from '../viewport/Viewport';
import { rebuild } from '../core/rebuild';
import { Icon } from './icons';
import { SHEET_STOPS, sheetStop } from './sheet';
import { useT } from './useT';

/** A window that is only downloaded the first time it opens; afterwards it stays, so its fields keep their values. */
export function OnDemand({ when, children }: { when: (s: AppState) => boolean; children: React.ReactNode }) {
  const open = useStore(when);
  const [used, setUsed] = useState(open);
  useEffect(() => {
    if (open) setUsed(true);
  }, [open]);
  return open || used ? <Suspense fallback={null}>{children}</Suspense> : null;
}

/** Closed side panels leave a small tab at the edge; a click opens the panel, the pin keeps both open. */
export function SideTab({ side }: { side: 'left' | 'right' }) {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const kernelErrors = useStore((s) => s.kernelErrors);
  const bad = side === 'left' && (rebuild(doc).errors.length > 0 || Object.keys(kernelErrors).length > 0);
  if (!doc.features.length) return null;
  return (
    <button className={`side-tab ${side} floating`} onClick={() => openSide(side, true)} title={t(side === 'left' ? 'side.openLeft' : 'side.openRight')} data-testid={`side-${side}`}>
      {side === 'left' ? <Icon.clock /> : <Icon.sliders />}
      <span>{t(side === 'left' ? 'history.title' : 'props.title')}</span>
      {side === 'left' && <span className="count">{doc.features.length}</span>}
      {bad && <span className="history-warn" title={t('side.errors')}><Icon.warn /></span>}
    </button>
  );
}

/** Pin and close buttons in the corner of a side panel. */
export function PanelTools({ side }: { side: 'left' | 'right' }) {
  const t = useT();
  const pinned = useStore((s) => s.pinned);
  return (
    <span className="panel-tools">
      <button className={`icon-btn small ${pinned ? 'on' : ''}`} aria-pressed={pinned} onClick={() => setPinned(!pinned)} title={t(pinned ? 'side.unpin' : 'side.pin')} aria-label={t(pinned ? 'side.unpin' : 'side.pin')} data-testid={`pin-${side}`}><Icon.pin /></button>
      {!pinned && <button className="icon-btn small" onClick={() => openSide(side, false)} title={t('side.close')} aria-label={t('side.close')} data-testid={`side-close-${side}`}>×</button>}
    </span>
  );
}

/** Everyday tools or everything. */
export function LevelSwitch() {
  const t = useT();
  const level = useStore((s) => s.level);
  return (
    <div className="workspace-switch level-switch" role="group" aria-label={t('level.label')}>
      {(['simple', 'pro'] as const).map((l) => (
        <button key={l} className={level === l ? 'on' : ''} aria-pressed={level === l} title={t(`level.${l}.tip`)} onClick={() => setLevel(l)} data-testid={`level-${l}`}>{t(`level.${l}`)}</button>
      ))}
    </div>
  );
}

const LENGTH = 46;
/** The arrow starts this far from the clicked point: a second click or drag there still reaches the body. */
const GAP = 16;

/** Arrow on the clicked face: drag it to pull the face, with the size shown live at the mouse. */
export function FaceArrow() {
  const t = useT();
  const h = useSyncExternalStore(faceHandle.subscribe, faceHandle.get);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  if (!h) return null;
  const l = Math.hypot(h.dx, h.dy) || 1;
  const ux = h.dx / l;
  const uy = h.dy / l;
  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    const pull = getState().lastFace?.pull;
    if (e.button !== 0 || !pull) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, dx: h.dx, dy: h.dy };
    setState({ draft: { kind: 'pushpull', targetId: pull.targetId, face: pull.face, delta: 0 }, hint: 'hint.pushpull.drag' });
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const draft = getState().draft;
    if (!d || draft?.kind !== 'pushpull') return;
    const l2 = d.dx * d.dx + d.dy * d.dy;
    const raw = ((e.clientX - d.x) * d.dx + (e.clientY - d.y) * d.dy) / l2;
    // round steps that are a few pixels wide: millimetres on a part, centimetres on a house
    const step = niceRound(4 / Math.sqrt(l2));
    setState({ draft: { ...draft, delta: Math.round(raw / step) * step } });
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    const s = getState();
    if (!d || s.draft?.kind !== 'pushpull') return;
    const { delta } = s.draft;
    const { selection, lastFace } = s;
    if (Math.abs(delta) < 1e-9) return cancelDraft();
    if (!finishDraft()) return cancelDraft();
    // the arrow stays on the face it moved
    setState({
      tool: 'select',
      hint: null,
      selection,
      lastFace: lastFace && { ...lastFace, point: lastFace.point.map((v, i) => v + lastFace.normal[i] * delta) as [number, number, number] },
    });
  };
  return (
    <button
      className="face-arrow"
      style={{ left: h.x + ux * GAP, top: h.y + uy * GAP, transform: `rotate(${Math.atan2(uy, ux)}rad)` }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        drag.current = null;
        cancelDraft();
      }}
      aria-label={t('face.pull')}
      data-testid="face-arrow"
    >
      <svg width={LENGTH + 14} height="28" viewBox={`0 0 ${LENGTH + 14} 28`} aria-hidden="true">
        <circle cx="5" cy="14" r="4" />
        <path d={`M8 14H${LENGTH - 4}`} />
        <path className="head" d={`M${LENGTH - 6} 5L${LENGTH + 12} 14L${LENGTH - 6} 23Z`} />
      </svg>
    </button>
  );
}

/** Phone: the properties come as a sheet from below that can be pulled to three heights; the model moves up with it. */
export function PhoneSheet({ children }: { children: ReactNode }) {
  const t = useT();
  const [stop, setStop] = useState(1);
  const [share, setShare] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; from: number; last: number; at: number; speed: number; moved: boolean } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const px = Math.round(el.querySelector('.panel') ? el.offsetHeight : 0);
      if (!drag.current && px !== getState().sheetPx) setState({ sheetPx: px });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      setState({ sheetPx: 0 });
    };
  }, []);
  const settle = () => box.current && setState({ sheetPx: box.current.offsetHeight });
  return (
    <div ref={box} className={`sheet ${share === null ? '' : 'dragging'}`} style={{ '--sheet': `${(share ?? SHEET_STOPS[stop]) * 100}dvh` } as CSSProperties} data-stop={stop} data-testid="sheet">
      <button
        className="sheet-grip"
        aria-label={t('sheet.grip')}
        data-testid="sheet-grip"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const from = Math.min(SHEET_STOPS[stop], (box.current?.offsetHeight ?? 0) / window.innerHeight);
          drag.current = { y: e.clientY, from, last: e.clientY, at: e.timeStamp, speed: 0, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          if (Math.abs(e.clientY - d.y) > 4) d.moved = true;
          if (e.timeStamp > d.at) d.speed = (d.last - e.clientY) / (e.timeStamp - d.at);
          d.last = e.clientY;
          d.at = e.timeStamp;
          if (d.moved) setShare(Math.max(0.08, Math.min(0.78, d.from + (d.y - e.clientY) / window.innerHeight)));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          setStop(d.moved ? sheetStop(d.from + (d.y - e.clientY) / window.innerHeight, e.timeStamp - d.at > 80 ? 0 : d.speed) : stop === 1 ? 2 : 1);
          setShare(null);
          requestAnimationFrame(settle);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setShare(null);
        }}
      />
      {children}
    </div>
  );
}
