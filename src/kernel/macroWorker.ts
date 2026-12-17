/// <reference lib="webworker" />
import type { FormaDocument } from '../core/model';
import { runMacro, type MacroResult } from '../core/macro';

export interface MacroRequest {
  doc: FormaDocument;
  code: string;
  lang: 'de' | 'en';
}

self.onmessage = (e: MessageEvent<MacroRequest>) => {
  const { doc, code, lang } = e.data;
  const res: MacroResult = runMacro(doc, code, lang);
  (self as DedicatedWorkerGlobalScope).postMessage(res);
};
