import React from 'react';
import { MailOutlined } from '@ant-design/icons';
import type { ModalProps } from 'antd';
import { useIntl } from '@/hooks/useIntlMessages';
import BaseModal from '@/components/BaseModal';
import loginFailIcon from '@/assets/login/loginFail.svg';
import styles from './index.less';

const CUSTOMER_SERVICE_EMAIL = 'WorksBase@nestworks.ai';

/** antd 6：container 样式需 inline，才能覆盖 token 默认样式 */
const LOGIN_FAILED_MODAL_STYLES: NonNullable<ModalProps['styles']> = {
  container: {
    padding: '32px 28px 28px',
    borderRadius: 20,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
    background: 'linear-gradient(180deg, #fff6f6 0%, #ffffff00 100%), #FFFFFF',
    boxSizing: 'border-box',
  },
  header: {
    display: 'none',
  },
  body: {
    padding: 0,
  },
};

export interface LoginFailedModalProps {
  open: boolean;
  onClose: () => void;
}

const LoginFailedModal: React.FC<LoginFailedModalProps> = ({ open, onClose }) => {
  const { formatMessage } = useIntl();

  return (
    <BaseModal
      open={open}
      onClose={onClose}
      footer={null}
      width={400}
      closable={false}
      centered
      className={styles.loginFailedModal}
      styles={LOGIN_FAILED_MODAL_STYLES}
    >
      <div className={styles.content}>
        <img className={styles.warningIcon} src={loginFailIcon} alt="" aria-hidden />
        <p className={styles.message}>{formatMessage({ id: 'loginFailedModalMessage' })}</p>
        <div className={styles.supportBox}>
          <p className={styles.supportLabel}>{formatMessage({ id: 'loginFailedModalSupport' })}</p>
          <div className={styles.supportEmail}>
            <MailOutlined className={styles.supportEmailIcon} />
            {CUSTOMER_SERVICE_EMAIL}
          </div>
        </div>
      </div>
    </BaseModal>
  );
};

export default LoginFailedModal;
