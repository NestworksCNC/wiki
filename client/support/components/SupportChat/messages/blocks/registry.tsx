import type { ReactNode } from 'react';
import type { BlockContext, BlockDataMap, BlockType, ServiceType } from '../types';
import { AttachmentBlock } from './AttachmentBlock';
import { QuestionListBlock } from './QuestionListBlock';
import { ServiceStatusBlock } from './ServiceStatusBlock';
import { TextBlock } from './TextBlock';
import { WikiBlock } from './WikiBlock';

type BlockRegistry = {
  [K in BlockType]: (data: BlockDataMap[K], context: BlockContext, inline: boolean) => ReactNode;
};

function serviceCard(type: ServiceType) {
  return (data: BlockDataMap[ServiceType], { service }: BlockContext) => (
    <ServiceStatusBlock type={type} agent={data.agent} service={service} />
  );
}

const registry: BlockRegistry = {
  text: (data, _, inline) => <TextBlock {...data} inline={inline} />,
  wiki: (data) => <WikiBlock {...data} />,
  attachment: (data, { access, videoPosters }) => (
    <AttachmentBlock
      key={data.item.id}
      {...data}
      access={access}
      poster={videoPosters?.get(data.item.id)}
    />
  ),
  question_list: (data, { ask }) => <QuestionListBlock {...data} ask={ask} />,
  service_waiting: serviceCard('service_waiting'),
  service_timeout: serviceCard('service_timeout'),
  service_connected: serviceCard('service_connected'),
  service_ended: serviceCard('service_ended'),
};

export function RegisteredBlock<K extends BlockType>({
  block,
  context,
  inline,
}: {
  block: { type: K; data: BlockDataMap[K] };
  context: BlockContext;
  inline: boolean;
}) {
  return registry[block.type](block.data, context, inline);
}
