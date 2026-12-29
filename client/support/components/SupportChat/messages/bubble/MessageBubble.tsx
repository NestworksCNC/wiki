import useIntlMessages from '@/hooks/useIntlMessages';
import type { Message } from '@/services/supportChat';
import { useMemo, type ComponentProps, type ReactNode } from 'react';
import styles from '../../index.less';
import { adaptMessage } from '../adaptMessage';
import { agentSchema } from '../blocks/schema';
import type { BlockContext, MessageBody } from '../types';
import { BlockRenderer } from './BlockRenderer';
import { MessageFeedback } from './MessageFeedback';
import { Reply } from './Reply';

interface Props {
  message: Message | MessageBody;
  context: BlockContext;
  feedback?: ComponentProps<typeof MessageFeedback>;
}

export function UserBubble({ children }: { children: ReactNode }) {
  return <div className={styles.mine}>{children}</div>;
}

export function MessageBubble({ message, context, feedback }: Props) {
  const { messages: m } = useIntlMessages();
  const { kind, blocks, canRate } = useMemo(() => adaptMessage(message), [message]);
  const content = <BlockRenderer kind={kind} blocks={blocks} context={context} />;
  const single = blocks.length === 1 ? blocks[0].type : undefined;
  if (kind === 'user') return <UserBubble>{content}</UserBubble>;
  if (kind === 'update') {
    if (single?.startsWith('service_')) return content;
    return <div className={styles.update}>{content}</div>;
  }

  if ('reply_origin' in message && message.reply_origin === 'manual') {
    const agent = agentSchema.parse(message.agent);
    return (
      <Reply manual>
        <div className={`${styles.bubble} ${styles.manual}`}>
          <div className={styles.agentName}>
            {agent ? [agent.title, agent.name].filter(Boolean).join(' · ') : m.supportChatAgent}
          </div>
          {content}
        </div>
      </Reply>
    );
  }

  const reply = (
    <>
      {content}
      {canRate && feedback && <MessageFeedback {...feedback} />}
    </>
  );
  return (
    <Reply>
      {single === 'question_list' ? reply : <div className={styles.bubble}>{reply}</div>}
    </Reply>
  );
}
