import { DialogCloseSVG } from '@/icons/generated';
import type { MouseEvent } from 'react';
import styles from './index.module.less';

export interface ModalCloseButtonProps {
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** 无障碍文案，默认 Close */
  'aria-label'?: string;
  className?: string;
}

/** antd Modal `closeIcon` 与按钮默认图标共用，颜色由父级 `color` 继承。 */
export function ModalCloseIcon() {
  return (
    <DialogCloseSVG
      className={styles.closeIcon}
      width={20}
      height={20}
      aria-hidden
    />
  );
}

/**
 * 弹窗右上角关闭：32×32 热区，图标固定为 DialogCloseSVG（20×20）。
 * 颜色 @main-modal-close-color，hover #F7F7F7。不支持替换图标。
 * @see https://mastergo.com/file/197632778691421?page_id=2:78&layer_id=1150:080475
 */
export default function ModalCloseButton({
  onClick,
  disabled = false,
  'aria-label': ariaLabel = 'Close',
  className,
}: ModalCloseButtonProps) {
  return (
    <button
      type="button"
      className={
        className ? `${styles.closeBtn} ${className}` : styles.closeBtn
      }
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
    >
      <ModalCloseIcon />
    </button>
  );
}
