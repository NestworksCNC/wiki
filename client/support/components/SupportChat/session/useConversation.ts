import {
  ChatError,
  chatJson,
  getSuggestions,
  type ChatAccess,
  type ChatAuthIssue,
  type Feedback,
  type Message,
  type Outgoing,
  type Suggestions,
} from '@/services/supportChat';
import { createRandomId } from '@/utils/createRandomId';
import { useEffect, useMemo, useRef, useState } from 'react';
import { findOutgoingMessage } from '../messages/adaptMessage';
import { isVideoAttachment, prepareUpload, selectionError } from './attachments';
import { getVideoPoster } from './videoPoster';
import { watchConversation, type Snapshot } from './conversationSync';
import { readServiceHistory, recordServiceState, saveServiceHistory } from './serviceHistory';

type Action = 'handoff' | 'continue' | 'cancel';
type Receipt = Pick<Message, 'id' | 'message_seq'>;
type ReplyWait = Receipt & { version?: number | null; generating?: boolean; timedOut?: boolean };
const REPLY_WAIT_MS = 120_000;

// chat.generating 只覆盖单次执行。重试间隔可能没有生成标记，也没有新增消息。
function syncReply(wait: ReplyWait | undefined, next?: Snapshot): ReplyWait | undefined {
  if (!wait || !next || next.next_after_seq < wait.message_seq) return wait;
  const { mode, version } = next.support_state;
  if (mode !== 'ai' || next.conversation.status === 'resolved') return;
  // 空会话的版本为 null，首条消息分配初始版本时仍需等待回复。
  if (wait.version != null && version != null && version !== wait.version) return;
  for (let i = next.messages.length - 1; i >= 0; i--) {
    const message = next.messages[i];
    if (message.message_seq <= wait.message_seq) break;
    if (message.reply_to_message_id !== wait.id) continue;
    // 只有当前提问的回复或最终失败才结束等待，其他通知仍按原样展示。
    if (message.message_type === 1) return;
    if (message.message_type === 2 && message.system_code === 'ai_reply_failed') return;
  }
  return {
    ...wait,
    version: wait.version ?? version,
    generating: wait.generating || next.generating,
  };
}

interface Draft {
  text: string;
  pending?: Outgoing;
  fromSuggestion?: boolean;
  // 重试沿用首次发送时的游标，避免把已送达但丢失回执的消息再显示一次。
  afterSeq?: number;
}
function restoreDraft(key: string): Draft {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null') ?? { text: '' };
  } catch {
    return { text: '' };
  }
}
export interface Upload {
  file: File;
  upload: ReturnType<typeof prepareUpload>;
  poster?: Promise<string>;
  id?: string;
  status?: 'uploading' | 'failed';
}

type SentMessage = Receipt & { content: string; uploads: Upload[] };

function isSynced(snapshot: Snapshot | undefined, receipt: Receipt) {
  return (
    snapshot &&
    snapshot.next_after_seq >= receipt.message_seq &&
    snapshot.messages.some((message) => message.id === receipt.id)
  );
}

