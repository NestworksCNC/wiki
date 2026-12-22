import { getAppLocale } from '@/locales/appLocale';
import en from '@/locales/SupportChat/en-US';
import zh from '@/locales/SupportChat/zh-CN';
import loginEn from '@/locales/Login/en-US';
import loginZh from '@/locales/Login/zh-CN';

const chinese = getAppLocale() === 'zh-CN';
const messages = chinese ? zh : en;
const login: Record<string, string> = chinese ? loginZh : loginEn;

function formatMessage({ id }: { id: string }, values?: Record<string, string | number>) {
  return (login[id] || id).replace(/\{(\w+)\}/g, (token, key) => String(values?.[key] ?? token));
}

export function useIntl() {
  return { formatMessage, locale: getAppLocale() };
}

export default function useIntlMessages() {
  return { messages };
}
