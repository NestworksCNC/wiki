import React from 'react';
import { useIntl } from '@/hooks/useIntlMessages';
import classNames from 'classnames';
import { IS_FULL_FEATURE_SET } from '@/constants';
import { GoogleSVG, ShareFacebookSVG } from '@/icons/generated';
import styles from './index.module.less';
import type { SocialType } from '../../types';

interface SocialButtonsProps {
  onSocialClick: (type: SocialType) => void;
  dividerText?: string;
  flushDivider?: boolean;
}

export const SocialButtons: React.FC<SocialButtonsProps> = ({
  onSocialClick,
  dividerText,
  flushDivider = false,
}) => {
  const { formatMessage } = useIntl();
  const divider = dividerText ?? formatMessage({ id: 'loginDivider' });

  return (
  <>
    <div className={classNames(styles.divider, flushDivider && styles.dividerFlush)}>
      <span className={styles.dividerText}>{divider}</span>
    </div>
    <div className={styles.socialButtons}>
      <button
        type="button"
        className={styles.socialBtn}
        onClick={() => onSocialClick('google')}
        aria-label={formatMessage({ id: 'loginGoogleAria' })}
      >
        <GoogleSVG className={styles.socialBtnIcon} aria-hidden />
        <span>Google</span>
      </button>
      {IS_FULL_FEATURE_SET ? (
        <button
          type="button"
          className={styles.socialBtn}
          onClick={() => onSocialClick('facebook')}
          aria-label={formatMessage({ id: 'loginFacebookAria' })}
        >
          <ShareFacebookSVG className={styles.socialBtnIcon} aria-hidden />
          <span>Facebook</span>
        </button>
      ) : null}
    </div>
  </>
  );
};
