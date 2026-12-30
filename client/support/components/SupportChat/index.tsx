import { LoginModal } from '@/components/AuthLogin';
import Button from '@/components/Button';
import useIntlMessages from '@/hooks/useIntlMessages';
import { DialogCloseSVG, PlusOutlinedSVG, SupportChatSVG } from '@/icons/generated';
import type { Category } from '@/services/supportChat';
import type { AuthResult } from '@/services/auth';
import { getStoredAuthUserId, isLoggedIn, saveAuthSession } from '@/utils/authSession';
import { App, Tooltip } from 'antd';
import { OverlayScrollbarsComponent } from 'overlayscrollbars-react';
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CategoryGuide } from './guidance/CategoryGuide';
import { QuestionNavigation } from './guidance/QuestionNavigation';
import { Topics } from './guidance/Topics';
import { Welcome } from './guidance/Welcome';
import styles from './index.less';
import { UploadCard } from './messages/blocks/AttachmentCard';
import { MessageBubble, UserBubble } from './messages/bubble/MessageBubble';
import { ReplyProgress } from './messages/bubble/Reply';
import { serviceTimeline } from './messages/presets';
import type { BlockContext } from './messages/types';
import NewChatModal from './NewChatModal';
import { useConversation } from './session/useConversation';
import { claimGuestSession, useChatOwner, useSession } from './session/useSession';

const MAX_LENGTH = 600;

interface LoginRequest {
  sessionId: string;
  conversationId?: string;
  action: 'handoff' | 'restore';
  ownerId?: string;
  recover?: () => void;
}

interface Access {
  userId: string;
  login: (request: LoginRequest) => void;
  resume?: LoginRequest;
  clearResume: () => void;
}

export default function SupportChat() {
  // 入口只在首次点击时加载。其他标签页切换账号不应主动展开窗口。
  const initialClick = useRef(true);
  useLayoutEffect(() => { initialClick.current = false; }, []);
  const currentUserId = useChatOwner();
  const { messages: m } = useIntlMessages();
  const { message } = App.useApp();
  const [login, setLogin] = useState<LoginRequest>();
  const [resume, setResume] = useState<LoginRequest & { userId: string }>();
  const activeLogin = useRef<LoginRequest>();
  useLayoutEffect(() => {
    activeLogin.current = login;
    return () => {
      activeLogin.current = undefined;
    };
  }, [login]);
  useEffect(() => {
    if (resume && currentUserId !== resume.userId) setResume(undefined);
  }, [currentUserId, resume]);

  // 登录成功回调触发前先保留游客浮窗，避免全局登录事件提前切换会话。
  const userId = login ? (login.ownerId ?? '') : currentUserId;
  const scope = userId ? 'user.' + userId : 'guest';
  function finishLogin(result: AuthResult) {
    if (!login || activeLogin.current !== login) return;
    if ((login.ownerId ?? '') !== getStoredAuthUserId()) {
      setLogin(undefined);
      return;
    }
    try {
      saveAuthSession(result);
    } catch {
      message.error(m.supportChatStorageError);
      return;
    }
    const owner = getStoredAuthUserId();
    if (!owner || !isLoggedIn()) return;
    activeLogin.current = undefined;
    try {
      if (login.ownerId) {
        // 原账号重新认证时继续使用原来的会话和草稿，切换账号时不迁移。
        if (owner === login.ownerId) {
          login.recover?.();
          if (login.action !== 'restore') setResume({ ...login, userId: owner });
        }
      } else if (claimGuestSession(owner, login.sessionId, !!login.conversationId)) {
        setResume({ ...login, userId: owner });
      } else message.error(m.supportChatFailed);
    } catch {
      message.error(m.supportChatStorageError);
    }
    setLogin(undefined);
  }
  const access: Access = {
    userId,
    login: setLogin,
    resume: resume?.userId === userId ? resume : undefined,
    clearResume: () => setResume(undefined),
  };
  return (
    <>
      <Widget key={scope} scope={scope} access={access} initiallyOpen={initialClick.current} />
      <LoginModal open={!!login} onAuthSuccess={finishLogin} onCancel={() => setLogin(undefined)} />
    </>
  );
}

