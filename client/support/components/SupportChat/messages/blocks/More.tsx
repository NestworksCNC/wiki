import useIntlMessages from '@/hooks/useIntlMessages';
import { ChevronDownOutlinedSVG, ChevronUpOutlinedSVG } from '@/icons/generated';
import styles from '../../index.less';

export function More({
  count,
  expanded,
  toggle,
}: {
  count: number;
  expanded: boolean;
  toggle: () => void;
}) {
  const { messages: m } = useIntlMessages();
  const Arrow = expanded ? ChevronUpOutlinedSVG : ChevronDownOutlinedSVG;
  return (
    <button type="button" className={styles.link} aria-expanded={expanded} onClick={toggle}>
      {expanded ? m.supportChatLess : m.supportChatMore.replace('{count}', String(count))}
      <Arrow width={16} height={16} aria-hidden />
    </button>
  );
}
