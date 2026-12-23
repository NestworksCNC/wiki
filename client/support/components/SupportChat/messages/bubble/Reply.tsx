import serviceAvatar from '@/assets/supportChat/service-avatar.png';
import useIntlMessages from '@/hooks/useIntlMessages';
import { SupportChatSVG } from '@/icons/generated';
import { LoadingOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import styles from '../../index.less';

export function Reply({ children, manual }: { children: ReactNode; manual?: boolean }) {
  return (
    <div className={styles.reply}>
      {manual ? (
        <img className={styles.serviceAvatar} src={serviceAvatar} alt="" width={32} height={32} />
      ) : (
        <SupportChatSVG className={styles.avatar} width={32} height={32} aria-hidden />
      )}
      <div>{children}</div>
    </div>
  );
}

export function ReplyProgress({ generating }: { generating: boolean }) {
  const { messages: m } = useIntlMessages();
  return (
    <Reply>
      <div className={styles.bubble} role="status">
        <LoadingOutlined /> {generating ? m.supportChatGenerating : m.supportChatAwaitingReply}
      </div>
    </Reply>
  );
}
