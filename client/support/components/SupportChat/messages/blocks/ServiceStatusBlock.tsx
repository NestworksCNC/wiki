import serviceAvatar from '@/assets/supportChat/service-avatar.png';
import Button from '@/components/Button';
import useIntlMessages from '@/hooks/useIntlMessages';
import styles from '../../index.less';
import type { BlockContext, BlockDataMap, ServiceType } from '../types';

interface Props {
  type: ServiceType;
  agent?: BlockDataMap[ServiceType]['agent'];
  service?: BlockContext['service'];
}

export function ServiceStatusBlock({ type, agent, service }: Props) {
  const overdue = type === 'service_timeout';
  const { messages: m } = useIntlMessages();
  const [title, hint] = {
    service_waiting: [
      m.supportChatWaiting,
      service?.cancel ? m.supportChatQueueCancelHint : m.supportChatQueueHint,
    ],
    service_timeout: [m.supportChatOverdue, m.supportChatOverdueHint],
    service_connected: [
      m.supportChatConnected.replace('{name}', () => agent?.name ?? m.supportChatAgent),
      m.supportChatConnectedHint,
    ],
    service_ended: [m.supportChatEnded, m.supportChatEndedHint],
  }[type];
  return (
    <div role="status" className={styles.status}>
      <img className={styles.serviceAvatar} src={serviceAvatar} alt="" width={32} height={32} />
      <div>
        <p>{m.supportChatHuman}</p>
        <strong
          className={overdue ? styles.overdue : type === 'service_ended' ? styles.ended : undefined}
        >
          {title}
        </strong>
        <p>{hint}</p>
        {overdue && service && (
          <div className={styles.actions}>
            {service.cancel && (
              <Button
                variant="outlined"
                height={28}
                disabled={service.disabled}
                onClick={service.cancel}
              >
                {m.supportChatBack}
              </Button>
            )}
            <Button
              variant="brand"
              height={28}
              disabled={service.disabled}
              onClick={service.continueWaiting}
            >
              {m.supportChatContinue}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
