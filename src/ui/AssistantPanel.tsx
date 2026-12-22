import { useEffect, useRef, useState } from 'react';
import { getState, setState, useStore } from '../core/store';
import { KEY_STORAGE } from '../ai/assistant';
import { answerChoice, ask, newChat as clearChat, readKey, SPEAK_STORAGE, speakOn as readSpeak, stopAsking, stopSpeaking, useSession } from '../ai/session';
import { capNow, useClaudeHost } from '../app/claudeHost';
import { askAboutDrawing } from '../ai/drawingAttach';
import type { MessageKey } from '../i18n';
import { Icon } from './icons';
import { useT } from './useT';
import plateImg from '../assets/help/ai-1.webp';
import bracketImg from '../assets/help/ai-2.webp';
import houseImg from '../assets/examples/house.webp';
import machineImg from '../assets/examples/cell.webp';


/** What the assistant can do, with the result of each task. */
const AI_EXAMPLES: [MessageKey, string][] = [
  ['ai.example3', plateImg],
  ['ai.example2', bracketImg],
  ['ai.example1', houseImg],
  ['ai.example4', machineImg],
];

const ERROR_TEXT: Record<string, MessageKey> = {
  auth: 'ai.error.auth',
  rate: 'ai.error.rate',
  network: 'ai.error.network',
  overloaded: 'ai.error.overloaded',
  refusal: 'ai.error.refusal',
  steps: 'ai.error.steps',
  stopped: 'ai.error.stopped',
  denied: 'ai.error.denied',
  session: 'ai.error.session',
  tools: 'ai.error.tools',
  large: 'ai.error.large',
  image: 'ai.error.image',
  drawing: 'ai.error.drawing',
  other: 'ai.error.other',
};

type Dictation = {
  start(o?: { language?: string }): Promise<void>;
  stop(): Promise<void>;
  onPartial(h: (e: { text: string }) => void): () => void;
  onFinal(h: (e: { text: string }) => void): () => void;
  onState(h: (e: { state: string; reason?: string }) => void): () => void;
};

const ACTION_TEXT: Record<string, MessageKey> = {
  update_feature: 'ai.action.update',
  add_features: 'ai.action.add',
  delete_features: 'ai.action.delete',
  set_variable: 'ai.action.variable',
  run_command: 'ai.action.command',
  define_parts: 'ai.action.parts',
  strength_check: 'ai.action.strength',
  build_machine: 'ai.action.machine',
  add_components: 'ai.action.components',
  set_joint: 'ai.action.joint',
  set_sequence: 'ai.action.sequence',
};

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
};

/** Speech recognition of the browser (Chrome, Edge, Safari), or null. */
function recognitionCtor(): (new () => Recognition) | null {
  const w = window as unknown as Record<string, unknown>;
  return ((w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => Recognition) | undefined) ?? null;
}


