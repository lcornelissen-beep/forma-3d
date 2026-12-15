import { translate, type MessageKey } from '../i18n';
import { useStore } from '../core/store';

export function useT() {
  const lang = useStore((s) => s.lang);
  return (key: MessageKey | string, params?: Record<string, string | number>) => translate(lang, key, params);
}
