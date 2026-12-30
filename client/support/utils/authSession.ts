import { SESSION_KEY } from '@/constants';
import type { AuthResult } from '@/services/auth';

export function account() {
  try {
    const s: AuthResult | null = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    return s?.access_token && s.user_id ? s : undefined;
  } catch {
    return undefined;
  }
}

export function saveAuthSession(s: AuthResult) {
  if (typeof s?.access_token !== 'string' || !s.access_token || !s.user_id) {
    throw new Error('Invalid community login');
  }
  // 一次写入，避免不同标签页看到不同步的账号和令牌。
  localStorage.setItem(SESSION_KEY, JSON.stringify({
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    user_id: String(s.user_id),
  }));
  window.dispatchEvent(new Event('auth:login'));
}

export const getStoredAuthUserId = () => String(account()?.user_id || '');
export const isLoggedIn = () => !!account();
export const getToken = () => account()?.access_token;
