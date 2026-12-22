import type { ReactNode } from 'react';
import styles from '../../index.less';
import type { BlockDataMap } from '../types';
import { safeLink } from './safeLink';

function renderText(text: string) {
  const nodes: ReactNode[] = [];
  let offset = 0;
  const tokens =
    /\x60([^\x60\n]+)\x60|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^[\]\n]+)\]\(([^\s)]+)\)|^#{1,6}\s+(.+)$/gm;
  for (const match of text.matchAll(tokens)) {
    const [raw, code, strong, em, label, href, heading] = match;
    const key = match.index!;
    nodes.push(text.slice(offset, key));
    const url = href && safeLink(href);
    if (label)
      nodes.push(
        url ? (
          <a key={key} href={url.href} target="_blank" rel="noreferrer">
            {label}
          </a>
        ) : (
          raw
        ),
      );
    else if (code) nodes.push(<code key={key}>{code}</code>);
    else if (em) nodes.push(<em key={key}>{em}</em>);
    else nodes.push(<strong key={key}>{heading || strong}</strong>);
    offset = key + raw.length;
  }
  return [...nodes, text.slice(offset)];
}

export function TextBlock({ text, format, inline }: BlockDataMap['text'] & { inline: boolean }) {
  if (inline) return <>{text}</>;
  return <div className={styles.text}>{format === 'markdown' ? renderText(text) : text}</div>;
}
