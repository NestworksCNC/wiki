import BaseModal from '@/components/BaseModal';
import Button from '@/components/Button';
import ModalTitleRow from '@/components/ModalTitleRow';
import useIntlMessages from '@/hooks/useIntlMessages';
import { ExclamationCircleFilledSVG } from '@/icons/generated';
import styles from './index.less';

interface Props {
  open: boolean;
  busy: boolean;
  disabled?: boolean;
  languageChange?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export default function NewChatModal({
  open,
  busy,
  disabled,
  languageChange,
  onClose,
  onConfirm,
}: Props) {
  const { messages: m } = useIntlMessages();
  const close = () => {
    if (!busy) onClose();
  };
  const title = languageChange ? m.supportChatLanguageConfirm : m.supportChatConfirm;
  return (
    <BaseModal
      open={open}
      zIndex={2450}
      width={400}
      centered
      closable={false}
      footer={null}
      onClose={close}
      aria-label={title}
      styles={{ container: { padding: 24, borderRadius: 12 } }}
    >
      <ModalTitleRow
        icon={<ExclamationCircleFilledSVG className={styles.warning} aria-hidden />}
        title={title}
        className={styles.confirmHeader}
        disabled={busy}
        onClose={close}
      />
      <p className={styles.confirmHint}>
        {languageChange ? m.supportChatLanguageHint : m.supportChatDeleteHint}
      </p>
      <div className={styles.confirmActions}>
        <Button variant="outlined" height={32} disabled={busy} onClick={close}>
          {languageChange ? m.supportChatLanguageCancel : m.supportChatKeep}
        </Button>
        <Button variant="brand" height={32} loading={busy} disabled={disabled} onClick={onConfirm}>
          {languageChange ? m.supportChatLanguageSwitch : m.supportChatNew}
        </Button>
      </div>
    </BaseModal>
  );
}
