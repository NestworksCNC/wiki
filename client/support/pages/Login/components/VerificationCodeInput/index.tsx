import React from 'react';
import { useIntl } from '@/hooks/useIntlMessages';
import common from '../common.module.less';
import styles from './index.module.less';

interface VerificationCodeInputProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  onErrorClear: () => void;
  codeSending: boolean;
  codeCountdown: number;
  onGetCode: () => void;
  getCodeDisabled?: boolean;
  hasSent?: boolean;
}

export const VerificationCodeInput: React.FC<VerificationCodeInputProps> = ({
  value,
  onChange,
  error,
  onErrorClear,
  codeSending,
  codeCountdown,
  onGetCode,
  getCodeDisabled = false,
  hasSent = false,
}) => {
  const { formatMessage } = useIntl();
  const disabled = getCodeDisabled || codeSending || codeCountdown > 0;
  const buttonLabel =
    codeCountdown > 0
      ? `${codeCountdown}s`
      : codeSending
        ? formatMessage({ id: 'loginVerificationSending' })
        : hasSent
          ? formatMessage({ id: 'loginGetCodeResend' })
          : formatMessage({ id: 'loginGetCode' });

  return (
    <div className={common.inputGroup}>
      <label className={common.inputLabel}>{formatMessage({ id: 'loginVerificationLabel' })}</label>
      <div className={styles.codeInputWrapper}>
        <input
          type="text"
          name="verification-code"
          autoComplete="one-time-code"
          className={`${common.input} ${styles.codeInput} ${error ? common.inputError : ''}`}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            if (error) onErrorClear();
          }}
        />
        <button
          type="button"
          className={styles.getCodeBtn}
          onClick={onGetCode}
          disabled={disabled}
        >
          {buttonLabel}
        </button>
      </div>
      {error && <div className={common.errorMsg}>{error}</div>}
    </div>
  );
};
