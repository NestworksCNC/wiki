import React, { useMemo, useState } from 'react';
import { App } from 'antd';
import { useIntl } from '@/hooks/useIntlMessages';
import { register, type AuthResult } from '@/services/auth';
import { TURNSTILE_SITE_KEY } from '@/constants';
import { TurnstileWidget } from '@/components/Turnstile';
import { PasswordRuleHint } from '../PasswordRuleHint';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  evaluatePasswordRules,
  resolvePasswordRuleStatuses,
  shouldShowPasswordRuleHint,
  stripUnsupportedPasswordChars,
} from '@/utils/passwordRules';
import { EmailInput } from '../EmailInput';
import { VerificationCodeInput } from '../VerificationCodeInput';
import { PasswordInput } from '../PasswordInput';
import { AgreementCheckbox } from '../AgreementCheckbox';
import { SocialButtons } from '../SocialButtons';
import common from '../common.module.less';
import styles from './index.module.less';
import type { FormErrors } from '../../types';
import type { SocialType } from '../../types';

interface SignupFormProps {
  email: string;
  setEmail: (v: string) => void;
  verificationCode: string;
  setVerificationCode: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  confirmPassword: string;
  setConfirmPassword: (v: string) => void;
  agreed: boolean;
  setAgreed: (v: boolean) => void;
  errors: FormErrors;
  setErrors: React.Dispatch<React.SetStateAction<FormErrors>>;
  loading: boolean;
  setLoading: (v: boolean) => void;
  showPassword: boolean;
  setShowPassword: (v: boolean) => void;
  showConfirmPassword: boolean;
  setShowConfirmPassword: (v: boolean) => void;
  codeSending: boolean;
  codeCountdown: number;
  onGetCode: () => void;
  verificationCodeSent: boolean;
  onSocialClick: (type: SocialType) => void;
  turnstileToken: string | null;
  setTurnstileToken: (v: string | null) => void;
  onAfterSignup: (session: AuthResult) => void;
}

