import type { AuthResult } from '@/services/auth';
import BaseModal from '@/components/BaseModal';
import LoginCard from '@/pages/Login/components/LoginCard';
import styles from './index.less';

interface LoginModalProps {
  open: boolean;
  onAuthSuccess: (session: AuthResult) => void;
  onCancel: () => void;
}

export function LoginModal({ open, onAuthSuccess, onCancel }: LoginModalProps) {
  return (
    <BaseModal
      open={open}
      width={408}
      footer={null}
      centered
      destroyOnHidden
      title={null}
      focusAfterClose={false}
      onClose={onCancel}
      className={styles.loginModal}
      headerClassName={styles.closeRow}
    >
      {open && <LoginCard layout="modal" onAuthSuccess={onAuthSuccess} />}
    </BaseModal>
  );
}
