function decodeBase64Url(segment: string): string {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    '=',
  );
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * 读取 JWT access token 的 exp（Unix 秒）。
 * 只解 payload，不验签。不是 JWT 或没有 exp 时返回 null。
 */
export function readAccessTokenExpSeconds(accessToken: string): number | null {
  const segment = accessToken.split('.')[1]?.trim();
  if (!segment) return null;
  try {
    const payload = JSON.parse(decodeBase64Url(segment)) as { exp?: unknown };
    const exp =
      typeof payload.exp === 'number' ? payload.exp : Number(payload.exp);
    if (!Number.isFinite(exp) || exp <= 0) return null;
    return exp;
  } catch {
    return null;
  }
}


/** 提前这么多秒视为过期，避免卡在服务端 exp 边界上仍拿旧票请求 */
export const ACCESS_TOKEN_EXP_LEEWAY_SECONDS = 30;

/** 没有 exp，或 exp 已到（含提前量）时需要先刷新。 */
export function accessTokenNeedsRefresh(accessToken: string): boolean {
  const expSeconds = readAccessTokenExpSeconds(accessToken);
  if (expSeconds == null) return true;
  return Date.now() / 1000 >= expSeconds - ACCESS_TOKEN_EXP_LEEWAY_SECONDS;
}
