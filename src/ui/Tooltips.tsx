import { useEffect, useState } from 'react';

/**
 * FORMA's own tooltips instead of the browser's: after 500 ms on a button, at once when moving on from
 * one tooltip to the next. Shows the name (`title`), the key (`data-tip-key`, or "(X)" at the end of
 * the title) and a one-line explanation (`data-tip-desc`). The title is put back when the mouse leaves,
 * so screen readers and tests still find it.
 */
interface Tip {
  text: string;
  key?: string;
  desc?: string;
  x: number;
  y: number;
  below: boolean;
}

const DELAY = 500;

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    let el: HTMLElement | null = null;
    let title: string | null = null;
    let timer = 0;
    let shownAt = 0;
    let lastHidden = -Infinity;
    const restore = () => {
      if (el && title !== null && !el.hasAttribute('title')) el.setAttribute('title', title);
      el = null;
      title = null;
    };
    const hide = () => {
      window.clearTimeout(timer);
      if (shownAt) lastHidden = performance.now();
      shownAt = 0;
      restore();
      setTip(null);
    };
    const show = () => {
      if (!el || !el.isConnected || title === null) return;
      const r = el.getBoundingClientRect();
      let text = title;
      let key = el.dataset.tipKey || undefined;
      const m = !key && /^(.*) \(([^()]+)\)$/.exec(title);
      if (m) {
        text = m[1];
        key = m[2];
      }
      const below = r.top + r.height / 2 < window.innerHeight / 2;
      shownAt = performance.now();
      const desc = el.dataset.tipDesc || undefined;
      const half = desc ? 140 : 100;
      const x = Math.min(Math.max(r.left + r.width / 2, half + 8), window.innerWidth - half - 8);
      setTip({ text, key, desc, x, y: below ? r.bottom + 8 : r.top - 8, below });
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      // still inside the element whose tip is on (its title is taken away meanwhile)
      if (el && el.contains(e.target as Node)) return;
      const next = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[title]') ?? null;
      const quick = shownAt > 0 || performance.now() - lastHidden < 300;
      hide();
      if (!next) return;
      const tt = next.getAttribute('title');
      if (!tt) return;
      el = next;
      title = tt;
      // no browser tooltip on top of ours
      next.removeAttribute('title');
      if (!next.hasAttribute('aria-label') && !next.textContent?.trim()) next.setAttribute('aria-label', tt);
      timer = window.setTimeout(show, quick ? 0 : DELAY);
    };
    const out = (e: PointerEvent) => {
      if (el && (!e.relatedTarget || !el.contains(e.relatedTarget as Node))) hide();
    };
    const away = () => hide();
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerout', out);
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', away, true);
    window.addEventListener('blur', away);
    window.addEventListener('scroll', away, true);
    return () => {
      hide();
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerout', out);
      document.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', away, true);
      window.removeEventListener('blur', away);
      window.removeEventListener('scroll', away, true);
    };
  }, []);
  if (!tip) return null;
  return (
    <div className={`tooltip ${tip.below ? 'below' : 'above'} ${tip.desc ? 'wide' : ''}`} style={{ left: tip.x, top: tip.y }} role="tooltip" data-testid="tooltip">
      <div className="tooltip-head">
        <strong>{tip.text}</strong>
        {tip.key && <kbd>{tip.key}</kbd>}
      </div>
      {tip.desc && <p>{tip.desc}</p>}
    </div>
  );
}