function Widget({ scope, access, initiallyOpen }: { scope: string; access: Access; initiallyOpen: boolean }) {
  const { messages: m } = useIntlMessages();
  const [open, setOpen] = useState(initiallyOpen || !!access.resume);
  const [focusedInput, setFocusedInput] = useState<HTMLTextAreaElement | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const connection = useSession(scope, open);
  const close = () => {
    access.clearResume();
    setOpen(false);
    launcher.current?.focus({ preventScroll: true });
  };
  return (
    <div
      className={styles.widget}
      onFocus={({ target }) => {
        if (!(target instanceof HTMLTextAreaElement)) return;
        // 首次连接成功会重新挂载面板，仅在草稿内容相同时接续原来的光标和选区。
        if (focusedInput && focusedInput !== target && focusedInput.value === target.value) {
          target.setSelectionRange(
            focusedInput.selectionStart,
            focusedInput.selectionEnd,
            focusedInput.selectionDirection,
          );
        }
        setFocusedInput(target);
      }}
      onBlur={() => setFocusedInput(null)}
    >
      <button
        type="button"
        className={styles.launcher}
        ref={launcher}
        aria-label={open ? m.supportChatClose : m.supportChatOpen}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <SupportChatSVG width={48} height={48} aria-hidden />
      </button>
      <Panel
        key={connection.session?.id}
        panelId={panelId}
        focusInput={!!focusedInput}
        open={open}
        close={close}
        connection={connection}
        access={access}
      />
    </div>
  );
}

