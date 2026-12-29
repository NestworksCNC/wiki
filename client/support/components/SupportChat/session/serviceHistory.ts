import type { ChatState } from '@/services/supportChat';
import { z } from 'zod';

// 只记录当前标签页看见的操作及其位置，不缓存消息正文、坐席资料或凭证。
const marker = z.object({
  type: z.enum(['handoff', 'service_connected', 'service_ended']),
  after: z.int().nonnegative(),
  version: z.int().nonnegative().optional(),
});
export type ServiceMarker = z.infer<typeof marker>;

export function readServiceHistory(id: string): ServiceMarker[] {
  try {
    const raw = sessionStorage.getItem('supportChat.history.' + id);
    return raw ? z.array(marker).parse(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveServiceHistory(id: string, history: ServiceMarker[]) {
  try {
    if (history.length)
      sessionStorage.setItem('supportChat.history.' + id, JSON.stringify(history));
  } catch {
    // 存储不可用时仍可在本次打开的浮窗中保留顺序。
  }
}

export function recordServiceState(
  history: ServiceMarker[],
  snapshot: ChatState,
  seenSeq: number,
): ServiceMarker[] {
  const { messages, support_state: state, next_after_seq: end } = snapshot;
  const mode = snapshot.conversation.status === 'resolved' ? 'resolved' : state.mode;
  if (mode !== 'assigned' && mode !== 'resolved') return history;
  const version = state.version ?? undefined;
  const last = history[history.length - 1];
  const type = mode === 'assigned' ? 'service_connected' : 'service_ended';
  if (last?.type === type && last.version === version) return history;

  // 恢复会话时，首次看到的快照可能已包含多条人工回复。只回溯本轮，不跨越 AI 回复。
  let beforeReply = end;
  let hasManual = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.message_seq <= Math.max(seenSeq, last?.after ?? 0)) break;
    if (message.message_type !== 1) continue;
    if (message.reply_origin !== 'manual') break;
    beforeReply = messages[i - 1]?.message_seq ?? 0;
    hasManual = true;
  }

  const next = history.slice();
  if (mode === 'assigned' || (hasManual && last?.type !== 'service_connected')) {
    next.push({
      type: 'service_connected',
      after: beforeReply,
      version: mode === 'assigned' ? version : undefined,
    });
  }
  if (mode === 'resolved') next.push({ type, after: end, version });
  return next;
}
