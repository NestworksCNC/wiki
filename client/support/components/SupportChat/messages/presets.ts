import type { Category, Message, SupportState } from '@/services/supportChat';
import type { ServiceMarker } from '../session/serviceHistory';
import { adaptMessage } from './adaptMessage';
import { agentSchema } from './blocks/schema';
import type { MessageBody, ServiceType } from './types';

export function categoryMessages({ id, label, questions }: Category, title: string): MessageBody[] {
  return [
    {
      message_type: 0,
      blocks: [{ id: 'selection', type: 'text', data: { text: label, format: 'plain' } }],
    },
    {
      message_type: 1,
      blocks: [{ id, type: 'question_list', data: { title, topic: label, questions } }],
    },
  ];
}

function serviceMessage(type: ServiceType, version?: number, agent?: unknown): MessageBody {
  return {
    message_type: 2,
    blocks: [{ id: 'service', type, data: { version, agent: agentSchema.parse(agent) } }],
  };
}

function serviceCard(message: Message) {
  if (message.message_type !== 2 || message.blocks?.length !== 1) return;
  const [block] = adaptMessage(message).blocks;
  if (!block?.type.startsWith('service_')) return;
  return { type: block.type, version: 'version' in block.data ? block.data.version : undefined };
}

// 本地卡片只参与展示，不占消息序号，不影响状态分页或 SSE 续接。
export function serviceTimeline(
  messages: Message[],
  history: ServiceMarker[],
  state: SupportState | undefined,
  handoffText: string,
) {
  const after = new Map<number, MessageBody[]>();
  const cards = messages.flatMap((message) => {
    const card = serviceCard(message);
    return card ? [{ ...card, message }] : [];
  });
  const latest = cards[cards.length - 1];
  for (const [i, item] of history.entries()) {
    const { type, version } = item;
    // 结束后恢复的接入位置可能来自第一条人工回复，期间用户还可能发过消息。
    // 有版本时按版本精确匹配，否则只在本轮的起止序号之间查找服务端卡片。
    const supplied = cards.some((card) => {
      if (card.type !== type) return false;
      if (version !== undefined && card.version !== undefined) return card.version === version;
      const seq = card.message.message_seq;
      return seq > (history[i - 1]?.after ?? 0) && seq <= (history[i + 1]?.after ?? Infinity);
    });
    if (supplied) continue;
    const row: MessageBody =
      type === 'handoff'
        ? {
            message_type: 0,
            blocks: [{ id: 'handoff', type: 'text', data: { format: 'plain', text: handoffText } }],
          }
        : serviceMessage(
            type,
            version,
            type === 'service_connected' && state?.mode === 'assigned' && state.version === version
              ? state.agent
              : undefined,
          );
    const rows = after.get(item.after) ?? [];
    rows.push(row);
    after.set(item.after, rows);
  }

  // 排队与超时是同一张动态卡，只有当前版本可以操作。
  if (state?.mode !== 'waiting') return { after };
  const type = state.version && state.wait_overdue ? 'service_timeout' : 'service_waiting';
  if (
    latest?.type === type &&
    (latest.version === state.version ||
      (latest.version === undefined && latest.message === messages[messages.length - 1]))
  ) {
    return { after, currentId: latest.message.id };
  }
  return { after, preset: serviceMessage(type, state.version ?? undefined) };
}
