import { useEffect, useRef } from 'react';
import { App } from 'antd';
import { DEVICE_KEY } from '@/constants';
import { useIntl } from '@/hooks/useIntlMessages';
import { getAuthorizeUrl, type AuthResult } from '@/services/auth';
import { createRandomId } from '@/utils/createRandomId';
import { POPUP_SIZE } from '../constants';
import type { SocialType } from '../types';

export function useOAuth(onSuccess: (session: AuthResult) => void) {
  const { formatMessage } = useIntl();
  const { message } = App.useApp();
  const cancel = useRef<() => void>();
  useEffect(() => () => cancel.current?.(), []);

  return async (provider: SocialType) => {
    cancel.current?.();
    const { width, height } = POPUP_SIZE;
    const popup = window.open('about:blank', '_blank',
      'popup,width=' + width + ',height=' + height + ',left=' + (screen.width - width) / 2 +
      ',top=' + (screen.height - height) / 2);
    if (!popup) {
      message.error(formatMessage({ id: 'loginPopupBlocked' }));
      return;
    }
    let state: string | undefined;
    const cleanup = () => {
      clearInterval(timer);
      window.removeEventListener('message', receive);
      cancel.current = undefined;
      popup.close();
    };
    const receive = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== popup || e.data?.type !== 'wiki.support.oauth') return;
      cleanup();
      // 部分社区回调已由认证服务校验并消费 state，返回时仅含会话字段。
      if (e.data.error || !e.data.access_token || !e.data.user_id || (e.data.state && e.data.state !== state)) {
        message.error(formatMessage({ id: 'loginAuthFailed' }));
        return;
      }
      onSuccess(e.data);
    };
    const timer = setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      message.info(formatMessage({ id: 'loginAuthCancelled' }));
    }, 500);
    cancel.current = cleanup;
    try {
      const id = localStorage.getItem(DEVICE_KEY) || createRandomId();
      localStorage.setItem(DEVICE_KEY, id);
      const auth = await getAuthorizeUrl(provider, id);
      if (cancel.current !== cleanup) return;
      const target = new URL(auth.authorization_url || auth.url || '');
      if (target.protocol !== 'https:') throw new Error('Invalid authorization URL');
      state = auth.state || target.searchParams.get('state') || undefined;
      window.addEventListener('message', receive);
      popup.location.replace(target.href);
    } catch {
      if (cancel.current !== cleanup) return;
      cleanup();
      message.error(formatMessage({ id: 'loginAuthUrlFailed' }));
    }
  };
}