/** Chat with Claude about the model; Claude can change it (each change is one undo step). */
export function AssistantPanel() {
  const t = useT();
  const open = useStore((s) => s.assistantOpen);
  // the strength check panel sits at the right edge too: the chat moves next to it
  const beside = useStore((s) => s.femOpen || s.motion.open || s.webOpen || s.flowOpen);
  const [key, setKey] = useState(readKey);
  const [keyDraft, setKeyDraft] = useState('');
  const [editingKey, setEditingKey] = useState(false);
  const { entries, busy, live, since } = useSession();
  // seconds since the question was sent, so a long plan reading visibly goes on
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [busy]);
  const seconds = busy && since ? Math.max(0, Math.round((now - since) / 1000)) : 0;
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakOn, setSpeakOn] = useState(readSpeak);
  const recRef = useRef<Recognition | null>(null);
  const claudeHost = useClaudeHost();
  // inside claude.ai without an own key: Claude runs on the user's Claude account
  const account = !key && claudeHost.sample;
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (entries.length) listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [entries, busy, live]);
  useEffect(() => {
    if (open && key) inputRef.current?.focus();
  }, [open, key]);
  // the key may have been entered elsewhere (plan import)
  useEffect(() => {
    if (open) setKey(readKey());
  }, [open, busy]);

  if (!open) return null;

  const toggleSpeak = () => {
    const on = !speakOn;
    setSpeakOn(on);
    try {
      localStorage.setItem(SPEAK_STORAGE, on ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (!on) stopSpeaking();
  };

  const Rec = recognitionCtor();
  const dictation = claudeHost.dictation ? capNow<Dictation>('dictation') : null;
  /** Dictation inside claude.ai (the browser's own speech recognition is blocked there). */
  const dictate = (d: Dictation) => {
    if (listening) {
      void d.stop();
      return;
    }
    let final = '';
    const offs: (() => void)[] = [];
    const done = () => {
      offs.forEach((off) => off());
      setListening(false);
    };
    offs.push(
      d.onPartial(({ text: p }) => setText((final + p).trim())),
      d.onFinal(({ text: f }) => {
        final += f;
        setText(final.trim());
      }),
      d.onState(({ state }) => {
        if (state !== 'idle') return;
        done();
        // spoken like a message: send it right away
        if (final.trim()) void send(final.trim());
      }),
    );
    setListening(true);
    // must start straight from the click, nothing awaited before
    d.start({ language: getState().lang === 'de' ? 'de' : 'en' }).catch(done);
  };
  const listen = () => {
    if (dictation) return dictate(dictation);
    if (!Rec) return;
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = new Rec();
    rec.lang = getState().lang === 'de' ? 'de-DE' : 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    let final = '';
    rec.onresult = (e) => {
      let interim = '';
      final = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += r[0].transcript;
        else interim += r[0].transcript;
      }
      setText((final + interim).trim());
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      // spoken like a message: send it right away
      if (final.trim()) void send(final.trim());
    };
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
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
    // the task that was picked before the key was there
    const q = text.trim();
    if (q) {
      setText('');
      void ask(q);
    }
  };
  const removeKey = () => {
    try {
      localStorage.removeItem(KEY_STORAGE);
    } catch {
      /* ignore */
    }
    setKey('');
    setEditingKey(true);
  };
  const newChat = clearChat;

  const locked = !key && !account;
  const send = async (spoken?: string) => {
    const q = (spoken ?? text).trim();
    if (!q || busy) return;
    if (locked) return setEditingKey(true);
    setText('');
    await ask(q);
  };

  const attachDrawing = async () => {
    if (busy || reading) return;
    if (locked) return setEditingKey(true);
    setReading(true);
    try {
      const q = text.trim();
      if (await askAboutDrawing(q || t('ai.drawing.ask'), (name) => `${q || t('ai.drawing.ask')} (${t('ai.drawing.file')}: ${name})`)) setText('');
    } finally {
      setReading(false);
    }
  };

  // without a key the examples come first; the key is asked for when one is picked
  const showKeyForm = editingKey || (locked && !!claudeHost.denied);
  const pick = (q: string) => {
    if (!locked) return void ask(q);
    setText(q);
    setEditingKey(true);
  };
  return (
    <aside className={`assistant floating${beside ? ' beside' : ''}`} role="complementary" aria-label={t('ai.title')} data-testid="assistant">
      <header className="assistant-head">
        <Icon.sparkle />
        <h2>{t('ai.title')}</h2>
        <span className="grow" />
        {(key || account) && !showKeyForm && (
          <>
            <button className={`icon-btn${speakOn ? ' active' : ''}`} onClick={toggleSpeak} aria-pressed={speakOn} title={t(speakOn ? 'ai.speakOff' : 'ai.speakOn')} aria-label={t(speakOn ? 'ai.speakOff' : 'ai.speakOn')} data-testid="ai-speak"><Icon.speaker /></button>
            <button className="btn-link" onClick={newChat} disabled={busy} data-testid="ai-new">{t('ai.new')}</button>
            {key && <button className="btn-link" onClick={() => setEditingKey(true)} data-testid="ai-key-edit">{t('ai.key')}</button>}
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
          {claudeHost.denied && <p className="small" data-testid="ai-denied">{t('ai.deniedNote')}</p>}
          {locked && text && <blockquote data-testid="ai-pending">{text}</blockquote>}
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
            <button type="button" className="btn" onClick={() => setEditingKey(false)} data-testid="ai-key-cancel">{t(locked ? 'ai.back' : 'ai.cancel')}</button>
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
                <ul className="ai-examples">
                  {AI_EXAMPLES.map(([k, picture]) => (
                    <li key={k}>
                      {/* one click sends it: nothing to type */}
                      <button onClick={() => pick(t(k))} data-testid="ai-example">
                        <img src={picture} alt="" width={96} height={62} />
                        <span>{t(k)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {locked && (
                  <div className="ai-connect">
                    <p>{t('ai.connectNote')}</p>
                    <button className="btn" onClick={() => setEditingKey(true)} data-testid="ai-connect">{t('ai.connect')}</button>
                  </div>
                )}
              </div>
            )}
            {entries.map((e, i) =>
              e.role === 'user' ? (
                <div key={i} className="msg user">{e.text}</div>
              ) : e.role === 'assistant' ? (
                <div key={i} className="msg bot" data-testid="ai-answer">{e.text}</div>
              ) : e.role === 'plan' ? (
                <div key={i} className="msg plan" data-testid="ai-plan">
                  <strong>{e.title}</strong>
                  <ol>
                    {e.steps.map((st, j) => (
                      <li key={j} className={st.state}>
                        <span aria-hidden="true">{st.state === 'done' ? '✓' : st.state === 'doing' ? '▸' : '○'}</span> {st.text}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : e.role === 'choice' ? (
                <div key={i} className="msg choice" data-testid="ai-choice">
                  <p>{e.question}</p>
                  <div className="choice-options">
                    {e.options.map((opt, j) => (
                      <button
                        key={j}
                        className={`btn${e.answered === j ? ' primary' : ''}${j === e.recommended && e.answered === undefined ? ' recommended' : ''}`}
                        disabled={e.answered !== undefined || busy}
                        onClick={() => void answerChoice(i, j)}
                        data-testid="ai-choice-option"
                      >
                        {opt}
                        {j === e.recommended && e.answered === undefined && <span className="small"> · {t('ai.recommended')}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              ) : e.role === 'notes' ? (
                <div key={i} className="msg notes" data-testid="ai-notes">
                  {e.lines.map((l, j) => (
                    <p key={j}>{l}</p>
                  ))}
                </div>
              ) : e.role === 'action' ? (
                <div key={i} className={`msg action${e.ok ? '' : ' failed'}`} data-testid="ai-action">
                  {e.ok ? '✓' : '!'} {t(ACTION_TEXT[e.tool] ?? 'ai.action.command')}: {e.text}
                </div>
              ) : (
                <div key={i} className="msg error" role="alert" data-testid="ai-error">
                  {t(ERROR_TEXT[e.text] ?? 'ai.error.other')}
                  {e.role === 'error' && e.detail && <span className="msg-detail" data-testid="ai-error-detail">{t('ai.errorDetail')}: {e.detail}</span>}
                </div>
              ),
            )}
            {busy && live && <div className="msg bot" data-testid="ai-live">{live}</div>}
            {busy && (
              <div className="msg bot thinking" data-testid="ai-busy">
                {t(live ? 'ai.writing' : 'ai.thinking')}
                {seconds >= 5 && <span className="small"> · {seconds} s</span>}
                {seconds >= 30 && !live && <span className="small block">{t('ai.longHint')}</span>}
              </div>
            )}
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
            <button type="button" className="btn icon-only" onClick={() => void attachDrawing()} disabled={busy || reading} title={t('ai.drawing.attach')} aria-label={t('ai.drawing.attach')} data-testid="ai-drawing"><Icon.drawing /></button>
            {(dictation || Rec) && (
              <button type="button" className={`btn icon-only${listening ? ' listening' : ''}`} onClick={listen} disabled={busy} aria-pressed={listening} title={t(listening ? 'ai.micStop' : 'ai.mic')} aria-label={t(listening ? 'ai.micStop' : 'ai.mic')} data-testid="ai-mic"><Icon.mic /></button>
            )}
            {busy ? (
              <button type="button" className="btn" onClick={stopAsking} data-testid="ai-stop">{t('ai.stop')}</button>
            ) : (
              <button type="submit" className="btn primary" disabled={!text.trim()} data-testid="ai-send">{t('ai.send')}</button>
            )}
          </form>
          <p className="assistant-foot">{account ? `${t('ai.onAccount')} ` : ''}{t('ai.undoNote')}</p>
        </>
      )}
    </aside>
  );
}
