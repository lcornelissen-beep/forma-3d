import { useSyncExternalStore } from 'react';
import { translate, type Lang, type MessageKey } from '../i18n';
import { applyDraft, rectWithTypedSize, type Draft } from './draft';
import { emptyDocument, newId, nextName, removeFeatures, type Feature, type FormaDocument } from './model';
import { AUTOSAVE_KEY, deserialize, serialize } from './persistence';
import { parseDims, parseLength, type LengthUnit } from './units';

export type Tool = 'select' | 'rect' | 'pushpull';
export type Theme = 'dark' | 'light';

export interface Snap {
  label: MessageKey;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error';
}

export interface AppState {
  doc: FormaDocument;
  past: FormaDocument[];
  future: FormaDocument[];
  selection: string[];
  tool: Tool;
  draft: Draft | null;
  snap: Snap | null;
  hint: MessageKey | null;
  theme: Theme;
  lang: Lang;
  displayUnit: LengthUnit;
  paletteOpen: boolean;
  helpOpen: boolean;
  tutorialStep: number | null;
  /** set when a parameter was edited after creation (tutorial step 4) */
  editedParameter: boolean;
  toast: Toast | null;
}

const HISTORY_LIMIT = 200;

function initialPrefs() {
  const ls = typeof localStorage !== 'undefined' ? localStorage : null;
  const theme = (ls?.getItem('forma.theme') as Theme | null) ?? 'dark';
  const lang = (ls?.getItem('forma.lang') as Lang | null) ?? (typeof navigator !== 'undefined' && navigator.language.startsWith('en') ? 'en' : 'de');
  const unit = (ls?.getItem('forma.unit') as LengthUnit | null) ?? 'm';
  const tutorialDone = ls?.getItem('forma.tutorialDone') === '1';
  return { theme, lang, unit, tutorialDone };
}

export function createInitialState(): AppState {
  const p = initialPrefs();
  return {
    doc: emptyDocument(translate(p.lang, 'app.untitled')),
    past: [],
    future: [],
    selection: [],
    tool: 'select',
    draft: null,
    snap: null,
    hint: null,
    theme: p.theme,
    lang: p.lang,
    displayUnit: p.unit,
    paletteOpen: false,
    helpOpen: false,
    tutorialStep: p.tutorialDone ? null : 0,
    editedParameter: false,
    toast: null,
  };
}

let state: AppState = createInitialState();
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function resetStore(s: AppState = createInitialState()) {
  state = s;
  listeners.forEach((l) => l());
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
}

export const t = (key: MessageKey | string, params?: Record<string, string | number>) => translate(state.lang, key, params);

let toastId = 0;
export function toast(text: string, kind: Toast['kind'] = 'info') {
  setState({ toast: { id: ++toastId, text, kind } });
}

function autosave(doc: FormaDocument) {
  try {
    localStorage.setItem(AUTOSAVE_KEY, serialize(doc));
  } catch {
    /* storage full or unavailable: ignore, file save still works */
  }
}

/** Every model change goes through here: one undo step per commit. */
export function commit(doc: FormaDocument, extra: Partial<AppState> = {}) {
  const past = [...state.past, state.doc].slice(-HISTORY_LIMIT);
  const validIds = new Set(doc.features.map((f) => f.id));
  setState({ doc, past, future: [], selection: state.selection.filter((id) => validIds.has(id)), ...extra });
  autosave(doc);
}

export function undo() {
  const prev = state.past[state.past.length - 1];
  if (!prev) return toast(t('toast.nothingToUndo'));
  setState({ doc: prev, past: state.past.slice(0, -1), future: [state.doc, ...state.future], draft: null, selection: [] });
  autosave(prev);
}

export function redo() {
  const next = state.future[0];
  if (!next) return toast(t('toast.nothingToRedo'));
  setState({ doc: next, future: state.future.slice(1), past: [...state.past, state.doc], draft: null, selection: [] });
  autosave(next);
}

export function setTool(tool: Tool) {
  setState({ tool, draft: null, snap: null, hint: null });
}

export function select(id: string | null, additive = false) {
  if (id === null) return setState({ selection: additive ? state.selection : [] });
  if (additive) {
    const has = state.selection.includes(id);
    return setState({ selection: has ? state.selection.filter((s) => s !== id) : [...state.selection, id] });
  }
  setState({ selection: [id] });
}

