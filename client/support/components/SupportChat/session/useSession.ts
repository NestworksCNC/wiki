import { getAppLocale, chatLanguage } from '@/locales/appLocale';
import { ChatError, createSession, sessionLock } from '@/services/supportChat';
import { getStoredAuthUserId, isLoggedIn } from '@/utils/authSession';
import { createRandomId } from '@/utils/createRandomId';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

interface Session {
  token: string;
  id: string;
  language?: string;
  switching?: { language?: string; requestId: string };
}
const prefix = 'wiki.support.default.';

// 当前页登录、登出和其他标签页切换账号都需要同步切换客服会话。
function subscribeOwner(update: () => void) {
  window.addEventListener('auth:login', update);
  window.addEventListener('auth:logout', update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener('auth:login', update);
    window.removeEventListener('auth:logout', update);
    window.removeEventListener('storage', update);
  };
}

function chatOwner() {
  return isLoggedIn() ? getStoredAuthUserId() : '';
}

export function useChatOwner() {
  return useSyncExternalStore(subscribeOwner, chatOwner, () => '');
}

// 只接续未发送的文字。待确认消息绑定原会话，目标会话已有的草稿也不能覆盖。
function moveTextDraft(fromId: string, toId: string) {
  const source = 'supportChat.draft.' + fromId;
  const target = 'supportChat.draft.' + toId;
  const value = sessionStorage.getItem(source);
  if (value === null) return true;
  let draft;
  try {
    draft = JSON.parse(value);
  } catch {
    return false;
  }
  if (draft?.pending || typeof draft?.text !== 'string') return false;
  if (sessionStorage.getItem(target) === null) sessionStorage.setItem(target, value);
  sessionStorage.removeItem(source);
  return true;
}

function current(storage: Storage, key: string): Session | undefined {
  const raw = storage.getItem(key);
  if (!raw) return;
  const value = JSON.parse(raw);
  if (typeof value?.token === 'string' && typeof value.id === 'string') return value;
}

// 转人工依赖原访客令牌。账号已有历史时，仅在当前标签页继续本次咨询。
export function claimGuestSession(userId: string, sessionId: string, hasConversation: boolean) {
  const guestKey = prefix + 'guest';
  const key = prefix + 'user.' + userId;
  const guest = current(localStorage, guestKey);
  if (!guest || guest.id !== sessionId || guest.switching) return false;
  const hasHistory = !!(localStorage.getItem(key) || sessionStorage.getItem(key));
  if (hasHistory && !hasConversation && !sessionStorage.getItem('supportChat.draft.' + guest.id))
    return true;
  const storage = hasHistory ? sessionStorage : localStorage;
  storage.setItem(key, JSON.stringify(guest));
  localStorage.removeItem(guestKey);
  return true;
}

const sessionChanged = 'supportChat:sessionChanged';

async function updateSession(
  scope: string,
  action: 'open' | 'switch' | 'expired' | 'language',
  previous?: Pick<Session, 'id'>,
  language?: string,
) {
  const key = prefix + scope;
  const result = await sessionLock(key, async () => {
    const target = language ?? chatLanguage(getAppLocale());
    const storage = sessionStorage.getItem(key) ? sessionStorage : localStorage;
    let stored = current(storage, key);
    if (action === 'language' && !stored) return;
    if (previous && stored && stored.id !== previous.id) {
      if (action === 'language' && stored.language !== target) throw new ChatError(409);
      return stored;
    }
    if (action === 'expired' && !stored?.switching) {
      storage.removeItem(key);
      stored = undefined;
    }
    if (stored && (action === 'switch' || action === 'language') && !stored.switching) {
      stored = {
        ...stored,
        // 重试沿用原请求。手动新建不带语言，不能用重试时的页面语言补齐。
        switching: {
          requestId: createRandomId(),
          ...(action === 'language' && { language: target }),
        },
      };
      storage.setItem(key, JSON.stringify(stored));
    }
    if (stored && !stored.switching) return stored;
    try {
      const created = await createSession(
        stored?.switching ? { ...stored.switching, token: stored.token } : { language: target },
      );
      const next = {
        token: created.token,
        id: createRandomId(),
        language: created.language || stored?.switching?.language || stored?.language || target,
      };
      if (current(storage, key)?.id !== stored?.id) return current(storage, key);
      storage.setItem(key, JSON.stringify(next));
      return next;
    } catch (e) {
      if (
        stored &&
        current(storage, key)?.id === stored.id &&
        e instanceof ChatError &&
        (e.issue === 'expired' || e.status === 409 || e.status === 422)
      ) {
        if (e.issue === 'expired') storage.removeItem(key);
        else storage.setItem(key, JSON.stringify({ ...stored, switching: undefined }));
      }
      throw e;
    }
  });
  if (previous && result && previous.id !== result.id) {
    sessionStorage.removeItem('supportChat.draft.' + previous.id);
    sessionStorage.removeItem('supportChat.history.' + previous.id);
  }
  return result;
}

