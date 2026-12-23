import React from 'react';
import { useIntl } from '@/hooks/useIntlMessages';
import { openInNewWindow } from '@/utils/navigation';
import styles from './index.module.less';

interface AgreementCheckboxProps {
  agreed: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  onErrorClear: () => void;
}

const TERMS_PATH = '/agreement-community-guidelines';
const PRIVACY_PATH = '/privacy-policy-terms';

function openAgreement(e: React.MouseEvent<HTMLAnchorElement>, path: string) {
  e.preventDefault();
  e.stopPropagation();
  openInNewWindow(path);
}

export const AgreementCheckbox: React.FC<AgreementCheckboxProps> = ({
  agreed,
  onChange,
  error,
  onErrorClear,
}) => {
  const { formatMessage } = useIntl();

  return (
  <div className={styles.checkboxGroup}>
    <label className={styles.checkboxLabel}>
      <input
        type="checkbox"
        className={styles.checkbox}
        checked={agreed}
        onChange={(e) => {
          onChange(e.target.checked);
          if (error) onErrorClear();
        }}
      />
      <span>
        {formatMessage({ id: 'loginAgreePrefix' })}
        <a
          href={TERMS_PATH}
          className={styles.link}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => openAgreement(e, TERMS_PATH)}
        >
          {formatMessage({ id: 'loginAgreeTerms' })}
        </a>
        {formatMessage({ id: 'loginAgreeAnd' })}
        <a
          href={PRIVACY_PATH}
          className={styles.link}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => openAgreement(e, PRIVACY_PATH)}
        >
          {formatMessage({ id: 'loginAgreePrivacy' })}
        </a>
      </span>
    </label>
  </div>
  );
};
