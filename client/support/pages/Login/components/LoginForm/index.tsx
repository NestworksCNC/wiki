import React, { useState } from 'react';
import { App } from 'antd';
import { useIntl } from '@/hooks/useIntlMessages';
import { AuthError, login, type AuthResult } from '@/services/auth';
import { openInNewWindow } from '@/utils/navigation';
import { EmailInput } from '../EmailInput';
import { PasswordInput } from '../PasswordInput';
import { AgreementCheckbox } from '../AgreementCheckbox';
import { SocialButtons } from '../SocialButtons';
import common from '../common.module.less';
import styles from './index.module.less';
import type { FormErrors } from '../../types';
import type { SocialType } from '../../types';
import LoginFailedModal from '../../modals/LoginFailedModal';

interface LoginFormProps {
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  agreed: boolean;
  setAgreed: (v: boolean) => void;
  errors: FormErrors;
  setErrors: React.Dispatch<React.SetStateAction<FormErrors>>;
  loading: boolean;
  setLoading: (v: boolean) => void;
  showPassword: boolean;
  setShowPassword: (v: boolean) => void;
  onSocialClick: (type: SocialType) => void;
  onAuthSuccess: (session: AuthResult) => void;
}

export const LoginForm: React.FC<LoginFormProps> = ({
  email,
  setEmail,
  password,
  setPassword,
  agreed,
  setAgreed,
  errors,
  setErrors,
  loading,
  setLoading,
  showPassword,
  setShowPassword,
  onSocialClick,
  onAuthSuccess,
}) => {
  const { formatMessage } = useIntl();
  const { message } = App.useApp();
  const [loginFailedModalOpen, setLoginFailedModalOpen] = useState(false);
  const isSubmitDisabled = loading || !agreed;
  const handleSubmit = async () => {
    const newErrors: FormErrors = {};
    if (!email.trim()) newErrors.email = formatMessage({ id: 'loginEmailRequired' });
    if (!password.trim()) newErrors.password = formatMessage({ id: 'loginPasswordRequired' });
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      message.warning(formatMessage({ id: 'loginRequiredFields' }));
      return;
    }
    if (!agreed) {
      setErrors((prev) => ({
        ...prev,
        agreed: formatMessage({ id: 'loginAgreeRequired' }),
      }));
      message.warning(formatMessage({ id: 'loginAgreeRequired' }));
      return;
    }
    setErrors((prev) => ({ ...prev, agreed: undefined }));
    setLoading(true);
    try {
      const result = await login({ email: email.trim(), password });
      onAuthSuccess(result);
    } catch (error) {
      if (error instanceof AuthError && error.code === '01005') {
        setLoginFailedModalOpen(true);
        return;
      }
      message.error((error as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <EmailInput
        value={email}
        onChange={setEmail}
        error={errors.email}
        onErrorClear={() => setErrors((p) => ({ ...p, email: undefined }))}
      />
      <PasswordInput
        value={password}
        autoComplete="current-password"
        onChange={setPassword}
        showPassword={showPassword}
        onToggleShow={() => setShowPassword(!showPassword)}
        error={errors.password}
        onErrorClear={() => setErrors((p) => ({ ...p, password: undefined }))}
        label={formatMessage({ id: 'loginPasswordLabel' })}
        placeholder={formatMessage({ id: 'loginPasswordPlaceholder' })}
      />
      <button
        type="button"
        className={styles.forgotPasswordBtn}
        onClick={() => {
          const trimmedEmail = email.trim();
          const target = trimmedEmail
            ? `/reset-password?email=${encodeURIComponent(trimmedEmail)}`
            : '/reset-password';
          openInNewWindow(target);
        }}
      >
        {formatMessage({ id: 'loginForgotPassword' })}
      </button>
      <div className={styles.loginAgreementWrap}>
        <AgreementCheckbox
          agreed={agreed}
          onChange={setAgreed}
          error={errors.agreed}
          onErrorClear={() => setErrors((p) => ({ ...p, agreed: undefined }))}
        />
      </div>
      <button
        type="button"
        className={common.submitBtn}
        onClick={handleSubmit}
        disabled={isSubmitDisabled}
      >
        {loading ? formatMessage({ id: 'loginLoading' }) : formatMessage({ id: 'loginJoinUs' })}
      </button>
      <div className={styles.loginSocialWrap}>
        <SocialButtons
          onSocialClick={onSocialClick}
          dividerText={formatMessage({ id: 'loginDivider' })}
          flushDivider
        />
      </div>
      <LoginFailedModal
        open={loginFailedModalOpen}
        onClose={() => setLoginFailedModalOpen(false)}
      />
    </>
  );
};
