import useIntlMessages from '@/hooks/useIntlMessages';
import { Component, type ReactNode } from 'react';
import { RegisteredBlock } from '../blocks/registry';
import type { BlockContext, BubbleMessage } from '../types';

// 单张卡片渲染异常时保留其余内容，回退文案始终作为纯文本。
class BlockBoundary extends Component<{ fallback: string; children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function BlockRenderer({
  blocks,
  kind,
  context,
}: Pick<BubbleMessage, 'blocks' | 'kind'> & { context: BlockContext }) {
  const { messages: m } = useIntlMessages();
  if (!blocks.length) return <>{m.supportChatUnsupported}</>;
  return (
    <>
      {blocks.map((block) => (
        <BlockBoundary
          key={block.type + ':' + block.id}
          fallback={block.fallback ?? m.supportChatUnsupported}
        >
          <RegisteredBlock block={block} context={context} inline={kind !== 'reply'} />
        </BlockBoundary>
      ))}
    </>
  );
}
