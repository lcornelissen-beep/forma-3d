/**
 * Standard parts library (like the SolidWorks Toolbox): categories, search by word, standard or size,
 * size and choices, main dimensions, insert as an assembly part (also several pieces at once).
 */
import { useMemo, useState } from 'react';
import { addToolboxPart, setState, useStore } from '../core/store';
import { TB_CATS, TOOLBOX, tbDims, tbItem, tbName, tbParams, tbSearch, type TbCat } from '../core/toolbox/catalog';
import { useT } from './useT';
import type { MessageKey } from '../i18n';

export function ToolboxDialog() {
  const t = useT();
  const open = useStore((s) => s.stdParts);
  const lang = useStore((s) => (s.lang === 'en' ? 'en' : 'de'));
  const [cat, setCat] = useState<TbCat>('screws');
  const [query, setQuery] = useState('');
  const [itemId, setItemId] = useState('iso4017');
  const [size, setSize] = useState('M8');
  const [given, setGiven] = useState<Record<string, number>>({});
  const [qty, setQty] = useState(1);
  const hits = useMemo(() => (query.trim() ? tbSearch(query) : TOOLBOX.filter((x) => x.cat === cat).map((item) => ({ item, size: undefined as string | undefined }))), [query, cat]);
  if (!open) return null;
  const item = tbItem(itemId) ?? TOOLBOX[0];
  const sz = item.sizes.includes(size) ? size : item.def;
  const p = tbParams(item, sz, given);
  const close = () => setState({ stdParts: false });
  const choose = (id: string, s?: string) => {
    const it = tbItem(id)!;
    setItemId(id);
    setSize(s && it.sizes.includes(s) ? s : it.sizes.includes(size) ? size : it.def);
    setGiven({});
  };
  const count = (c: TbCat) => TOOLBOX.filter((x) => x.cat === c).length;
  return (
    <div className="overlay" onMouseDown={close}>
      <div className="dialog std-dialog tb-dialog" role="dialog" aria-label={t('std.title')} onMouseDown={(e) => e.stopPropagation()} data-testid="std-dialog">
        <div className="tb-head">
          <h2>{t('std.title')}</h2>
          <input
            className="tb-search"
            type="search"
            placeholder={t('std.search')}
            value={query}
            autoFocus
            onChange={(e) => {
              setQuery(e.target.value);
              const first = e.target.value.trim() ? tbSearch(e.target.value)[0] : undefined;
              if (first) choose(first.item.id, first.size);
            }}
            data-testid="std-search"
          />
        </div>
        <div className="tb-body">
          <nav className="tb-cats" aria-label={t('std.cats')}>
            {TB_CATS.map((c) => (
              <button
                key={c}
                className={`tb-cat ${!query.trim() && cat === c ? 'on' : ''}`}
                onClick={() => {
                  setQuery('');
                  setCat(c);
                  const first = TOOLBOX.find((x) => x.cat === c);
                  if (first) choose(first.id);
                }}
                data-testid={`std-cat-${c}`}
              >
                <span>{t(`std.cat.${c}` as MessageKey)}</span>
                <span className="muted">{count(c)}</span>
              </button>
            ))}
          </nav>
          <div className="tb-items" role="listbox" aria-label={t('std.items')}>
            {hits.length === 0 && <p className="muted small">{t('std.none')}</p>}
            {hits.map(({ item: x, size: s }) => (
              <button key={x.id} role="option" aria-selected={x.id === item.id} className={`tb-item ${x.id === item.id ? 'on' : ''}`} onClick={() => choose(x.id, s)} data-testid={`std-item-${x.id}`}>
                <span className="tb-std">{x.std}</span>
                <span>{lang === 'en' ? x.en : x.de}</span>
              </button>
            ))}
          </div>
          <div className="tb-detail">
            <h3 data-testid="std-name">{tbName(item, sz, p, lang)}</h3>
            <label className="field">
              <span>{t('std.size')}</span>
              <select data-testid="std-size" value={sz} onChange={(e) => { setSize(e.target.value); setGiven({}); }}>
                {item.sizes.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
            {(item.params ?? []).map((q) => (
              <label className="field" key={q.key}>
                <span>{lang === 'en' ? q.en : q.de}</span>
                <select data-testid={q.key === 'l' ? 'std-length' : `std-param-${q.key}`} value={p[q.key]} onChange={(e) => setGiven({ ...given, [q.key]: Number(e.target.value) })}>
                  {q.values(sz).map((v) => <option key={v} value={v}>{v}{q.unit ? ` ${q.unit}` : ''}</option>)}
                </select>
              </label>
            ))}
            <label className="field">
              <span>{t('std.qty')}</span>
              <input type="number" min={1} max={999} step={1} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 1))))} data-testid="std-qty" />
            </label>
            <p className="small" data-testid="std-dims">{tbDims(item, sz, p, lang)}</p>
            {item.note && <p className="muted small">{lang === 'en' ? item.note.en : item.note.de}</p>}
            <p className="muted small">{t('std.note')}</p>
          </div>
        </div>
        <div className="dialog-actions">
          <button className="btn" onClick={close}>{t('help.close')}</button>
          <button className="btn primary" data-testid="std-insert" onClick={() => addToolboxPart(item.id, sz, p, { qty })}>{t('std.insert')}</button>
        </div>
      </div>
    </div>
  );
}
