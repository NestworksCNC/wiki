import React from 'react';
import { Modal } from 'antd';
import { useIntl } from '@/hooks/useIntlMessages';
import { openInNewWindow } from '@/utils/navigation';
import styles from './index.module.less';

const POLICY_PATH = '/cookie-policy';

interface NoticeModalProps {
  open: boolean;
  onClose: () => void;
  onAgree: () => void;
}

export const NoticeModal: React.FC<NoticeModalProps> = ({ open, onClose, onAgree }) => {
  const { formatMessage } = useIntl();

  return (
  <Modal
    rootClassName="wiki-support"
    title={formatMessage({ id: 'loginNoticeTitle' })}
    open={open}
    onCancel={onClose}
    footer={null}
    centered
    width={431}
    closable={false}
    className={styles.noticeModal}
  >
    <div className={styles.noticeContent}>
      {formatMessage({ id: 'loginNoticeBefore' })}
      <a
        href={POLICY_PATH}
        className={styles.noticeLink}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          e.preventDefault();
          openInNewWindow(POLICY_PATH);
        }}
      >
        {formatMessage({ id: 'loginNoticeTerms' })}
      </a>
      {formatMessage({ id: 'loginNoticeAnd' })}
      <a
        href={POLICY_PATH}
        className={styles.noticeLink}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          e.preventDefault();
          openInNewWindow(POLICY_PATH);
        }}
      >
        {formatMessage({ id: 'loginNoticePrivacy' })}
      </a>
      {formatMessage({ id: 'loginNoticeAfter' })}
    </div>
    <div className={styles.noticeFooter}>
      <button type="button" className={styles.noticeAgreeBtn} onClick={onAgree}>
        {formatMessage({ id: 'loginNoticeAgree' })}
      </button>
      <button type="button" className={styles.noticeCancelBtn} onClick={onClose}>
        {formatMessage({ id: 'loginNoticeCancel' })}
      </button>
    </div>
  </Modal>
  );
};
