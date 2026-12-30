import { normalizeSseNewlines, parseSseEventBlock } from '@/services/http/sse/parseSseEvent';
import { ChatError, requestChat, type ChatAccess, type ChatState } from '@/services/supportChat';
import { createRandomId } from '@/utils/createRandomId';

export interface Snapshot extends ChatState {
  generating: boolean;
}

export function mergePage(
  previous: Snapshot | undefined,
  page: ChatState,
  generating: boolean,
): Snapshot {
  let seq = previous?.next_after_seq ?? 0;
  const id = previous?.conversation.id;
  if (
    (page.channel_code ?? 'default') !== 'default' ||
    !page.language ||
    !page.support_state ||
    (id && page.conversation.id !== id) ||
    (page.has_more && !page.messages.length)
  )
    throw new ChatError(502);
  for (const message of page.messages) {
    if (!message.id || !Number.isSafeInteger(message.message_seq) || message.message_seq <= seq)
      throw new ChatError(502);
    seq = message.message_seq;
  }
  if (seq !== page.next_after_seq) throw new ChatError(502);
  const earlier = previous?.messages ?? [];
  return {
    ...page,
    generating,
    messages: page.messages.length ? earlier.concat(page.messages) : earlier,
  };
}

// 事件 ID 只用于 SSE 续接，消息序号只用于增量读取。通知到达时合并排队，不能丢掉读取期间的新变化。
export function watchConversation(
  access: ChatAccess,
  publish: (snapshot: Snapshot) => void,
  onFailure: () => void,
) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let snapshot: Snapshot | undefined;
  let busy = false;
  let dirty = false;
  let stream: AbortController | undefined;
  let streamHuman = false;
  let ready = false;
  let lastEvent = '';
  let checkpoint = '';
  let hint: { generation_id: string; version: number } | undefined;
  let nextAttempt = 0;
  let backoff = 1000;
  let lastRead = 0;
  let lastHeartbeat = 0;
  let heartbeatSeq = 0;
  const pageId = createRandomId();

  function fail(error: unknown) {
    if (signal.aborted) return;
    if (error instanceof ChatError && error.issue) return;
    onFailure();
  }

  async function refresh() {
    if (signal.aborted) return;
    dirty = true;
    if (busy) return;
    busy = true;
    try {
      while (dirty && !signal.aborted) {
        dirty = false;
        const eventId = checkpoint;
        const candidate = hint;
        let next = snapshot;
        do {
          const response = await requestChat(
            'state?after_seq=' + (next?.next_after_seq ?? 0) + '&limit=100',
            access,
            undefined,
            signal,
          );
          const data: ChatState = await response.json();
          if (signal.aborted) return;
          const generating =
            !!candidate &&
            candidate === hint &&
            data.conversation.status === 'ai' &&
            data.support_state.mode === 'ai' &&
            response.headers.get('X-Chat-Version') === String(candidate.version) &&
            response.headers.get('X-Chat-Generation') === candidate.generation_id;
          next = mergePage(next, data, generating);
        } while (next.has_more);
        snapshot = next;
        lastRead = Date.now();
        if (eventId && eventId === checkpoint) lastEvent = eventId;
        access.human = ['waiting', 'assigned'].includes(next.support_state.mode);
        publish(next);
        // 转人工和返回 AI 会改变鉴权要求，按最新阶段重新订阅。
        if (stream && streamHuman !== access.human) stream.abort();
        if (next.conversation.id && !stream && Date.now() >= nextAttempt) void connect();
      }
    } catch (error) {
      fail(error);
      stream?.abort();
    } finally {
      busy = false;
    }
  }

  function receive(block: string) {
    const frame = parseSseEventBlock(block);
    if (!frame) return;
    const { event, data, id } = frame;
    if (!id || !/^v1\.[0-9a-f]{32}\.\d{1,20}-\d{1,20}$/.test(id)) return;
    if (event === 'chat.reset') {
      hint = undefined;
      ready = false;
      lastEvent = checkpoint = '';
      return;
    }
    if (event === 'chat.ready') {
      ready = true;
      backoff = 1000;
    }
    if (!ready) return;
    if (event === 'chat.generating') {
      const value = JSON.parse(data);
      if (typeof value?.generation_id !== 'string' || !Number.isSafeInteger(value.version)) return;
      hint = value;
    } else if (event === 'chat.ready' || event === 'chat.changed') {
      checkpoint = id;
    } else return;
    void refresh();
  }

  async function connect() {
    const connection = new AbortController();
    stream = connection;
    streamHuman = !!access.human;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    function renew() {
      clearTimeout(timeout);
      timeout = setTimeout(() => connection.abort(), 45000);
    }
    try {
      renew();
      const response = await requestChat('events', access, undefined, connection.signal, lastEvent);
      if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream'))
        return;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      while (!connection.signal.aborted) {
        const part = await reader.read();
        if (part.done || connection.signal.aborted) break;
        renew();
        const blocks = normalizeSseNewlines(
          pending + decoder.decode(part.value, { stream: true }),
        ).split('\n\n');
        pending = blocks.pop() ?? '';
        if (pending.length > 65536) break;
        blocks.forEach(receive);
      }
    } catch {
      // SSE 不可用时保留轮询。会话和登录错误由请求层统一通知。
    } finally {
      clearTimeout(timeout);
      connection.abort();
      stream = undefined;
      ready = false;
      hint = undefined;
      const phaseChanged = streamHuman !== access.human;
      nextAttempt = phaseChanged ? 0 : Date.now() + backoff;
      backoff = phaseChanged ? 1000 : Math.min(30000, backoff * 2);
      if (!signal.aborted) void refresh();
    }
  }

  function check() {
    if (document.hidden || signal.aborted) return;
    const now = Date.now();
    const state = snapshot?.support_state;
    let interval = Infinity;
    if (!snapshot || (snapshot.conversation.id && !ready)) interval = 3000;
    else if (snapshot.generating) interval = 15000;
    else if (!snapshot.conversation.id || state?.mode === 'waiting') interval = 30000;
    const due = (state?.next_prompt_at ?? 0) * 1000;
    if (
      !busy &&
      (now - lastRead >= interval || (state?.mode === 'waiting' && lastRead < due && due <= now))
    )
      void refresh();
    if (state?.mode === 'assigned' && snapshot?.conversation.id && now - lastHeartbeat >= 15000) {
      lastHeartbeat = now;
      void requestChat(
        'presence',
        access,
        { page_id: pageId, kind: 'heartbeat', seq: ++heartbeatSeq },
        signal,
      ).catch(() => {});
    }
  }
  function resume() {
    if (!document.hidden) void refresh();
  }
  const timer = setInterval(check, 1000);
  window.addEventListener('online', resume);
  document.addEventListener('visibilitychange', resume);
  function stop() {
    lifetime.abort();
    stream?.abort();
    clearInterval(timer);
    window.removeEventListener('online', resume);
    document.removeEventListener('visibilitychange', resume);
  }
  void refresh();
  return { refresh, stop };
}
