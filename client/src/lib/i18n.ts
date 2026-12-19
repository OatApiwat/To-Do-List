import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { messages, type MessageKey } from './messages';

export type Lang = 'th' | 'en';

export const useLangStore = create<{ lang: Lang; setLang: (lang: Lang) => void }>()(
  persist((set) => ({ lang: 'en', setLang: (lang) => set({ lang }) }), {
    name: 'lang',
    // v1 made English the default; earlier saved choices (Thai by default) reset to English once.
    version: 1,
    migrate: () => ({ lang: 'en' as Lang }),
  }),
);

/** Set while a file is being exported: exports are always in English (Oat's rule). */
let langOverride: Lang | null = null;

export function getLang(): Lang {
  return langOverride ?? useLangStore.getState().lang;
}

/**
 * Runs an export with every label, date and number format in English, whatever language the
 * screen uses. Only the user's own text (project and task names, reasons) stays as typed.
 */
export async function inEnglish<T>(job: () => Promise<T>): Promise<T> {
  langOverride = 'en';
  try {
    return await job();
  } finally {
    langOverride = null;
  }
}

export function locale(): string {
  // Gregorian years in Thai too, so dates read the same on screen and in the (English) exports.
  return getLang() === 'th' ? 'th-TH-u-ca-gregory' : 'en-GB';
}

/**
 * Looks up UI text for the current language. The app root re-renders everything when the
 * language changes (see main.tsx), so components can call this directly.
 */
export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  const text: string = messages[key][getLang()];
  // English plurals: a count passed as {n} also fills {s} ("1 task" / "2 tasks") and {are}.
  const one = params.n === 1;
  const all: Record<string, string | number> = { s: one ? '' : 's', are: one ? 'is' : 'are', ...params };
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(all[name] ?? ''));
}
