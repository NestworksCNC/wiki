import React from 'react';
import { Input } from 'antd';
import { useIntl } from '@/hooks/useIntlMessages';
import classNames from 'classnames';
import common from '../common.module.less';
import styles from './index.module.less';

interface PasswordInputProps {
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  showPassword?: boolean;
  onToggleShow?: () => void;
  error?: string;
  onErrorClear: () => void;
  label?: string;
  placeholder?: string;
  onBlur?: () => void;
  onFocus?: () => void;
  errorFill?: boolean;
  ruleHint?: React.ReactElement;
  maxLength?: number;
}

export const PasswordInput: React.FC<PasswordInputProps> = ({
  value,
  onChange,
  autoComplete,
  error,
  onErrorClear,
  label,
  placeholder,
  onBlur,
  onFocus,
  errorFill,
  ruleHint,
  maxLength = 20,
}) => {
  const { formatMessage } = useIntl();
  const labelText = label ?? formatMessage({ id: 'loginPasswordLabel' });
  const placeholderText = placeholder ?? formatMessage({ id: 'loginPasswordPlaceholder' });
  const input = (
    <Input.Password
      value={value}
      autoComplete={autoComplete}
      onChange={(e) => {
        onChange(e.target.value);
        if (error) onErrorClear();
      }}
      maxLength={maxLength}
      onBlur={onBlur}
      onFocus={onFocus}
      placeholder={placeholderText}
      status={error || errorFill ? 'error' : undefined}
      className={classNames(
        styles.passwordInputAntd,
        (error || errorFill) && styles.inputError,
        errorFill && styles.inputErrorFill,
      )}
      variant="borderless"
    />
  );

  return (
    <div className={common.inputGroup}>
      <label className={common.inputLabel}>{labelText}</label>
      <div className={`${styles.passwordWrapper} ${ruleHint ? styles.passwordWrapperHint : ''}`}>
        {ruleHint ? React.cloneElement(ruleHint, undefined, input) : input}
      </div>
      {error && <div className={common.errorMsg}>{error}</div>}
    </div>
  );
};
