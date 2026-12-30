import useIntlMessages from '@/hooks/useIntlMessages';
import { DialogCloseSVG, SupportQuestionsSVG } from '@/icons/generated';
import type { ReactNode, Ref } from 'react';
import styles from '../index.less';

interface Props {
  triggerRef: Ref<HTMLButtonElement>;
  disabled: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  onClose: () => void;
  topics: ReactNode;
}

export function QuestionNavigation({
  triggerRef,
  disabled,
  open,
  setOpen,
  onClose,
  topics,
}: Props) {
  const { messages: m } = useIntlMessages();
  return (
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        ref={triggerRef}
        className={styles.iconButton}
        aria-label={m.supportChatNavigation}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <SupportQuestionsSVG width={16} height={16} aria-hidden />
      </button>
      {open && (
        <div className={styles.navigation}>
          <div className={styles.navigationHeader}>
            <strong>{m.supportChatNavigation}</strong>
            <button
              type="button"
              className={styles.iconButton}
              aria-label={m.supportChatCloseNavigation}
              onClick={onClose}
            >
              <DialogCloseSVG width={20} height={20} aria-hidden />
            </button>
          </div>
          <p>{m.supportChatNavigationHint}</p>
          {topics}
        </div>
      )}
    </div>
  );
}
