import type { Message } from '@/services/supportChat';
import { safeLink } from './blocks/safeLink';
import { parseBlocks } from './blocks/schema';
import type { BubbleMessage, MessageBody } from './types';

type MessageInput = Omit<Message, 'id' | 'message_seq'>;

function parseAnswer(value: string) {
  const lines = value.split(/\r?\n/);
  const at = lines.findIndex((line) => /^Sources:$/i.test(line.trim()));
  const sources: { label: string; url: string }[] = [];
  if (at > 0) {
    for (const line of lines.slice(at + 1)) {
      if (!line.trim()) continue;
      const match = line.trim().match(/^-\s+\[([^\]]+)\]\(([^\s)]+)\)$/);
      const url = match && safeLink(match[2]);
      if (!match || !url) return { text: value, sources: [] };
      sources.push({ label: match[1], url: url.href });
    }
  }
  return { text: sources.length ? lines.slice(0, at).join('\n').trimEnd() : value, sources };
}

// 尚未下发 blocks 的会话继续沿用正文、Sources 尾段和附件字段。
function legacyBlocks(message: MessageInput, kind: BubbleMessage['kind'], ai: boolean) {
  const content = typeof message.content === 'string' ? message.content : '';
  const { text, sources } = ai ? parseAnswer(content) : { text: content, sources: [] };
  const blocks: MessageBody['blocks'] = [];
  if (text.trim())
    blocks.push({ id: 'text', type: 'text', data: { text, format: ai ? 'markdown' : 'plain' } });

  if (sources.length) blocks.push({ id: 'wiki', type: 'wiki', data: { sources } });
  if (kind !== 'update' && Array.isArray(message.attachments)) {
    for (const item of message.attachments) {
      if (typeof item?.id !== 'string') continue;
      blocks.push({ id: 'attachment:' + item.id, type: 'attachment', data: { item } });
    }
  }

  return parseBlocks(blocks, kind);
}

export function adaptMessage(message: MessageInput): BubbleMessage {
  const type =
    typeof message.message_type === 'string' ? Number(message.message_type) : message.message_type;
  const kind = type === 0 ? 'user' : type === 1 ? 'reply' : 'update';
  const ai =
    kind === 'reply' &&
    (message.reply_origin === 'ai_generated' || message.reply_origin === 'preset');
  const parsed = Array.isArray(message.blocks) ? parseBlocks(message.blocks, kind) : [];
  const blocks = parsed.length ? parsed : legacyBlocks(message, kind, ai);

  return {
    kind,
    blocks,
    canRate:
      blocks.length > 0 && ai && !!message.reply_to_message_id && message.feedback !== undefined,
  };
}
