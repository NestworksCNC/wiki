import wavingHand from '@/assets/supportChat/waving-hand.png';
import useIntlMessages from '@/hooks/useIntlMessages';
import { ChevronRightOutlinedSVG } from '@/icons/generated';
import type { Suggestions } from '@/services/supportChat';
import type { ReactNode } from 'react';
import styles from '../index.less';

interface Props {
  suggestions?: Suggestions;
  ask?: (text: string) => void;
  topics: ReactNode;
}

export function Welcome({ suggestions, ask, topics }: Props) {
  const { messages: m } = useIntlMessages();
  return (
    <>
      <div>
        <h3>
          <img src={wavingHand} alt="" width={16} />
          {m.supportChatGreeting}
        </h3>
        <p>{m.supportChatHint}</p>
      </div>
      {!!suggestions?.recommended_questions.length && (
        <div className={styles.questions}>
          {suggestions.recommended_questions.map((q) => (
            <button type="button" key={q.id} disabled={!ask} onClick={() => ask?.(q.text)}>
              {q.text}
              <ChevronRightOutlinedSVG width={16} height={16} aria-hidden />
            </button>
          ))}
        </div>
      )}
      {!!suggestions?.categories.length && (
        <div>
          <h3>{m.supportChatTopics}</h3>
          {topics}
        </div>
      )}
    </>
  );
}
