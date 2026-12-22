import useIntlMessages from '@/hooks/useIntlMessages';
import type { Category } from '@/services/supportChat';
import { MessageBubble } from '../messages/bubble/MessageBubble';
import { categoryMessages } from '../messages/presets';
import type { BlockContext } from '../messages/types';

export function CategoryGuide({
  category,
  context,
}: {
  category: Category;
  context: BlockContext;
}) {
  const { messages: m } = useIntlMessages();
  const messages = categoryMessages(category, m.supportChatPick.replace('{topic}', category.label));
  return (
    <div>
      {messages.map((message) => (
        <MessageBubble key={message.message_type} message={message} context={context} />
      ))}
    </div>
  );
}
