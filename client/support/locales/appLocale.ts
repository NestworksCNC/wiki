export type UiLang = 'zh' | 'en';
export type AppLocale = 'zh-CN' | 'en-US';

export function isZhLocale(locale?: string | null) {
  return /^zh(?:[-_]|$)/i.test(locale?.trim() ?? '');
}

export function chatLanguage(locale: string): AppLocale {
  return isZhLocale(locale) ? 'zh-CN' : 'en-US';
}

export function getAppLocale(): AppLocale {
  return chatLanguage(document.getElementById('wiki-support')?.dataset.language || document.documentElement.lang);
}
