/**
 * 验证码发送与倒计时
 * 若启用了 Turnstile，发送前会校验人机验证通过并将 token 作为 turnstile_token 传给后端
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { App } from 'antd';
import { useIntl } from '@/hooks/useIntlMessages';
import { checkEmail, sendVerificationCode } from '@/services/auth';
import { TURNSTILE_SITE_KEY } from '@/constants';
import { CODE_COUNTDOWN_SECONDS } from '../constants';
import type { FormErrors } from '../types';

export function useVerificationCode(
  email: string,
  setErrors: React.Dispatch<React.SetStateAction<FormErrors>>,
  turnstileToken?: string | null,
) {
  const { formatMessage } = useIntl();
  const { message } = App.useApp();
  const [codeSending, setCodeSending] = useState(false);
  const [codeCountdown, setCodeCountdown] = useState(0);
  /** 当前邮箱是否已成功请求过一次验证码（发送成功后才为 true；换邮箱会重置） */
  const [verificationCodeSent, setVerificationCodeSent] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setVerificationCodeSent(false);
  }, [email]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const handleGetCode = useCallback(async () => {
    const trimmedEmail = email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmedEmail) {
      setErrors((prev) => ({ ...prev, email: formatMessage({ id: 'loginEmailRequired' }) }));
      return;
    }
    if (!emailPattern.test(trimmedEmail)) {
      setErrors((prev) => ({ ...prev, email: formatMessage({ id: 'loginEmailInvalid' }) }));
      return;
    }

    // 注册场景：邮箱已存在时不允许发送验证码
    try {
      const result = await checkEmail(trimmedEmail);
      if (result.exists) {
        setErrors((prev) => ({ ...prev, email: formatMessage({ id: 'loginEmailExists' }) }));
        message.error(formatMessage({ id: 'loginEmailExists' }));
        return;
      }
    } catch {
      // 与社区一致，预检查失败时仍可由发送验证码的接口校验邮箱。
    }

    // 启用 Turnstile 时：必须先通过人机验证，拿到的 token 作为 turnstile_token 传给后端
    if (TURNSTILE_SITE_KEY && !turnstileToken?.trim()) {
      setErrors((prev) => ({ ...prev, turnstile: formatMessage({ id: 'loginTurnstileFirst' }) }));
      return;
    }
    if (codeSending || codeCountdown > 0) return;
    setCodeSending(true);
    setErrors((prev) => ({ ...prev, email: undefined, turnstile: undefined }));
    try {
      await sendVerificationCode({
        email: trimmedEmail,
        turnstile_token: (turnstileToken?.trim() || '') as string,
        email_type: 'verification',
      });
      setVerificationCodeSent(true);
      message.success(formatMessage({ id: 'loginVerificationSent' }));
      setCodeCountdown(CODE_COUNTDOWN_SECONDS);
      timerRef.current = setInterval(() => {
        setCodeCountdown((c) => {
          if (c <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            timerRef.current = null;
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setCodeSending(false);
    }
  }, [codeCountdown, codeSending, email, formatMessage, message, setErrors, turnstileToken]);

  return { codeSending, codeCountdown, handleGetCode, verificationCodeSent };
}
