import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SupportChatSVG } from '@/icons/generated';
import { chatLanguage, getAppLocale } from '@/locales/appLocale';
import {
  getLanguageSwitch,
  switchChatLanguage,
  syncPageLanguage,
} from '@/components/SupportChat/session/useSession';
import en from '@/locales/SupportChat/en-US';
import zh from '@/locales/SupportChat/zh-CN';
import styles from '@/components/SupportChat/index.less';

const Chat = lazy(() => import('./Chat'));
const Confirmation = lazy(() => import('@/components/SupportChat/NewChatModal'));
const locale = getAppLocale();
const m = locale === 'zh-CN' ? zh : en;

function Entry() {
  const [started, setStarted] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const reply = useRef<(ok: boolean) => void>();
  const checking = useRef(false);

  // 只有用户从顶部菜单跨客服语种切换时才需要确认。
  async function confirmLanguageChange(to: string) {
    if (chatLanguage(to) === locale) return true;
    if (checking.current) return false;
    checking.current = true;
    setFailed(false);
    try {
      const change = getLanguageSwitch(to);
      if (!change) return true;
      const accepted = await new Promise<boolean>(resolve => {
        reply.current = resolve;
        setConfirm(true);
      });
      if (!accepted) return false;
      const latest = getLanguageSwitch(to);
      if (!latest) return true;
      if (latest.scope !== change.scope || latest.id !== change.id) return false;
      setBusy(true);
      await switchChatLanguage(change);
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      reply.current = undefined;
      checking.current = false;
      setConfirm(false);
      setBusy(false);
    }
  }

  useEffect(() => {
    const sync = () => syncPageLanguage().catch(() => setFailed(true));
    let ready = sync();
    const onPageShow = (event: PageTransitionEvent) => {
      // 浏览器前进、后退命中页面缓存时，客服入口不会重新挂载。
      if (event.persisted) ready = sync();
    };
    window.addEventListener('pageshow', onPageShow);
    window.wikiSupport = {
      async beforeLanguageChange(to) {
        await ready;
        return confirmLanguageChange(to);
      },
    };
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      delete window.wikiSupport;
    };
  }, []);

  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setFailed(false), 4000);
    return () => clearTimeout(timer);
  }, [failed]);

  const launcher = (
    <div className={styles.widget}>
      <button type="button" className={styles.launcher} aria-label={m.supportChatOpen}
        aria-expanded={false} onClick={() => setStarted(true)} disabled={started}>
        <SupportChatSVG width={48} height={48} aria-hidden />
      </button>
    </div>
  );
  return (
    <>
      {started ? <Suspense fallback={launcher}><Chat /></Suspense> : launcher}
      {confirm && (
        <Suspense fallback={null}>
          <Confirmation open languageChange busy={busy} onClose={() => reply.current?.(false)}
            onConfirm={() => reply.current?.(true)} />
        </Suspense>
      )}
      {failed && <div role="alert" className={styles.languageError}>{m.supportChatLanguageFailed}</div>}
    </>
  );
}

createRoot(document.getElementById('wiki-support')!).render(<Entry />);
