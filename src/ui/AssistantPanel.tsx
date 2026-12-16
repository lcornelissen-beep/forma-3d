import { useEffect, useRef, useState } from 'react';
import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { runCommand } from '../app/commands';
import { commit, getState, setState, useStore } from '../core/store';
import { createClient, errorKind, KEY_STORAGE, runTurn, type ChatEntry } from '../ai/assistant';
import type { MessageKey } from '../i18n';
import { Icon } from './icons';
import { useT } from './useT';

// the conversation survives closing the panel (until "new chat" or reload)
let chat: ChatEntry[] = [];
let history: BetaMessageParam[] = [];

function readKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

const ERROR_TEXT: Record<string, MessageKey> = {
  auth: 'ai.error.auth',
  rate: 'ai.error.rate',
  network: 'ai.error.network',
  overloaded: 'ai.error.overloaded',
  refusal: 'ai.error.refusal',
  steps: 'ai.error.steps',
  other: 'ai.error.other',
};

const ACTION_TEXT: Record<string, MessageKey> = {
  update_feature: 'ai.action.update',
  add_features: 'ai.action.add',
  delete_features: 'ai.action.delete',
  set_variable: 'ai.action.variable',
  run_command: 'ai.action.command',
};

/** Chat with Claude about the model; Claude can change it (each change is one undo step). */
export function AssistantPanel() {
  const t = useT();
  const open = useStore((s) => s.assistantOpen);
  const [key, setKey] = useState(readKey);
  const [keyDraft, setKeyDraft] = useState('');
  const [editingKey, setEditingKey] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>(chat);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [entries, busy]);
  useEffect(() => {
    if (open && key) inputRef.current?.focus();
  }, [open, key]);

  if (!open) return null;

  const push = (e: ChatEntry) => {
    chat = [...chat, e];
    setEntries(chat);
  };

  const saveKey = () => {
    const k = keyDraft.trim();
    if (!k) return;
    try {
      localStorage.setItem(KEY_STORAGE, k);
    } catch {
      /* private mode: key lives for this session only */
    }
    setKey(k);
    setKeyDraft('');
    setEditingKey(false);
  };
  const removeKey = () => {
    try {
      localStorage.removeItem(KEY_STORAGE);
    } catch {
      /* ignore */
    }
    setKey('');
    setEditingKey(false);
  };
  const newChat = () => {
    chat = [];
    history = [];
    setEntries(chat);
  };

  const send = async () => {
    const q = text.trim();
    if (!q || busy || !key) return;
    setText('');
    push({ role: 'user', text: q });
    setBusy(true);
    const { client, sdk } = await createClient(key);
    try {
      await runTurn(client, history, q, {
        snapshot: () => {
          const s = getState();
          return { doc: s.doc, selection: s.selection, workspace: s.workspace, displayUnit: s.displayUnit, lang: s.lang, kernelErrors: s.kernelErrors };
        },
        commit: (doc, select) => commit(doc, select ? { selection: select } : {}),
        runCommand,
        emit: push,
      });
    } catch (e) {
      const kind = errorKind(e, sdk);
      push({ role: 'error', text: kind });
      // a failed turn leaves no half answer behind: start the next one cleanly
      while (history.length && history[history.length - 1].role === 'user') history.pop();
    } finally {
      setBusy(false);
    }
  };

  const showKeyForm = !key || editingKey;
  return (
    <aside className="assistant floating" role="complementary" aria-label={t('ai.title')} data-testid="assistant">
      <header className="assistant-head">
        <Icon.sparkle />
        <h2>{t('ai.title')}</h2>
        <span className="grow" />
        {key && !showKeyForm && (
          <>
            <button className="btn-link" onClick={newChat} disabled={busy} data-testid="ai-new">{t('ai.new')}</button>
            <button className="btn-link" onClick={() => setEditingKey(true)} data-testid="ai-key-edit">{t('ai.key')}</button>
          </>
        )}
        <button className="icon-btn" onClick={() => setState({ assistantOpen: false })} aria-label={t('ai.close')} title={t('ai.close')}>×</button>
      </header>
      {showKeyForm ? (
        <form
          className="assistant-key"
          onSubmit={(e) => {
            e.preventDefault();
            saveKey();
          }}
        >
          <p>{t('ai.keyIntro')}</p>
          <input
            type="password"
            autoComplete="off"
            placeholder="sk-ant-…"
            value={keyDraft}
            onChange={(e) => setKeyDraft(e.target.value)}
            aria-label={t('ai.keyLabel')}
            data-testid="ai-key"
          />
          <p className="small">{t('ai.keyNote')}</p>
          <div className="dialog-actions">
            {key && <button type="button" className="btn" onClick={removeKey} data-testid="ai-key-remove">{t('ai.keyRemove')}</button>}
            {key && <button type="button" className="btn" onClick={() => setEditingKey(false)}>{t('ai.cancel')}</button>}
            <a className="btn" href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">{t('ai.keyGet')}</a>
            <button type="submit" className="btn primary" disabled={!keyDraft.trim()} data-testid="ai-key-save">{t('ai.keySave')}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="assistant-list" ref={listRef} data-testid="ai-messages" aria-live="polite">
            {!entries.length && (
              <div className="assistant-empty">
                <p>{t('ai.empty')}</p>
                <ul>
                  {(['ai.example1', 'ai.example2', 'ai.example3'] as const).map((k) => (
                    <li key={k}>
                      <button className="btn-link" onClick={() => setText(t(k))}>{t(k)}</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {entries.map((e, i) =>
              e.role === 'user' ? (
                <div key={i} className="msg user">{e.text}</div>
              ) : e.role === 'assistant' ? (
                <div key={i} className="msg bot" data-testid="ai-answer">{e.text}</div>
              ) : e.role === 'action' ? (
                <div key={i} className={`msg action${e.ok ? '' : ' failed'}`} data-testid="ai-action">
                  {e.ok ? '✓' : '!'} {t(ACTION_TEXT[e.tool] ?? 'ai.action.command')}: {e.text}
                </div>
              ) : (
                <div key={i} className="msg error" role="alert" data-testid="ai-error">{t(ERROR_TEXT[e.text] ?? 'ai.error.other')}</div>
              ),
            )}
            {busy && <div className="msg bot thinking" data-testid="ai-busy">{t('ai.thinking')}</div>}
          </div>
          <form
            className="assistant-input"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              ref={inputRef}
              rows={2}
              value={text}
              placeholder={t('ai.placeholder')}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              data-testid="ai-input"
            />
            <button type="submit" className="btn primary" disabled={busy || !text.trim()} data-testid="ai-send">{t('ai.send')}</button>
          </form>
          <p className="assistant-foot">{t('ai.undoNote')}</p>
        </>
      )}
    </aside>
  );
}