export function selectAll() {
  setState({ selection: state.doc.features.map((f) => f.id) });
}

export function deleteSelection() {
  if (!state.selection.length) return;
  const { doc, removed } = removeFeatures(state.doc, state.selection);
  commit(doc, { selection: [] });
  toast(t('toast.deleted', { n: removed.length }));
}

export function deleteFeature(id: string) {
  const { doc, removed } = removeFeatures(state.doc, [id]);
  commit(doc);
  toast(t('toast.deleted', { n: removed.length }));
}

export function draftContext() {
  return {
    newId,
    rectName: nextName(state.doc, 'rect', t('feature.rect')),
    pushPullName: nextName(state.doc, 'pushpull', t('feature.pushpull')),
  };
}

/** Preview document while dragging; same function that is used for commit. */
export function previewDoc(s: AppState = state): FormaDocument {
  if (!s.draft) return s.doc;
  return applyDraft(s.doc, s.draft, { newId: () => 'preview', rectName: '', pushPullName: '' }) ?? s.doc;
}

export function cancelDraft() {
  setState({ draft: null, snap: null });
}

/**
 * Finishes the current drag. `typed` is optional keyboard input such as "4;3" or "2,5".
 * Returns false if the input was invalid.
 */
export function finishDraft(typed?: string): boolean {
  let draft = state.draft;
  if (!draft) return false;
  if (typed !== undefined && typed.trim() !== '') {
    if (draft.kind === 'rect') {
      const dims = parseDims(typed, state.displayUnit);
      if (!dims || dims.some((d) => d <= 0)) {
        toast(t('props.invalid'), 'error');
        return false;
      }
      draft = rectWithTypedSize(draft, dims);
    } else {
      const v = parseLength(typed, state.displayUnit);
      if (v === null) {
        toast(t('props.invalid'), 'error');
        return false;
      }
      draft = { ...draft, delta: v };
    }
  }
  const result = applyDraft(state.doc, draft, draftContext());
  if (!result) {
    toast(t('toast.invalidSize'), 'error');
    return false;
  }
  const added = result.features.length > state.doc.features.length ? result.features[result.features.length - 1] : null;
  const keepTool = draft.kind === 'rect' ? 'rect' : 'pushpull';
  commit(result, { draft: null, snap: null, tool: keepTool, selection: added ? [added.id] : state.selection });
  return true;
}

/** Edit a parameter from the properties panel or the timeline. */
export function editFeature(id: string, patch: Partial<Feature>) {
  const doc: FormaDocument = {
    ...state.doc,
    features: state.doc.features.map((f) => (f.id === id ? ({ ...f, ...patch } as Feature) : f)),
  };
  commit(doc, { editedParameter: true });
}

export function newProject() {
  commit({ ...state.doc, features: [], name: t('app.untitled') }, { selection: [] });
}

export function loadDocumentText(text: string, fileName: string) {
  try {
    const doc = deserialize(text);
    commit(doc, { selection: [], draft: null });
    toast(t('toast.opened', { name: fileName }));
  } catch (e) {
    toast(t((e as Error).message), 'error');
  }
}

export function restoreAutosave() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return;
    const doc = deserialize(raw);
    if (!doc.features.length) return;
    setState({ doc });
    toast(t('toast.recovered'));
  } catch {
    /* ignore broken autosave */
  }
}

export function setTheme(theme: Theme) {
  localStorage.setItem('forma.theme', theme);
  setState({ theme });
}

export function setLang(lang: Lang) {
  localStorage.setItem('forma.lang', lang);
  setState({ lang });
}

export function cycleUnit() {
  const order: LengthUnit[] = ['m', 'cm', 'mm'];
  const unit = order[(order.indexOf(state.displayUnit) + 1) % order.length];
  localStorage.setItem('forma.unit', unit);
  setState({ displayUnit: unit });
}

export function setTutorialStep(step: number | null) {
  if (step === null) localStorage.setItem('forma.tutorialDone', '1');
  setState({ tutorialStep: step, editedParameter: step === null ? state.editedParameter : false });
}