// 只检查当前账号已有的会话，不能因浏览文档创建访客。
export function getLanguageSwitch(to: string) {
  const language = chatLanguage(to);
  const owner = chatOwner();
  const scope = owner ? 'user.' + owner : 'guest';
  const key = prefix + scope;
  const stored = current(sessionStorage, key) ?? current(localStorage, key);
  if (!stored) return;
  if (!stored.switching?.language && stored.language && chatLanguage(stored.language) === language)
    return;
  return { scope, id: stored.id, language };
}

export type LanguageSwitch = NonNullable<ReturnType<typeof getLanguageSwitch>>;

// 浮窗与页面共享进行中的切换。失败时保留账号范围，再次连接前先核对语种。
let pageSwitch: { scope: string; ready?: Promise<void> } | undefined;

export async function switchChatLanguage(change: LanguageSwitch) {
  let result = await updateSession(change.scope, 'language', change, change.language);
  // 上次切换丢失回执时，要先用原请求号取回凭证，再应用本次明确选择的语种。
  if (result && result.language !== change.language && result.id !== change.id) {
    result = await updateSession(change.scope, 'language', result, change.language);
  }
  // 菜单选择成功后也要取消旧页面的重试，避免浮窗重新挂载时切回原语种。
  if (pageSwitch?.scope === change.scope) pageSwitch = undefined;
  // storage 事件只通知其他标签页。当前页要用新凭证重新挂载会话。
  if (result && result.id !== change.id) {
    window.dispatchEvent(new CustomEvent(sessionChanged, { detail: prefix + change.scope }));
  }
}

// 通过 URL 直接访问文档时，静默恢复该语种的会话。
export async function syncPageLanguage() {
  if (pageSwitch?.ready) return pageSwitch.ready;
  const change = getLanguageSwitch(getAppLocale());
  if (!change) {
    pageSwitch = undefined;
    return;
  }
  const ready = switchChatLanguage(change).catch(error => {
    pageSwitch = { scope: change.scope };
    throw error;
  });
  pageSwitch = { scope: change.scope, ready };
  return ready;
}

// 仅保存客服自己的访客凭证。多标签页同时首次打开或换会话时，以锁内的最新记录为准。
export function useSession(scope: string, open: boolean) {
  const key = prefix + scope;
  const initialId = 'initial.' + scope;
  const [session, setSession] = useState<Session>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const connect = useCallback(
    async (action: 'open' | 'switch' | 'expired' = 'open', previous?: Session) => {
      setBusy(true);
      setFailed(false);
      try {
        if (action === 'open' && pageSwitch?.scope === scope) await syncPageLanguage();
        // 访客凭证失效后，重新连接及失败重试期间继续使用当前身份的临时草稿。
        if (action === 'expired' && previous && moveTextDraft(previous.id, initialId)) {
          setSession(undefined);
        }
        const result = await updateSession(scope, action, previous);
        if (action !== 'switch' && result) moveTextDraft(initialId, result.id);
        setSession(result);
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [scope, initialId],
  );

  useEffect(() => {
    const reset = () => {
      setSession(undefined);
      setFailed(false);
    };
    const sync = (event: StorageEvent) => {
      if (event.storageArea === localStorage && sessionStorage.getItem(key)) return;
      if (event.key === key || event.key === null) reset();
    };
    window.addEventListener('storage', sync);
    const onSwitch = (event: Event) => {
      if ((event as CustomEvent).detail === key) reset();
    };
    window.addEventListener(sessionChanged, onSwitch);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(sessionChanged, onSwitch);
    };
  }, [key]);

  // 再次展开沿用已恢复的凭证，避免先启动订阅又因重复 connect 将其打断。
  useEffect(() => {
    if (!open && failed) {
      setSession(undefined);
      setFailed(false);
    }
    if (open && !session && !busy && !failed) void connect();
  }, [open, session, busy, failed, connect]);
  return { session, connect, failed, busy, localId: session?.id ?? initialId };
}
