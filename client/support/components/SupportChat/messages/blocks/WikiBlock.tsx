import useIntlMessages from '@/hooks/useIntlMessages';
import { LinkOutlinedSVG, OperationGuideSVG } from '@/icons/generated';
import { useState } from 'react';
import styles from '../../index.less';
import type { BlockDataMap } from '../types';
import { More } from './More';

export function WikiBlock({ sources }: BlockDataMap['wiki']) {
  const { messages: m } = useIntlMessages();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className={styles.sources}>
      <header>
        <OperationGuideSVG width={16} height={16} aria-hidden />
        {m.supportChatSources}
        <span>{m.supportChatSourceCount.replace('{count}', String(sources.length))}</span>
      </header>
      {sources.slice(0, expanded ? undefined : 3).map(({ label, url }, i) => (
        <a key={i} href={url.href} target="_blank" rel="noreferrer">
          <span>
            <LinkOutlinedSVG width={16} height={16} aria-hidden />
            {label}
          </span>
          <small>{url.host}{url.pathname}</small>
        </a>
      ))}
      {sources.length > 3 && (
        <More count={sources.length} expanded={expanded} toggle={() => setExpanded(!expanded)} />
      )}
      <p>
        {m.supportChatSourceHint.replace(
          '{host}',
          [...new Set(sources.map((s) => s.url.host))].join(', '),
        )}
      </p>
    </div>
  );
}
