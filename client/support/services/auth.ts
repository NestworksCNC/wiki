import { getAppLocale } from '@/locales/appLocale';

export interface AuthResult {
  access_token: string;
  refresh_token?: string;
  user_id: string | number;
}

export class AuthError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

// 只使用社区用户服务的凭证，不使用 Wiki 的 Cookie，也不接入 Wiki 的全局登录跳转。
async function request<T>(path: string, body?: object): Promise<T> {
  const res = await fetch('/api/auth/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Accept-Language': getAppLocale(),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => null);
  const code = data?.code == null ? undefined : String(data.code);
  if (!res.ok || !data || (code !== undefined && code !== '0')) {
    throw new AuthError(data?.message || data?.msg || (getAppLocale() === 'zh-CN'
      ? '操作失败，请重试。' : 'Request failed. Please try again.'), res.status, code);
  }
  return code === undefined ? data : data.data;
}

export const login = (body: { email: string; password: string }) =>
  request<AuthResult>('login', body);
export const register = (body: { email: string; password: string; verification_code: string }) =>
  request<AuthResult>('register', body);
export const checkEmail = (email: string) =>
  request<{ exists: boolean }>('register/check-email?' + new URLSearchParams({ email }));
export const sendVerificationCode = (body: { email: string; email_type: string; turnstile_token: string }) =>
  request<{ success: boolean }>('register/send-code', body);
export const refreshToken = (refresh_token: string) =>
  request<Partial<AuthResult>>('refresh', { refresh_token });

export function getAuthorizeUrl(provider: 'google' | 'facebook', deviceId: string) {
  const params = new URLSearchParams({
    frontend_callback: location.origin + '/auth/callback',
  });
  if (provider === 'google') {
    params.set('device_id', deviceId);
    params.set('device_name', navigator.userAgent.includes('Chrome') ? 'Chrome' : 'Web');
  } else {
    params.set('provider', provider);
  }
  return request<{ url?: string; authorization_url?: string; state?: string }>(
    'oauth/' + provider + '/url?' + params,
  );
}
