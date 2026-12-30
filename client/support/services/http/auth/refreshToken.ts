import { SESSION_KEY } from '@/constants';
import { AuthError, refreshToken } from '@/services/auth';
import { account, saveAuthSession } from '@/utils/authSession';

export function isRefreshSessionFailure(error: unknown) {
  return error instanceof AuthError &&
    ([400, 401, 403].includes(error.status) || ['00006', '00007', '00008'].includes(error.code || ''));
}

let pending: Promise<void> | undefined;

export function refreshAccessToken() {
  if (pending) return pending;
  const previous = account();
  const refresh = async () => {
    if (!previous?.refresh_token) throw new AuthError('Login required', 401);
    if (account()?.access_token !== previous.access_token) return;
    const next = await refreshToken(previous.refresh_token);
    if (account()?.access_token !== previous.access_token) return;
    if (!next.access_token || (next.user_id && String(next.user_id) !== String(previous.user_id))) {
      throw new AuthError('Login required', 401);
    }
    saveAuthSession({
      user_id: previous.user_id,
      access_token: next.access_token,
      refresh_token: next.refresh_token || previous.refresh_token,
    });
  };
  async function run() {
    if (navigator.locks) await navigator.locks.request(SESSION_KEY, refresh);
    else await refresh();
  }
  pending = run()
    .finally(() => { pending = undefined; });
  return pending;
}
