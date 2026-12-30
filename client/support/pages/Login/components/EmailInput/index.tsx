import React, { useRef, useState } from 'react';
import { App } from 'antd';
import { useIntl } from '@/hooks/useIntlMessages';
import common from '../common.module.less';
import styles from './index.module.less';
import { checkEmail } from '@/services/auth';
import type { FormErrors } from '../../types';

interface EmailInputProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  onErrorClear: () => void;
  isSignup?: boolean;
  onCheckEmail?: (exists: boolean) => void;
}

export const EmailInput: React.FC<EmailInputProps> = ({
  value,
  onChange,
  error,
  onErrorClear,
  isSignup = false,
}) => {
  const { formatMessage } = useIntl();
  const { message } = App.useApp();
  const [errors, setErrors] = useState<FormErrors>({});
  const lastCheckEmailRef = useRef('');

  const displayError = error || errors.email;
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const handleCheckEmail = async (emailVal?: string) => {
    const checkedEmail = (emailVal ?? value).trim();
    if (!checkedEmail) return;

    setErrors((p) => ({ ...p, email: undefined }));
    onErrorClear();
    lastCheckEmailRef.current = checkedEmail;

    try {
      const result = await checkEmail(checkedEmail);
      if (lastCheckEmailRef.current !== checkedEmail) return;

      if (result.exists) {
        setErrors((p) => ({ ...p, email: formatMessage({ id: 'loginEmailExists' }) }));
        message.error(formatMessage({ id: 'loginEmailExists' }));
      } else {
        message.success(formatMessage({ id: 'loginEmailAvailable' }));
      }
    } catch {
      // 错误由 request 拦截器统一处理
    }
  };

  const handleEmailBlur = async () => {
    const emailVal = value.trim();
    if (!emailVal) {
      setErrors((p) => ({ ...p, email: undefined }));
      return;
    }

    if (!emailPattern.test(emailVal)) {
      setErrors((p) => ({ ...p, email: formatMessage({ id: 'loginEmailInvalid' }) }));
      return;
    }

    setErrors((p) => ({ ...p, email: undefined }));
    if (error) onErrorClear();

    if (isSignup) {
      await handleCheckEmail(emailVal);
    }
  };

  const inputClass = `${common.input} ${displayError ? common.inputError : ''}`;

  return (
    <div className={common.inputGroup}>
      <label className={common.inputLabel}>{formatMessage({ id: 'loginEmailLabel' })}</label>
      {isSignup ? (
        <div className={styles.emailInputWrapper}>
          <input
            type="email"
            name="email"
            autoComplete="email"
            className={inputClass}
            placeholder={formatMessage({ id: 'loginEmailPlaceholder' })}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              if (displayError) {
                setErrors((p) => ({ ...p, email: undefined }));
                onErrorClear();
              }
            }}
            onBlur={handleEmailBlur}
          />
        </div>
      ) : (
        <input
          type="email"
          name="email"
          autoComplete="email"
          className={inputClass}
          placeholder={formatMessage({ id: 'loginEmailPlaceholder' })}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            if (displayError) {
              setErrors((p) => ({ ...p, email: undefined }));
              onErrorClear();
            }
          }}
          onBlur={handleEmailBlur}
        />
      )}
      {displayError && <div className={common.errorMsg}>{displayError}</div>}
    </div>
  );
};
