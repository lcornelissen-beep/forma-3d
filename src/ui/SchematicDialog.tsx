import { useMemo } from 'react';
import { downloadSchematic, printSchematic } from '../app/commands';
import { schematic } from '../core/schematic';
import { setState, useStore } from '../core/store';
import { useT } from './useT';

/** The circuit diagram of the machine: sheet tabs, the sheet, print (PDF) and SVG download. */
export function SchematicDialog() {
  const t = useT();
  const sch = useStore((s) => s.schematic);
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => (s.lang === 'en' ? 'en' : 'de'));
  const result = useMemo(() => (sch.open ? schematic(doc, lang) : null), [sch.open, doc, lang]);
  if (!sch.open || !result) return null;
  const n = Math.min(sch.sheet, result.sheets.length - 1);
  const close = () => setState({ schematic: { open: false, sheet: 0 } });
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.sheets[n].svg)}`;
  return (
    <div className="overlay overlay-top" onMouseDown={close}>
      <div className="dialog drawing-dialog" role="dialog" aria-label={t('schematic.title')} onMouseDown={(e) => e.stopPropagation()} data-testid="schematic-dialog">
        <h2>{t('schematic.title')}</h2>
        <div className="sheet-pages" role="tablist" aria-label={t('schematic.sheets')}>
          {result.sheets.map((s, i) => (
            <button key={i} role="tab" aria-selected={i === n} className={`chip ${i === n ? 'on' : ''}`} onClick={() => setState({ schematic: { open: true, sheet: i } })} data-testid={`schematic-sheet-${i}`}>
              {t('schematic.sheet', { n: i + 1, name: s.title })}
            </button>
          ))}
        </div>
        <img className="drawing-sheet" src={url} alt={result.sheets[n].title} data-testid="schematic-svg" />
        <p className="muted small">{t('schematic.note')}</p>
        <div className="dialog-actions">
          <button className="btn" onClick={printSchematic} data-testid="schematic-print">{t('schematic.print')}</button>
          <button className="btn" onClick={downloadSchematic} data-testid="schematic-download">{t('schematic.download')}</button>
          <button className="btn primary" onClick={close} data-testid="schematic-close">{t('help.close')}</button>
        </div>
      </div>
    </div>
  );
}
