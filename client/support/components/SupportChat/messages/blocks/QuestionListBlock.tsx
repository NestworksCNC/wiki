import useIntlMessages from '@/hooks/useIntlMessages';
import { ChevronRightOutlinedSVG } from '@/icons/generated';
import { useState } from 'react';
import styles from '../../index.less';
import type { BlockContext, BlockDataMap } from '../types';
import { More } from './More';

type Props = BlockDataMap['question_list'] & Pick<BlockContext, 'ask'>;

export function QuestionListBlock({ title, topic, questions, ask }: Props) {
  const [expanded, setExpanded] = useState(false);
  const { messages: m } = useIntlMessages();
  const [before, after] = title.split('{topic}');
  return (
    <div className={styles.guide}>
      <h3>
        {topic && after !== undefined ? (
          <>
            {before}
            <span>{topic}</span>
            {after}
          </>
        ) : (
          title
        )}
      </h3>
      <div className={styles.guideQuestions}>
        {questions.slice(0, expanded ? undefined : 5).map((q, i) => (
          <button key={q.id} type="button" disabled={!ask} onClick={() => ask?.(q.text)}>
            <span>{i + 1}.</span>
            {q.text}
            <ChevronRightOutlinedSVG width={16} height={16} aria-hidden />
          </button>
        ))}
      </div>
      {questions.length > 5 && (
        <More count={questions.length} expanded={expanded} toggle={() => setExpanded(!expanded)} />
      )}
      <p>{m.supportChatAskHint}</p>
    </div>
  );
}