export const SignupForm: React.FC<SignupFormProps> = ({
  email,
  setEmail,
  verificationCode,
  setVerificationCode,
  password,
  setPassword,
  confirmPassword,
  setConfirmPassword,
  agreed,
  setAgreed,
  errors,
  setErrors,
  loading,
  setLoading,
  showPassword,
  setShowPassword,
  showConfirmPassword,
  setShowConfirmPassword,
  codeSending,
  codeCountdown,
  onGetCode,
  verificationCodeSent,
  onSocialClick,
  turnstileToken,
  setTurnstileToken,
  onAfterSignup,
}) => {
  const { formatMessage, locale } = useIntl();
  const { message } = App.useApp();
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [passwordSubmittedEmpty, setPasswordSubmittedEmpty] = useState(false);
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const isEmailFormatValid = emailPattern.test(email.trim());
  const passwordRules = useMemo(() => evaluatePasswordRules(password), [password]);
  const passwordStatuses = resolvePasswordRuleStatuses(passwordRules, passwordSubmittedEmpty);
  const showPasswordHint = shouldShowPasswordRuleHint({
    password,
    focused: passwordFocused,
    submittedEmpty: passwordSubmittedEmpty,
    allOk: passwordRules.allOk,
  });
  const unsupportedMsg = formatMessage({ id: 'loginPasswordUnsupportedSpecial' });
  const getCodeFirstMsg = () => formatMessage({ id: 'loginSignupGetCodeFirst' });

  const canJoin = useMemo(() => {
    if (!email.trim() || !isEmailFormatValid) return false;
    if (!verificationCode.trim()) return false;
    if (!verificationCodeSent) return false;
    if (!password || !passwordRules.allOk) return false;
    if (!confirmPassword || password !== confirmPassword) return false;
    if (TURNSTILE_SITE_KEY && !turnstileToken) return false;
    if (!agreed) return false;
    return true;
  }, [
    email,
    isEmailFormatValid,
    verificationCode,
    verificationCodeSent,
    password,
    passwordRules.allOk,
    confirmPassword,
    agreed,
    turnstileToken,
  ]);

  const handleSubmit = async () => {
    const newErrors: FormErrors = {};
    if (!email.trim()) newErrors.email = formatMessage({ id: 'loginEmailRequired' });
    if (!verificationCode.trim()) {
      newErrors.verificationCode = formatMessage({ id: 'loginVerificationRequired' });
    }
    else if (!verificationCodeSent) {
      newErrors.verificationCode = getCodeFirstMsg();
      message.warning(getCodeFirstMsg());
      setErrors(newErrors);
      return;
    }
    if (!password) {
      newErrors.password = formatMessage({ id: 'loginPasswordRequired' });
      setPasswordSubmittedEmpty(true);
    } else {
      setPasswordSubmittedEmpty(false);
    }
    if (password !== confirmPassword) {
      newErrors.confirmPassword = formatMessage({ id: 'loginPasswordMismatch' });
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      newErrors.turnstile = formatMessage({ id: 'loginTurnstileRequired' });
    }
    if (Object.keys(newErrors).length > 0 || (password && !passwordRules.allOk)) {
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
      const result = await register({
        email: email.trim(),
        verification_code: verificationCode.trim(),
        password,
      });
      onAfterSignup(result);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.fields}>
      <EmailInput
        value={email}
        onChange={setEmail}
        error={errors.email}
        isSignup={true}
        onErrorClear={() => setErrors((p) => ({ ...p, email: undefined }))}
      />
      <VerificationCodeInput
        value={verificationCode}
        onChange={setVerificationCode}
        error={errors.verificationCode}
        onErrorClear={() => setErrors((p) => ({ ...p, verificationCode: undefined }))}
        codeSending={codeSending}
        codeCountdown={codeCountdown}
        onGetCode={onGetCode}
        getCodeDisabled={!isEmailFormatValid}
        hasSent={verificationCodeSent}
      />
      <PasswordInput
        value={password}
        autoComplete="new-password"
        onChange={(v) => {
          const { next, hadUnsupported } = stripUnsupportedPasswordChars(v);
          setPassword(next);
          if (next) setPasswordSubmittedEmpty(false);
          setErrors((p) => ({
            ...p,
            password: hadUnsupported ? unsupportedMsg : undefined,
            ...(next === confirmPassword && errors.confirmPassword
              ? { confirmPassword: undefined }
              : {}),
          }));
        }}
        showPassword={showPassword}
        onToggleShow={() => setShowPassword(!showPassword)}
        error={errors.password}
        errorFill={Boolean(errors.password)}
        maxLength={PASSWORD_MAX_LENGTH}
        onErrorClear={() => {}}
        onFocus={() => setPasswordFocused(true)}
        onBlur={() => setPasswordFocused(false)}
        label={formatMessage({ id: 'loginPasswordsLabel' })}
        placeholder={formatMessage({ id: 'loginPasswordPlaceholder' })}
        ruleHint={
          <PasswordRuleHint
            visible={showPasswordHint}
            lengthStatus={passwordStatuses.lengthStatus}
            charsetStatus={passwordStatuses.charsetStatus}
            compositionStatus={passwordStatuses.compositionStatus}
            lengthText={formatMessage(
              { id: 'loginPasswordRuleLength' },
              { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH },
            )}
            charsetText={formatMessage({ id: 'loginPasswordRuleCharset' })}
            compositionText={formatMessage({ id: 'loginPasswordRuleComposition' })}
          />
        }
      />
      <PasswordInput
        value={confirmPassword}
        autoComplete="new-password"
        onChange={setConfirmPassword}
        showPassword={showConfirmPassword}
        onToggleShow={() => setShowConfirmPassword(!showConfirmPassword)}
        error={errors.confirmPassword}
        onErrorClear={() => setErrors((p) => ({ ...p, confirmPassword: undefined }))}
        label={formatMessage({ id: 'loginConfirmPasswordLabel' })}
        placeholder={formatMessage({ id: 'loginPasswordPlaceholder' })}
        onBlur={() => {
          if (confirmPassword.trim() && password !== confirmPassword) {
            setErrors((p) => ({ ...p, confirmPassword: formatMessage({ id: 'loginPasswordMismatch' }) }));
          }
        }}
      />
      {TURNSTILE_SITE_KEY && !turnstileToken ? (
        <TurnstileWidget
          language={locale}
          onSuccess={(token) => {
            setTurnstileToken(token);
            setErrors((p) => ({ ...p, turnstile: undefined }));
          }}
          onExpire={() => setTurnstileToken(null)}
          onError={() => setTurnstileToken(null)}
          theme="light"
          size="flexible"
          disabled={false}
          className={styles.turnstileWrap}
        />
      ) : null}
      {errors.turnstile && <div className={styles.errorMsgLeft}>{errors.turnstile}</div>}
      <AgreementCheckbox
        agreed={agreed}
        onChange={setAgreed}
        error={errors.agreed}
        onErrorClear={() => setErrors((p) => ({ ...p, agreed: undefined }))}
      />
      <button
        type="button"
        className={common.submitBtn}
        onClick={handleSubmit}
        disabled={loading || !canJoin}
      >
        {loading ? formatMessage({ id: 'loginLoading' }) : formatMessage({ id: 'loginJoinUs' })}
      </button>
      <SocialButtons onSocialClick={onSocialClick} dividerText={formatMessage({ id: 'loginSignupDivider' })} />
    </div>
  );
};
