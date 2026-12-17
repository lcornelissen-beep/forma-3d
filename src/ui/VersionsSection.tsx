import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadDocumentText, toast, useStore } from '../core/store';
import { deserialize, serialize } from '../core/persistence';
import { newId } from '../core/model';
import { deleteVersion, diffDocs, listVersions, saveVersion, VERSIONS_CHANGED, type Version, type VersionDiff } from '../io/versions';
import { PanelSection } from './Panels';
import { useT } from './useT';

/**
 * Versions of the model (left panel): save the current state under a name, mark it released, compare it
 * with the current model, or bring it back (one undo step).
 */
export function VersionsSection() {
  const t = useT();
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => s.lang);
  const model = doc.name || 'forma';
  const [list, setList] = useState<Version[]>([]);
  const [name, setName] = useState('');
  const [compareId, setCompareId] = useState<string | null>(null);
  const reload = useCallback(() => {
    listVersions(model)
      .then(setList)
      .catch(() => setList([]));
  }, [model]);
  useEffect(() => {
    reload();
    window.addEventListener(VERSIONS_CHANGED, reload);
    return () => window.removeEventListener(VERSIONS_CHANGED, reload);
  }, [reload]);
  const date = (at: number) => new Date(at).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  const add = async () => {
    const n = name.trim() || t('versions.default', { n: list.length + 1 });
    try {
      await saveVersion({ id: newId('ver'), model, name: n, at: Date.now(), data: serialize(doc), steps: doc.features.length });
      setName('');
      toast(t('versions.saved', { name: n }));
    } catch {
      toast(t('versions.failed'), 'error');
    }
  };
  const toggleRelease = async (v: Version) => {
    await saveVersion({ ...v, released: !v.released });
  };
  const remove = async (v: Version) => {
    if (v.released) {
      toast(t('versions.protected'), 'error');
      return;
    }
    await deleteVersion(v.id);
  };
  // the comparison follows the current model, so it stays true after edits or a restore
  const diff = useMemo<{ id: string; d: VersionDiff } | null>(() => {
    const v = list.find((x) => x.id === compareId);
    if (!v) return null;
    try {
      return { id: v.id, d: diffDocs(deserialize(v.data), doc) };
    } catch {
      return null;
    }
  }, [compareId, list, doc]);
  const compare = (v: Version) => setCompareId(compareId === v.id ? null : v.id);
  return (
    <PanelSection id="versions" title={t('versions.title')} count={list.length}>
      <div className="version-add">
        <input data-testid="version-name" placeholder={t('versions.placeholder')} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} aria-label={t('versions.placeholder')} />
        <button className="chip" onClick={() => void add()} data-testid="version-save">{t('versions.save')}</button>
      </div>
      {!list.length && <p className="muted small">{t('versions.empty')}</p>}
      <ul className="version-list">
        {list.map((v, i) => (
          <li key={v.id} data-testid={`version-${i}`}>
            <div className="version-head">
              <strong>{v.name}</strong>
              {v.released && <span className="version-badge" data-testid={`version-released-${i}`}>{t('versions.released')}</span>}
              <span className="grow" />
              <span className="muted small">{date(v.at)}</span>
            </div>
            <div className="version-actions">
              <button className="btn-link" onClick={() => compare(v)} data-testid={`version-compare-${i}`}>{t('versions.compare')}</button>
              <button className="btn-link" onClick={() => loadDocumentText(v.data, v.name)} data-testid={`version-restore-${i}`}>{t('versions.restore')}</button>
              <button className="btn-link" onClick={() => void toggleRelease(v)} data-testid={`version-release-${i}`}>{t(v.released ? 'versions.unrelease' : 'versions.release')}</button>
              {!v.released && <button className="btn-link" onClick={() => void remove(v)} data-testid={`version-delete-${i}`}>{t('history.delete')}</button>}
            </div>
            {diff?.id === v.id && (
              <div className="version-diff small" data-testid={`version-diff-${i}`}>
                {!diff.d.added.length && !diff.d.removed.length && !diff.d.changed.length && !diff.d.variables.length ? (
                  <p className="muted">{t('versions.same')}</p>
                ) : (
                  <>
                    {diff.d.added.length > 0 && <p><span className="diff-add">+</span> {t('versions.added')}: {diff.d.added.join(', ')}</p>}
                    {diff.d.removed.length > 0 && <p><span className="diff-del">−</span> {t('versions.removed')}: {diff.d.removed.join(', ')}</p>}
                    {diff.d.changed.length > 0 && <p><span className="diff-chg">~</span> {t('versions.changed')}: {diff.d.changed.join(', ')}</p>}
                    {diff.d.variables.length > 0 && <p><span className="diff-chg">~</span> {t('versions.variables')}: {diff.d.variables.join(', ')}</p>}
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </PanelSection>
  );
}
