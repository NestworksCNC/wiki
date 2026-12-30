/**
 * Cloudflare Turnstile 人机验证组件
 */
import React, { useEffect, useRef, useState } from 'react';
import { loadTurnstileScript } from '@/utils/turnstile';
import { TURNSTILE_SITE_KEY } from '@/constants';

function normalizeSiteKey(key: string): string {
  return (key || '').replace(/^["']+|["']+$/g, '').trim();
}

const siteKey = normalizeSiteKey(TURNSTILE_SITE_KEY);

export interface TurnstileWidgetProps {
  onSuccess?: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  theme?: 'light' | 'dark' | 'auto';
  size?: 'normal' | 'compact' | 'flexible';
  disabled?: boolean;
  className?: string;
  /** 验证框在容器内的水平对齐，默认居中 */
  align?: 'start' | 'center';
  /** 界面语言，默认英文；auto 则跟随浏览器语言 */
  language?: 'auto' | string;
}

export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  onSuccess,
  onExpire,
  onError,
  theme = 'light',
  size = 'normal',
  disabled = false,
  className,
  align = 'center',
  language = 'en-US',
}) => {
  const isFullWidth = size === 'flexible';
  const containerRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const onSuccessRef = useRef(onSuccess);
  const onExpireRef = useRef(onExpire);
  const onErrorRef = useRef(onError);
  onSuccessRef.current = onSuccess;
  onExpireRef.current = onExpire;
  onErrorRef.current = onError;

  useEffect(() => {
    if (disabled || !siteKey || verified) return;
    let id: string | null = null;
    loadTurnstileScript()
      .then(() => {
        if (!window.turnstile) return;
        const el = containerRef.current;
        if (!el) return;
        id = window.turnstile.render(el, {
          sitekey: siteKey,
          theme,
          size,
          language,
          callback: (token) => {
            setVerified(true);
            onSuccessRef.current?.(token);
          },
          'expired-callback': () => onExpireRef.current?.(),
          'error-callback': () => onErrorRef.current?.(),
        });
      })
      .catch((e) => {
        setLoadError(e?.message || 'Turnstile load failed');
        onErrorRef.current?.();
      });
    return () => {
      if (id && window.turnstile) {
        window.turnstile.remove(id);
      }
    };
  }, [disabled, siteKey, theme, size, language, verified]);

  if (disabled || !siteKey) return null;
  if (verified) {
    return <div className={className} aria-hidden style={{ minHeight: 0, height: 0, overflow: 'hidden' }} />;
  }
  if (loadError) {
    return <div className={className} style={{ fontSize: 12, color: '#ff4d4f' }}>{loadError}</div>;
  }
  return (
    <div
      className={className}
      style={{
        display: 'flex',
        justifyContent: isFullWidth || align === 'start' ? 'flex-start' : 'center',
        width: '100%',
      }}
    >
      <div ref={containerRef} style={isFullWidth ? { width: '100%' } : undefined} />
    </div>
  );
};
