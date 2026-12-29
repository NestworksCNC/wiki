import { accessTokenNeedsRefresh } from '@/services/http/auth/accessTokenExpiry';
import { isRefreshSessionFailure, refreshAccessToken } from '@/services/http/auth/refreshToken';
import { account, getToken, getStoredAuthUserId } from '@/utils/authSession';

export type Feedback = 'up' | 'down';
export type SupportMode = 'ai' | 'waiting' | 'assigned' | 'resolved';
export interface SupportState {
  mode: SupportMode;
  agent?: unknown;
  version?: number | null;
  can_cancel?: boolean;
  wait_overdue?: boolean;
  next_prompt_at?: number;
}
export interface Attachment {
  id: string;
  kind: 'image' | 'file';
  filename: string;
  size_bytes: number;
  expires_at: string;
  available: boolean;
  expired: boolean;
}
export interface Message {
  id: string;
  // 下行内容在消息适配层按块校验，兼容仍返回 content 和 attachments 的会话。
  blocks?: unknown[];
  content?: string;
  created_at?: number | string;
  message_seq: number;
  message_type: number;
  system_code?: string | null;
  reply_origin?: 'ai_generated' | 'manual' | 'preset';
  agent?: unknown;
  reply_to_message_id?: string | null;
  feedback?: Feedback | null;
  attachments?: Attachment[];
}
export interface ChatState {
  language: string;
  channel_code?: string;
  conversation: { id?: string; status?: string };
  support_state: SupportState;
  messages: Message[];
  has_more: boolean;
  next_after_seq: number;
}
export interface Question {
  id: string;
  text: string;
}
export interface Category {
  id: string;
  label: string;
  questions: Question[];
}
export interface Suggestions {
  categories: Category[];
  recommended_questions: Question[];
}
export interface Outgoing {
  content: string;
  client_message_id: string;
  attachment_ids?: string[];
}

export type ChatAuthIssue = 'login' | 'unavailable' | 'expired';

export interface ChatAccess {
  token: string;
  userId?: string;
  human?: boolean;
  onAuthIssue?: (issue: ChatAuthIssue, path: string) => void;
}

export class ChatError extends Error {
  constructor(
    public status: number,
    public issue?: ChatAuthIssue,
  ) {
    super('Support request failed (' + status + ')');
  }
}

// 只有客服明确拒绝访客令牌时才允许重建会话。代理错误和社区登录过期不能清空草稿。
async function responseError(res: Response) {
  if (res.status === 401 || res.status === 503) {
    const data = await res.json().catch(() => null);
    if (res.status === 401) {
      if (data?.detail === 'Invalid visitor session') return new ChatError(401, 'expired');
      if (
        data?.detail === 'Visitor login required' ||
        /^Bearer\b/i.test(res.headers.get('WWW-Authenticate') ?? '')
      )
        return new ChatError(401, 'login');
    } else if (data?.detail === 'Visitor login unavailable')
      return new ChatError(503, 'unavailable');
  }
  return new ChatError(res.status);
}

function currentBearer(userId: string) {
  const token = getToken();
  if (!token || userId !== getStoredAuthUserId()) throw new ChatError(401, 'login');
  return token;
}

// 同一客服账号共用换票锁。同一请求最多重发一次，并在异步换票后再次核对账号。
async function renewBearer(userId: string, rejected: string) {
  if (currentBearer(userId) === rejected) {
    if (!account()?.refresh_token?.trim()) {
      // 无法换票时，仅凭客服的拒绝不能判定尚未过期的社区登录已失效。
      throw new ChatError(401, accessTokenNeedsRefresh(rejected) ? 'login' : 'unavailable');
    }
    try {
      await refreshAccessToken();
    } catch (error) {
      if (isRefreshSessionFailure(error)) {
        throw new ChatError(401, 'login');
      }
      throw new ChatError(503, 'unavailable');
    }
  }
  return currentBearer(userId);
}

export async function requestChat(
  path: string,
  access?: ChatAccess,
  body?: object,
  signal?: AbortSignal,
  lastEvent?: string,
) {
  const events = path === 'events';
  const userId = access?.userId;
  const payload = body && JSON.stringify(body);
  async function send(bearer?: string, renewed = false) {
    const res = await fetch('/api/chat/' + path, {
      method: body ? 'POST' : 'GET',
      signal: events
        ? signal
        : signal
          ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
          : AbortSignal.timeout(15000),
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers: {
        ...(access && { 'X-Chat-Session': access.token }),
        ...(bearer && { Authorization: 'Bearer ' + bearer }),
        ...(events && { Accept: 'text/event-stream' }),
        ...(lastEvent && { 'Last-Event-ID': lastEvent }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: payload,
    });
    if (!res.ok) {
      const error = await responseError(res);
      // 同账号已成功换票仍被客服拒绝，继续弹社区登录框只会重复同一流程。
      if (renewed && error.issue === 'login') throw new ChatError(res.status, 'unavailable');
      throw error;
    }
    return res;
  }

  try {
    // 恢复会话时尚不知道是否正在排队。已知为 AI 的会话继续只使用访客凭证。
    const requiresLogin = path === 'handoff' || path.startsWith('handoff/') || access?.human;
    const bearer =
      userId && (requiresLogin || access.human === undefined) ? currentBearer(userId) : undefined;
    try {
      return await send(bearer);
    } catch (error) {
      if (signal?.aborted || !(error instanceof ChatError) || error.issue !== 'login' || !userId)
        throw error;
      const next = bearer ? await renewBearer(userId, bearer) : currentBearer(userId);
      signal?.throwIfAborted();
      return await send(next, !!bearer);
    }
  } catch (error) {
    if (!signal?.aborted && error instanceof ChatError && error.issue)
      access?.onAuthIssue?.(error.issue, path);
    throw error;
  }
}

export async function chatJson<T>(...args: Parameters<typeof requestChat>): Promise<T> {
  return (await requestChat(...args)).json();
}

export async function createSession(
  request: { language: string } | { token: string; requestId: string; language?: string },
) {
  const switching = 'requestId' in request;
  const { language } = request;
  // session/switch 省略 language 时沿用原会话语种，新建空白会话。
  const result = await chatJson<{ session_token: string; language?: string; channel_code?: string }>(
    switching ? 'session/switch' : 'session',
    switching ? { token: request.token } : undefined,
    switching ? { request_id: request.requestId, ...(language && { language }) } : { language },
  );
  if (
    !result.session_token ||
    (switching && result.session_token === request.token) ||
    (result.channel_code ?? 'default') !== 'default'
  )
    throw new ChatError(502);
  return { token: result.session_token, language: result.language };
}

export async function getSuggestions(language: string, signal: AbortSignal) {
  const data = await chatJson<Suggestions>(
    'suggestions?language=' + encodeURIComponent(language),
    undefined,
    undefined,
    signal,
  );
  return {
    recommended_questions: data.recommended_questions.filter((q) => q.text?.trim()),
    categories: data.categories
      .map((c) => ({ ...c, questions: c.questions.filter((q) => q.text?.trim()) }))
      .filter((c) => c.label && c.questions.length),
  };
}

export async function sessionLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  return navigator.locks ? await navigator.locks.request(name, task) : task();
}