interface PanelProps {
  panelId: string;
  focusInput: boolean;
  open: boolean;
  close: () => void;
  connection: ReturnType<typeof useSession>;
  access: Access;
}
function Panel({ panelId, focusInput, open, close, connection, access }: PanelProps) {
  const { messages: m } = useIntlMessages();
  const { session, connect, failed } = connection;
  const chat = useConversation(
    session?.token ?? '',
    connection.localId,
    open && !connection.busy && !failed,
    () => connect('expired', session),
    access.userId,
  );
  const { snapshot, suggestions, mode, draft, uploads, idle, ready, busy, send, handoff } = chat;
  const [navigation, setNavigation] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [guides, setGuides] = useState<{ after: number; category: Category }[]>([]);
  const content = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<HTMLElement | null>(null);
  const follow = useRef(true);
  const picker = useRef<HTMLInputElement>(null);
  const pickingFile = useRef(false);
  const nav = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messages = snapshot?.messages ?? [];
  const { showReplyProgress, localMessages, sending, inputText } = chat;
  const messageCount = messages.length + localMessages.length;
  const state = snapshot?.support_state;
  const waiting = mode === 'waiting' && !!state?.version;
  const cancel = waiting && state?.can_cancel;
  const overdue = waiting && state?.wait_overdue;
  const status = useMemo(
    () =>
      serviceTimeline(
        snapshot?.messages ?? [],
        chat.serviceHistory,
        state,
        m.supportChatHandoffAction,
      ),
    [snapshot?.messages, chat.serviceHistory, state, m.supportChatHandoffAction],
  );
  const needsFirstMessage = !!access.userId && !snapshot?.conversation.id && !chat.authIssue;
  const categories = suggestions?.categories ?? [];
  const canAsk = idle && mode === 'ai' && !uploads.length;
  const canEditText = !draft.pending && !busy;
  const canEditAttachments = canEditText && !!session && !connection.busy && !failed;

  // 仅用户主动点击人工客服才能弹登录。过期时恢复原会话，不重放取消或继续排队。
  function requestHuman() {
    if (!session) return;
    const recover = chat.authIssue === 'login';
    if (!recover && (!idle || needsFirstMessage)) return;
    follow.current = true;
    if (recover || !access.userId || !isLoggedIn() || getStoredAuthUserId() !== access.userId) {
      access.login({
        ownerId: access.userId,
        sessionId: session.id,
        conversationId: snapshot?.conversation.id,
        action: recover && chat.loginAction !== 'handoff' ? 'restore' : 'handoff',
        recover: recover ? chat.retry : undefined,
      });
      return;
    }
    handoff('handoff');
  }

  // 只续办当前登录发起的操作。登录期间可能已换会话、接入坐席或结束排队。
  const resumed = useRef<LoginRequest>();
  useEffect(() => {
    const pending = access.resume;
    if (!pending || pending === resumed.current) return;
    if (pending.action === 'restore' || chat.authIssue) {
      access.clearResume();
      return;
    }
    if (!idle || !snapshot) return;
    resumed.current = pending;
    access.clearResume();
    if (
      !pending.conversationId ||
      pending.sessionId !== session?.id ||
      pending.conversationId !== snapshot.conversation.id
    )
      return;
    if (pending.action === 'handoff' && mode === 'ai') handoff('handoff');
  }, [access, chat.authIssue, handoff, idle, mode, session?.id, snapshot]);

  useEffect(() => {
    const input = picker.current;
    if (!input) return;
    const finish = () => {
      pickingFile.current = false;
    };
    input.addEventListener('change', finish);
    input.addEventListener('cancel', finish);
    return () => {
      finish();
      input.removeEventListener('change', finish);
      input.removeEventListener('cancel', finish);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      setConfirm(false);
      setExpanded(false);
      setNavigation(false);
      follow.current = true;
      return;
    }
    // 重新展开时历史消息可能已经就绪，但滚动容器要等初始化完成后才能定位。
    if (!viewport || !content.current) return;
    const scroll = () => {
      if (follow.current && (messageCount || guides.length || showReplyProgress))
        viewport.scrollTop = viewport.scrollHeight;
    };
    scroll();
    const observer = new ResizeObserver(scroll);
    observer.observe(content.current);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [
    open,
    viewport,
    messageCount,
    guides,
    mode,
    showReplyProgress,
    overdue,
    suggestions,
    chat.serviceHistory,
  ]);
  if (!open) return null;

  function ask(text?: string) {
    follow.current = true;
    send(text);
  }
  function hideNavigation() {
    setNavigation(false);
    nav.current?.focus({ preventScroll: true });
  }
  const blockContext: BlockContext = {
    access: chat.access,
    videoPosters: chat.videoPosters,
    ask: canAsk ? ask : undefined,
  };
  const currentContext: BlockContext = {
    ...blockContext,
    service: waiting
      ? {
          disabled: !idle,
          cancel: cancel ? () => handoff('cancel') : undefined,
          continueWaiting: () => handoff('continue'),
        }
      : undefined,
  };
  const topics = (
    <Topics
      categories={categories}
      disabled={!canAsk}
      onSelect={(category) => {
        if (navigation) hideNavigation();
        follow.current = true;
        setGuides((previous) => [...previous, { category, after: messageCount }]);
      }}
    />
  );
  const showGuides = (after: number) =>
    guides.map(
      (guide, i) =>
        guide.after === after && (
          <CategoryGuide key={i} category={guide.category} context={blockContext} />
        ),
    );
  const showServiceHistory = (seq: number) =>
    status.after
      .get(seq)
      ?.map((message, i) => <MessageBubble key={i} message={message} context={blockContext} />);
  const reauthenticate = chat.authIssue === 'login';
  const error =
    chat.authIssue === 'login'
      ? m.supportChatLoginRequired
      : chat.authIssue === 'unavailable'
        ? m.supportChatLoginUnavailable
        : failed
          ? m.supportChatFailed
          : chat.offline
            ? m.supportChatOffline
            : chat.error
              ? m[chat.error as keyof typeof m]
              : draft.pending && !busy
                ? m.supportChatUnconfirmed
                : '';
  const cancelButton = (
    <button
      className={styles.handoff}
      type="button"
      disabled={!idle}
      onClick={() => handoff('cancel')}
    >
      {m.supportChatCancel}
    </button>
  );
  return (
    <>
      <section
        id={panelId}
        role="dialog"
        aria-labelledby={titleId}
        className={styles.panel}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing || confirm) return;
          // 附件预览渲染到面板外，Esc 交给预览层处理。
          if (!event.currentTarget.contains(event.target as Node)) return;
          event.stopPropagation();
          if (navigation) hideNavigation();
          else close();
        }}
      >
        <header className={styles.header}>
          <h2 id={titleId}>{m.supportChatTitle}</h2>
          <QuestionNavigation
            triggerRef={nav}
            disabled={!categories.length || mode !== 'ai'}
            open={navigation}
            setOpen={setNavigation}
            onClose={hideNavigation}
            topics={topics}
          />
          <button
            type="button"
            className={styles.iconButton}
            aria-label={m.supportChatNew}
            disabled={!idle}
            onClick={() => setConfirm(true)}
          >
            <PlusOutlinedSVG width={16} height={16} aria-hidden />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            aria-label={m.supportChatClose}
            onClick={close}
            autoFocus={!focusInput}
          >
            <DialogCloseSVG width={16} height={16} aria-hidden />
          </button>
        </header>
        <OverlayScrollbarsComponent
          className={styles.scrollArea}
          options={{
            overflow: { x: 'hidden', y: 'scroll' },
            scrollbars: { autoHide: 'scroll', autoHideDelay: 800 },
          }}
          events={{
            initialized: (instance) => setViewport(instance.elements().viewport),
            destroyed: () => setViewport(null),
            scroll: (instance) => {
              const el = instance.elements().viewport;
              follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
            },
          }}
        >
          {!snapshot && !error ? (
            <div className={styles.connecting} role="status" aria-label={m.supportChatLoading}>
              <img
                src="/_assets/img/support-chat/loading.gif"
                alt=""
                width={77}
                height={77}
                draggable={false}
              />
            </div>
          ) : (
            <div className={styles.content} ref={content}>
              <Welcome suggestions={suggestions} ask={blockContext.ask} topics={topics} />
              {showGuides(0)}
              {showServiceHistory(0)}
              {messages.map((message, i) => (
                <Fragment key={message.id}>
                  <MessageBubble
                    message={message}
                    context={message.id === status?.currentId ? currentContext : blockContext}
                    feedback={{
                      id: message.id,
                      disabled: !idle,
                      rate: chat.rate,
                      selected: message.feedback ?? chat.votes[message.id],
                    }}
                  />
                  {showGuides(i + 1)}
                  {showServiceHistory(message.message_seq)}
                </Fragment>
              ))}
              {localMessages.map((message, i) => (
                <Fragment key={message.id}>
                  <UserBubble>
                    {message.content}
                    {message.uploads.map((item, index) => (
                      <UploadCard key={index} item={item} />
                    ))}
                  </UserBubble>
                  {showGuides(messages.length + i + 1)}
                </Fragment>
              ))}
              {showReplyProgress && <ReplyProgress generating={chat.generating} />}
              {status?.preset && <MessageBubble message={status.preset} context={currentContext} />}
            </div>
          )}
        </OverlayScrollbarsComponent>
        <footer className={styles.composer}>
          {error && (
            <div className={styles.error} role="alert">
              {error}
              {draft.pending && !busy && !failed && !chat.offline && !chat.authIssue && (
                <button type="button" className={styles.handoff} onClick={chat.discard}>
                  {m.supportChatDiscard}
                </button>
              )}
              {(!reauthenticate && (failed || chat.offline || chat.authIssue)) && (
                <button
                  type="button"
                  className={styles.handoff}
                  onClick={() => {
                    if (failed) return connect();
                    chat.retry();
                  }}
                >
                  {m.supportChatRetry}
                </button>
              )}
            </div>
          )}
          <div
            className={styles.field}
            onBlur={(e) => {
              // 系统文件选择器会让页面临时失焦，空输入区也要保持展开。
              if (!e.relatedTarget && pickingFile.current) return;
              if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false);
            }}
            onFocus={() => setExpanded(true)}
          >
            <div className={styles.inputRow}>
              <textarea
                rows={1}
                autoFocus={focusInput}
                readOnly={!canEditText}
                aria-label={m.supportChatPlaceholder}
                placeholder={m.supportChatPlaceholder}
                value={inputText}
                onChange={(e) =>
                  chat.save({
                    text: Array.from(e.target.value).slice(0, MAX_LENGTH).join(''),
                  })
                }
                onPaste={(e) => {
                  if (canEditAttachments && e.clipboardData.files.length) {
                    e.preventDefault();
                    chat.select(Array.from(e.clipboardData.files));
                  }
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    if (idle) ask();
                  }
                }}
              />
              <span>
                {Array.from(inputText).length}/{MAX_LENGTH}
              </span>
            </div>
            <input
              hidden
              ref={picker}
              type="file"
              multiple
              onChange={(event) => {
                chat.select(Array.from(event.target.files ?? []));
                event.target.value = '';
              }}
            />
            {(expanded || inputText || (!sending && uploads.length > 0)) && (
              <div className={styles.files}>
                {!sending &&
                  uploads.map((item, i) => (
                    <UploadCard
                      key={i}
                      item={item}
                      remove={canEditAttachments ? () => chat.remove(i) : undefined}
                    />
                  ))}

                <button
                  type="button"
                  className={styles.attach}
                  aria-label={m.supportChatAttach}
                  title={m.supportChatFileLimit}
                  disabled={!canEditAttachments}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (!picker.current) return;
                    pickingFile.current = true;
                    picker.current.click();
                  }}
                >
                  <PlusOutlinedSVG width={16} height={16} aria-hidden />
                </button>
              </div>
            )}
          </div>
          <div className={styles.actions}>
            {reauthenticate || mode === 'ai' || !mode ? (
              <Tooltip
                title={needsFirstMessage ? m.supportChatAfterFirst : undefined}
                placement="topLeft"
                trigger={['hover', 'focus']}
              >
                <span
                  className={needsFirstMessage ? styles.handoffHint : undefined}
                  tabIndex={needsFirstMessage ? 0 : undefined}
                >
                  <button
                    type="button"
                    className={styles.handoff}
                    disabled={!reauthenticate && (!idle || needsFirstMessage)}
                    onClick={requestHuman}
                  >
                    {m.supportChatHandoff}
                  </button>
                </span>
              </Tooltip>
            ) : cancel ? (
              cancelButton
            ) : (
              <span />
            )}
            <Button
              variant="brand"
              height={32}
              loading={busy}
              disabled={!ready || (!draft.pending && !draft.text.trim() && !uploads.length)}
              onClick={() => ask()}
            >
              {draft.pending && !busy ? m.supportChatRetry : m.supportChatSend}
            </Button>
          </div>
        </footer>
      </section>
      <NewChatModal
        open={confirm}
        busy={connection.busy}
        disabled={!idle}
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          await connect('switch', session);
          setConfirm(false);
        }}
      />
    </>
  );
}
