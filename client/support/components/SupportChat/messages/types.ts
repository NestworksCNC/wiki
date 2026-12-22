import type { ChatAccess } from '@/services/supportChat';
import type { z } from 'zod';
import type { blockSchema } from './blocks/schema';

// JSON 只包含可序列化字段。解析后 Wiki 地址已经过安全校验并转换为 URL。
export interface MessageBody {
  message_type: 0 | 1 | 2;
  blocks: z.input<typeof blockSchema>[];
}

export type MessageBlock = z.output<typeof blockSchema>;
export type BlockType = MessageBlock['type'];
export type ServiceType = Extract<BlockType, `service_${string}`>;
export type BlockDataMap = {
  [B in MessageBlock as B['type']]: B['data'];
};

export interface BubbleMessage {
  kind: 'user' | 'reply' | 'update';
  blocks: MessageBlock[];
  canRate: boolean;
}

// 令牌与操作权限只取自当前会话，JSON 不能指定回调或请求地址。
export interface BlockContext {
  access: ChatAccess;
  videoPosters?: ReadonlyMap<string, Promise<string>>;
  ask?: (text: string) => void;
  service?: {
    disabled: boolean;
    cancel?: () => void;
    continueWaiting: () => void;
  };
}
