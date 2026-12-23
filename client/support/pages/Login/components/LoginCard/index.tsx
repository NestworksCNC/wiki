import React, { useState, useCallback } from 'react';
import { useIntl } from '@/hooks/useIntlMessages';
import classNames from 'classnames';
import styles from './index.module.less';
import { WORKSBASE_LOGO_LIGHT } from '@/constants/onlineUrls';
import { useVerificationCode } from '../../hooks/useVerificationCode';
import { useOAuth } from '../../hooks/useOAuth';
import { NoticeModal } from '../NoticeModal';
import { LoginForm } from '../LoginForm';
import { SignupForm } from '../SignupForm';
import type { TabType, SocialType, FormErrors } from '../../types';
import type { AuthResult } from '@/services/auth';

interface LoginCardProps {
  onAuthSuccess: (session: AuthResult) => void;
  onLogoClick?: () => void;
  layout: 'modal';
}

export const LoginCard: React.FC<LoginCardProps> = ({ onAuthSuccess, onLogoClick, layout }) => {
  const { formatMessage } = useIntl();
  const triggerSocialLogin = useOAuth(onAuthSuccess);
  const [activeTab, setActiveTab] = useState<TabType>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);
  const [noticeVisible, setNoticeVisible] = useState(false);
  const [pendingSocialLogin, setPendingSocialLogin] = useState<SocialType | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const { codeSending, codeCountdown, handleGetCode, verificationCodeSent } = useVerificationCode(
    email,
    setErrors,
    turnstileToken,
  );

  const handleSocialClick = useCallback(
    (provider: SocialType) => {
      if (!agreed) {
        setNoticeVisible(true);
        setPendingSocialLogin(provider);
        return;
      }
      triggerSocialLogin(provider);
    },
    [agreed, triggerSocialLogin],
  );

  const handleAgree = useCallback(() => {
    const provider = pendingSocialLogin;
    setAgreed(true);
    setNoticeVisible(false);
    setPendingSocialLogin(null);
    if (provider) {
      triggerSocialLogin(provider);
    }
  }, [pendingSocialLogin, triggerSocialLogin]);

  return (
    <div className={classNames(styles.loginCard, layout === 'modal' && styles.loginCardModal)}>
      <img
        src={WORKSBASE_LOGO_LIGHT}
        alt="WORKSBASE"
        className={classNames(styles.loginIcon, !onLogoClick && styles.loginIconStatic)}
        onClick={onLogoClick}
      />

      <div className={styles.tabs} role="tablist">
        <div
          className={`${styles.tab} ${activeTab === 'login' ? styles.tabActive : ''}`}
          onClick={() => {
            setErrors({});
            setActiveTab('login');
          }}
          role="tab"
          aria-selected={activeTab === 'login'}
        >
          {formatMessage({ id: 'loginTabLogin' })}
        </div>
        <div
          className={`${styles.tab} ${activeTab === 'signup' ? styles.tabActive : ''}`}
          onClick={() => {
            setErrors({});
            setActiveTab('signup');
          }}
          role="tab"
          aria-selected={activeTab === 'signup'}
        >
          {formatMessage({ id: 'loginTabSignup' })}
        </div>
      </div>
      <div
        className={`${styles.formContent} ${activeTab === 'signup' ? styles.formContentSignup : ''}`}
      >
        {activeTab === 'login' ? (
          <LoginForm
            email={email}
            setEmail={setEmail}
            password={password}
            setPassword={setPassword}
            agreed={agreed}
            setAgreed={setAgreed}
            errors={errors}
            setErrors={setErrors}
            loading={loading}
            setLoading={setLoading}
            showPassword={showPassword}
            setShowPassword={setShowPassword}
            onSocialClick={handleSocialClick}
            onAuthSuccess={onAuthSuccess}
          />
        ) : (
          <SignupForm
            email={email}
            setEmail={setEmail}
            verificationCode={verificationCode}
            setVerificationCode={setVerificationCode}
            password={password}
            setPassword={setPassword}
            confirmPassword={confirmPassword}
            setConfirmPassword={setConfirmPassword}
            agreed={agreed}
            setAgreed={setAgreed}
            errors={errors}
            setErrors={setErrors}
            loading={loading}
            setLoading={setLoading}
            showPassword={showPassword}
            setShowPassword={setShowPassword}
            showConfirmPassword={showConfirmPassword}
            setShowConfirmPassword={setShowConfirmPassword}
            codeSending={codeSending}
            codeCountdown={codeCountdown}
            onGetCode={handleGetCode}
            verificationCodeSent={verificationCodeSent}
            onSocialClick={handleSocialClick}
            turnstileToken={turnstileToken}
            setTurnstileToken={setTurnstileToken}
            onAfterSignup={onAuthSuccess}
          />
        )}
      </div>
      <NoticeModal
        open={noticeVisible}
        onClose={() => {
          setNoticeVisible(false);
          setPendingSocialLogin(null);
        }}
        onAgree={handleAgree}
      />
    </div>
  );
};

export default LoginCard;
