import ModalCloseButton from '@/components/ModalCloseButton';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import styles from './index.module.less';

export interface ModalTitleRowProps {
  title: ReactNode;
  onClose: (event: MouseEvent<HTMLButtonElement>) => void;
  /** 为 false 时只渲染标题，不放关闭钮 */
  closable?: boolean;
  disabled?: boolean;
  closeLabel?: string;
  /** 标题左侧图标，不是右上角关闭钮。关闭钮固定为 DialogCloseSVG。 */
  icon?: ReactNode;
  className?: string;
}

/**
 * 弹窗标题行：标题与右上角关闭钮同一行，行高至少 32px。
 * 标题只有一行时，图标、标题、关闭钮垂直居中。
 * 标题换行时，关闭钮与第一行顶对齐；左侧警告图标再下移 3px，对齐首行文字。
 * 放在弹窗正文里，不放进 antd Modal 的 title。
 */
export default function ModalTitleRow({
  title,
  onClose,
  closable = true,
  disabled = false,
  closeLabel,
  icon,
  className,
}: ModalTitleRowProps) {
  const titleRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [multiline, setMultiline] = useState(false);

  useLayoutEffect(() => {
    const dialog = titleRef.current?.closest('[role="dialog"]');
    if (!(dialog instanceof HTMLElement)) return undefined;
    if (
      dialog.hasAttribute('aria-label') ||
      dialog.hasAttribute('aria-labelledby')
    ) {
      return undefined;
    }
    dialog.setAttribute('aria-labelledby', titleId);
    return () => {
      if (dialog.getAttribute('aria-labelledby') === titleId) {
        dialog.removeAttribute('aria-labelledby');
      }
    };
  }, [titleId]);

  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return undefined;

    const measure = () => {
      const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
      if (!Number.isFinite(lineHeight) || lineHeight <= 0) return;
      const next = el.offsetHeight > lineHeight + 1;
      setMultiline((prev) => (prev === next ? prev : next));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [title]);

  const rowClass = [styles.row, multiline ? styles.multiline : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rowClass}>
      <div className={styles.main}>
        {icon ? <span className={styles.icon}>{icon}</span> : null}
        <div ref={titleRef} id={titleId} className={styles.title}>
          {title}
        </div>
      </div>
      {closable ? (
        <ModalCloseButton
          onClick={onClose}
          disabled={disabled}
          aria-label={closeLabel}
        />
      ) : null}
    </div>
  );
}
