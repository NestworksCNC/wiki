import { z } from 'zod';
import { safeLink } from './safeLink';

const nonBlank = z.string().refine((text) => !!text.trim());
const question = z.object({ id: nonBlank, text: nonBlank });
const source = z.object({
  label: nonBlank,
  url: z.string().transform((value, ctx) => {
    const url = safeLink(value);
    if (url) return url;
    ctx.addIssue({ code: 'custom', message: 'Invalid source URL' });
    return z.NEVER;
  }),
});
const attachment = z.object({
  id: nonBlank,
  kind: z.enum(['image', 'file']),
  filename: nonBlank,
  size_bytes: z.int().nonnegative(),
  expires_at: z.string().refine((value) => Number.isFinite(Date.parse(value))),
  available: z.boolean(),
  expired: z.boolean(),
});

// 坐席资料是可选的，资料缺失或不合法时仍要展示消息和状态。
export const agentSchema = z
  .object({
    name: z.string().trim().min(1),
    title: z.string().trim().optional().catch(undefined),
  })
  .optional()
  .catch(undefined);
const service = z.object({ version: z.int().nonnegative().optional(), agent: agentSchema });
const envelope = z.object({ id: nonBlank, fallback: nonBlank.optional().catch(undefined) });
function block<T extends string, D extends z.ZodType>(type: T, data: D) {
  return envelope.extend({ type: z.literal(type), data });
}

export const blockSchema = z.discriminatedUnion('type', [
  block('text', z.object({ text: nonBlank, format: z.enum(['plain', 'markdown']) })),
  block('wiki', z.object({ sources: z.array(source).min(1) })),
  block('attachment', z.object({ item: attachment })),
  block(
    'question_list',
    z.object({
      title: nonBlank,
      topic: nonBlank.optional().catch(undefined),
      questions: z
        .array(question)
        .min(1)
        .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
    }),
  ),
  block('service_waiting', service),
  block('service_timeout', service),
  block('service_connected', service),
  block('service_ended', service),
]);

// 坏块单独降级，不让一张卡片使整个数组校验失败。
export function parseBlocks(raw: unknown[], kind: 'user' | 'reply' | 'update') {
  const blocks: z.output<typeof blockSchema>[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    const result = blockSchema.safeParse(item);
    const meta = result.success ? result.data : envelope.safeParse(item).data;
    if (!meta || ids.has(meta.id)) continue;
    ids.add(meta.id);
    if (result.success) {
      const { type } = result.data;
      const allowed =
        type === 'wiki' || type === 'question_list'
          ? kind === 'reply'
          : !type.startsWith('service_') || kind === 'update';
      if (allowed) {
        blocks.push(result.data);
        continue;
      }
    }
    if (meta.fallback) {
      blocks.push({ id: meta.id, type: 'text', data: { text: meta.fallback, format: 'plain' } });
    }
  }
  return blocks;
}
