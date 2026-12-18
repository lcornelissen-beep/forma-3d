import { useMemo } from 'react';
import { currentSheets, downloadSchematic, exportCableCsv, exportLineList, printSchematic } from '../app/commands';
import { setState, useStore } from '../core/store';
import { useT } from './useT';

/** The circuit diagram of the machine: sheet tabs, the sheet, print (PDF) and SVG download. */
export function SchematicDialog() {
  const t = useT();
  const sch = useStore((s) => s.schematic);
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => (s.lang === 'en' ? 'en' : 'de'));
  const pid = sch.kind === 'pid';
  const sheets = useMemo(() => (sch.open ? currentSheets() : []), [sch.open, sch.kind, doc, lang]);
  if (!sch.open || !sheets.length) return null;
  const n = Math.min(sch.sheet, sheets.length - 1);
  const close = () => setState({ schematic: { open: false, sheet: 0, kind: sch.kind } });
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheets[n].svg)}`;
  const title = t(pid ? 'pid.title' : 'schematic.title');
  return (
    <div className="overlay overlay-top" onMouseDown={close}>
      <div className="dialog drawing-dialog schematic-dialog" role="dialog" aria-label={title} onMouseDown={(e) => e.stopPropagation()} data-testid="schematic-dialog">
        <h2>{title}</h2>
        <div className="sheet-pages" role="tablist" aria-label={t('schematic.sheets')}>
          {sheets.map((s, i) => (
            <button key={i} role="tab" aria-selected={i === n} className={`chip ${i === n ? 'on' : ''}`} onClick={() => setState({ schematic: { open: true, sheet: i, kind: sch.kind } })} data-testid={`schematic-sheet-${i}`}>
              {t('schematic.sheet', { n: i + 1, name: s.title })}
            </button>
          ))}
        </div>
        <img className="drawing-sheet" src={url} alt={sheets[n].title} data-testid="schematic-svg" />
        <p className="muted small">{t(pid ? 'pid.note' : 'schematic.note')}</p>
        <div className="dialog-actions">
          <button className="btn" onClick={printSchematic} data-testid="schematic-print">{t('schematic.print')}</button>
          {pid ? <button className="btn" onClick={exportLineList} data-testid="pid-csv">{t('pid.csv')}</button> : <button className="btn" onClick={exportCableCsv} data-testid="cable-csv">{t('schematic.cableCsv')}</button>}
          <button className="btn" onClick={downloadSchematic} data-testid="schematic-download">{t('schematic.download')}</button>
          <button className="btn primary" onClick={close} data-testid="schematic-close">{t('help.close')}</button>
        </div>
      </div>
    </div>
  );
}