export function useConversation(
  token: string,
  id: string,
  active: boolean,
  expired: () => void,
  userId: string,
) {
  const draftKey = 'supportChat.draft.' + id;
  const [draft, setDraft] = useState<Draft>(() => restoreDraft(draftKey));
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [serviceHistory, setServiceHistory] = useState(() => readServiceHistory(id));
  const latestSnapshot = useRef<Snapshot>();
  const [suggestions, setSuggestions] = useState<{ language: string; data: Suggestions }>();
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  // 已收回执、尚未同步的消息仅参与展示。连续发送时不能用新气泡覆盖上一条。
  const [sent, setSent] = useState<SentMessage[]>([]);
  const [replyWait, setReplyWait] = useState<ReplyWait>();
  const [error, setError] = useState('');
  const [uploads, setUploads] = useState<Upload[]>([]);
  // 只在当前会话保留小封面。回看历史时不为生成缩略图下载整个视频。
  const videoPosters = useRef(new Map<string, Promise<string>>());
  const [votes, setVotes] = useState<Record<string, Feedback>>({});
  const sync = useRef<ReturnType<typeof watchConversation>>();
  const wait = useRef<{
    action: Action;
    request_id: string;
    expected_version: number;
  }>();
  const expire = useRef(expired);
  expire.current = expired;
  const lifetime = useRef<AbortController>();
  // 推荐和分类跟随会话，社区切换语言时不单独刷新。
  const language = snapshot?.language;
  const [authIssue, setAuthIssue] = useState<ChatAuthIssue>();
  const [loginAction, setLoginAction] = useState<Action>();
  const blocked = useRef(false);
  const access = useMemo<ChatAccess>(() => {
    return {
      token,
      userId,
      onAuthIssue(issue, path) {
        if (blocked.current || lifetime.current?.signal.aborted) return;
        // 转人工尚未受理，保留当前 AI 会话的收发和订阅。人工阶段仍须完整鉴权。
        if (path === 'handoff' && issue === 'unavailable') {
          setError('supportChatHandoffUnavailable');
          return;
        }
        blocked.current = true;
        sync.current?.stop();
        if (issue === 'expired') {
          expire.current();
          return;
        }
        setAuthIssue(issue);
      },
    };
  }, [token, userId]);

  function retry() {
    if (!authIssue) return sync.current?.refresh();
    setAuthIssue(undefined);
    setOffline(true);
    setError('');
    blocked.current = false;
    setLoginAction(undefined);
  }

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  useEffect(() => {
    saveServiceHistory(id, serviceHistory);
  }, [id, serviceHistory]);

  // 每个问题只计时一次。超时后继续同步，迟到的回复仍可清除提示。
  const questionId = replyWait?.id;
  useEffect(() => {
    if (!questionId) return;
    const timer = setTimeout(() => {
      setReplyWait((wait) => (wait?.id === questionId ? { ...wait, timedOut: true } : wait));
    }, REPLY_WAIT_MS);
    return () => clearTimeout(timer);
  }, [questionId]);

  useEffect(() => {
    if (!active || !access.token || authIssue) return;
    const connection = watchConversation(
      access,
      (next) => {
        const previousSeq = latestSnapshot.current?.next_after_seq ?? 0;
        latestSnapshot.current = next;
        setSnapshot(next);
        setSent((items) => (items.length ? items.filter((item) => !isSynced(next, item)) : items));
        setReplyWait((wait) => syncReply(wait, next));
        setServiceHistory((history) => recordServiceState(history, next, previousSeq));
        if (next.support_state.mode !== 'ai') {
          setError((previous) => (previous === 'supportChatHandoffUnavailable' ? '' : previous));
        }
        setOffline(false);
      },
      () => setOffline(true),
    );
    sync.current = connection;
    return () => {
      connection.stop();
      sync.current = undefined;
    };
  }, [active, access, authIssue]);

  useEffect(() => {
    if (!active || !language || suggestions?.language === language) return;
    const controller = new AbortController();
    getSuggestions(language, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setSuggestions({ language, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSuggestions(undefined);
      });
    return () => controller.abort();
  }, [active, language, suggestions?.language]);

  function save(next: Draft) {
    setDraft(next);
    try {
      if (next.text || next.pending) sessionStorage.setItem(draftKey, JSON.stringify(next));
      else sessionStorage.removeItem(draftKey);
    } catch {
      setError('supportChatStorageError');
    }
  }
  function discard() {
    save({ text: draft.text });
    setUploads([]);
    setError('');
  }
  function select(files: File[]) {
    if (!files.length) return;
    const issue = selectionError([...uploads.map((u) => u.file), ...files]);
    if (issue) {
      setError(issue);
      return;
    }
    const added = files.map((file) => ({
      file,
      upload: prepareUpload(file),
      poster: isVideoAttachment(file.name)
        ? getVideoPoster(file, lifetime.current?.signal).catch(() => '')
        : undefined,
    }));
    setUploads([...uploads, ...added]);
    setError('');
  }
  function remove(index: number) {
    setUploads(uploads.filter((_, i) => i !== index));
    setError('');
  }
  const state = snapshot?.support_state;
  const mode = snapshot?.conversation.status === 'resolved' ? 'resolved' : state?.mode;
  const ready = !!(active && snapshot && !authIssue && !offline && !busy);
  const idle = ready && !draft.pending;
  const posting = busy ? draft.pending : undefined;
  const sending = !!posting || (busy && uploads.some((item) => item.status === 'uploading'));
  const outgoingText = posting?.content ?? draft.text.trim();
  const echo =
    posting && snapshot && draft.afterSeq !== undefined
      ? findOutgoingMessage(snapshot.messages, draft.afterSeq, posting)
      : undefined;
  const localMessages =
    sending && !echo && (outgoingText || uploads.length)
      ? [...sent, { id: posting?.client_message_id ?? 'upload', content: outgoingText, uploads }]
      : sent;
  // 推荐问题即使与草稿同文也不消耗草稿。旧缓存没有来源标记时才按内容判断。
  const pendingSuggestion =
    draft.fromSuggestion ?? (!!draft.pending && draft.pending.content !== draft.text.trim());
  const inputText =
    pendingSuggestion && draft.text
      ? draft.text
      : sending
        ? ''
        : (draft.pending?.content ?? draft.text);
  const generating = !!(snapshot?.generating || (!sending && replyWait?.generating));
  // 发送期间先跟随本地气泡。回执确认后沿用原来的回复关联、重试和超时逻辑。
  const showReplyProgress =
    !offline &&
    !authIssue &&
    (sending
      ? !!outgoingText &&
        (mode === 'ai' || mode === 'resolved') &&
        (!echo || !!syncReply(echo, snapshot))
      : !replyWait?.timedOut && (!!replyWait || (generating && !draft.pending)));

  async function perform(task: (signal: AbortSignal) => Promise<void>, action?: Action) {
    const signal = lifetime.current?.signal;
    if (!ready || !signal || signal.aborted) return;
    setBusy(true);
    setError('');
    try {
      await task(signal);
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof ChatError && e.issue) {
        if (e.issue === 'login') setLoginAction(action);
        return;
      }
      setError('supportChatFailed');
    } finally {
      if (!signal.aborted) {
        setBusy(false);
        void sync.current?.refresh();
      }
    }
  }

  function send(question?: string) {
    const content = question ?? draft.text;
    const fromSuggestion = question !== undefined || pendingSuggestion;
    if (
      !draft.pending &&
      ((!content.trim() && !uploads.length) || Array.from(content).length > 600)
    )
      return;
    if (question && (!idle || uploads.length || mode !== 'ai')) return;
    void perform(async (signal) => {
      let body = draft.pending;
      if (!body) {
        const ids: string[] = [];
        for (const [index, item] of uploads.entries()) {
          if (item.id) {
            ids.push(item.id);
            continue;
          }
          const update = (next: Upload) =>
            setUploads((current) => current.map((entry, i) => (i === index ? next : entry)));
          update({ ...item, status: 'uploading' });
          try {
            const id = await item.upload(access, signal);
            if (item.poster) videoPosters.current.set(id, item.poster);
            update({ ...item, id, status: undefined });
            ids.push(id);
          } catch (e) {
            update({ ...item, status: 'failed' });
            if (e instanceof ChatError && e.issue) throw e;
            setError(
              e instanceof ChatError && e.status === 429
                ? 'supportChatUploadQuota'
                : e instanceof ChatError && e.status === 413
                  ? 'supportChatFileSize'
                  : 'supportChatUploadError',
            );
            return;
          }
        }
        body = {
          content: content.trim(),
          client_message_id: createRandomId(),
          ...(ids.length && { attachment_ids: ids }),
        };
        if (signal.aborted) return;
        const afterSeq = Math.max(
          latestSnapshot.current?.next_after_seq ?? 0,
          sent.at(-1)?.message_seq ?? 0,
        );
        save({ text: draft.text, pending: body, afterSeq, fromSuggestion });
      }
      try {
        const ack = await chatJson<Receipt>('messages', access, body, signal);
        if (!ack.id || !Number.isSafeInteger(ack.message_seq) || ack.message_seq < 1)
          throw new ChatError(502);
        if (signal.aborted) return;
        if (!isSynced(latestSnapshot.current, ack) && (body.content || uploads.length)) {
          // 用本次已确认的附件 ID，避免把重试前捕获的失败状态带入气泡。
          const { content, attachment_ids } = body;
          const item: SentMessage = {
            id: ack.id,
            message_seq: ack.message_seq,
            content,
            uploads: uploads.map((file, i) => ({
              ...file,
              id: attachment_ids?.[i],
              status: undefined,
            })),
          };
          setSent((items) => [...items, item]);
        }
        if (body.content && (mode === 'ai' || mode === 'resolved')) {
          // 人工结束后再次提问会重新进入 AI。回复也可能比发送回执先同步到本地。
          const question = {
            id: ack.id,
            message_seq: ack.message_seq,
            version: mode === 'ai' ? state?.version : undefined,
          };
          setReplyWait(syncReply(question, latestSnapshot.current));
        }
        save({ text: fromSuggestion ? draft.text : '' });
        setUploads([]);
      } catch (e) {
        if (signal.aborted) return;
        if (
          e instanceof ChatError &&
          (e.status === 409 ||
            e.status === 422 ||
            (body.attachment_ids && [404, 410].includes(e.status)))
        ) {
          save({ text: draft.text || body.content });
          setUploads(
            uploads.map(({ file, poster }) => ({
              file,
              poster,
              upload: prepareUpload(file),
            })),
          );
          setError('supportChatRejected');
          return;
        }
        if (e instanceof ChatError && e.issue) throw e;
        setError('supportChatUnconfirmed');
      }
    });
  }

  function handoff(action: Action) {
    const conversationId = snapshot?.conversation.id;
    if (!idle || !conversationId) return;
    if (!userId) return;
    void perform(async (signal) => {
      const version = state?.version;
      let payload = {};
      if (action !== 'handoff') {
        if (!version || mode !== 'waiting') return;
        if (wait.current?.action !== action || wait.current.expected_version !== version) {
          wait.current = {
            action,
            request_id: createRandomId(),
            expected_version: version,
          };
        }
        payload = {
          request_id: wait.current.request_id,
          expected_version: version,
        };
      }
      const result = await chatJson<{
        id: string;
        status: string;
        version?: number;
      }>(action === 'handoff' ? action : 'handoff/' + action, access, payload, signal);
      if (
        result.id !== conversationId ||
        (action === 'handoff'
          ? !['waiting_human', 'human'].includes(result.status)
          : result.version !== Number(version) + 1 ||
            result.status !== (action === 'cancel' ? 'ai' : 'waiting_human'))
      )
        throw new ChatError(502);
      if (signal.aborted) return;
      if (action === 'handoff') {
        // 只有明确成功的用户操作才生成气泡。坐席通知可能比请求回执更早到达。
        const after = snapshot.next_after_seq;
        setServiceHistory((history) => {
          if (
            history.some(
              (entry) =>
                entry.type === 'handoff' &&
                entry.version === result.version &&
                entry.after === after,
            )
          )
            return history;
          const item = { type: 'handoff' as const, after, version: result.version };
          const at = history.findIndex(
            (entry) =>
              (entry.version ?? 0) > (result.version ?? 0) ||
              (entry.type === 'service_connected' &&
                entry.version === result.version &&
                entry.after === after),
          );
          return at < 0
            ? [...history, item]
            : [...history.slice(0, at), item, ...history.slice(at)];
        });
      }
      access.human = action !== 'cancel';
      wait.current = undefined;
    }, action);
  }
  function rate(message_id: string, feedback: Feedback) {
    void perform(async (signal) => {
      const result = await chatJson<{ message_id: string; feedback: Feedback }>(
        'feedback',
        access,
        { message_id, feedback },
        signal,
      );
      if (result.message_id !== message_id || result.feedback !== feedback)
        throw new ChatError(502);
      setVotes((previous) => ({ ...previous, [message_id]: feedback }));
    });
  }
  return {
    snapshot,
    serviceHistory,
    suggestions: suggestions?.language === language ? suggestions?.data : undefined,
    mode,
    ready,
    idle,
    busy,
    sending,
    inputText,
    localMessages,
    showReplyProgress,
    generating,
    error: error || (replyWait?.timedOut && idle ? 'supportChatReplyTimeout' : ''),
    offline,
    uploads,
    videoPosters: videoPosters.current,
    select,
    discard,
    remove,
    draft,
    save,
    send,
    handoff,
    rate,
    votes,
    retry,
    authIssue,
    loginAction,
    access,
  };
}
