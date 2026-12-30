import useIntlMessages from '@/hooks/useIntlMessages';
import type { Feedback } from '@/services/supportChat';
import { DislikeFilled, DislikeOutlined, LikeFilled, LikeOutlined } from '@ant-design/icons';
import styles from '../../index.less';

interface Props {
  id: string;
  selected?: Feedback;
  disabled: boolean;
  rate: (id: string, value: Feedback) => void;
}

export function MessageFeedback({ id, selected, disabled, rate }: Props) {
  const { messages: m } = useIntlMessages();
  return (
    <div className={styles.feedback}>
      {(['up', 'down'] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === selected}
          disabled={disabled || !!selected}
          onClick={() => rate(id, value)}
        >
          {value === 'up' ? (
            <>
              {selected === value ? <LikeFilled aria-hidden /> : <LikeOutlined aria-hidden />}
              {m.supportChatUseful}
            </>
          ) : (
            <>
              {selected === value ? <DislikeFilled aria-hidden /> : <DislikeOutlined aria-hidden />}
              {m.supportChatUseless}
            </>
          )}
        </button>
      ))}
    </div>
  );
}
