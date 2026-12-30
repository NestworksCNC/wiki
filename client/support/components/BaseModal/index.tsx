/*
 * @Description: 基于 antd Modal 的全局公共弹框
 */
import ModalCloseButton from '@/components/ModalCloseButton';
import ModalTitleRow from '@/components/ModalTitleRow';
import type { ModalProps } from 'antd';
import { Button, Modal } from 'antd';
import classNames from 'classnames';
import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import styles from './index.less';

export type BaseModalFooterVariant = 'default' | 'danger';

type BaseModalRestProps = Omit<
  ModalProps,
  | 'open'
  | 'visible'
  | 'onCancel'
  | 'footer'
  | 'title'
  | 'closable'
  | 'destroyOnClose'
  | 'destroyOnHidden'
  | 'maskClosable'
  | 'width'
  | 'centered'
  | 'className'
  | 'children'
  | 'closeIcon'
>;

export interface BaseModalProps extends BaseModalRestProps {
  /** 是否显示弹框 */
  open?: boolean;
  /** 兼容旧 API，等价于 open */
  visible?: boolean;
  /** 标题 */
  title?: React.ReactNode;
  /** 关闭回调（遮罩 / 关闭按钮 / 取消） */
  onClose?: () => void;
  /** 同 onClose，与 antd Modal 对齐 */
  onCancel?: ModalProps['onCancel'];
  /** 是否展示右上角关闭按钮。图标固定为 DialogCloseSVG，不支持替换。 */
  closable?: boolean;
  /** 是否允许点击遮罩关闭 */
  maskClosable?: boolean;
  /** 弹框宽度 */
  width?: number | string;
  /** 是否垂直居中 */
  centered?: boolean;
  /** 关闭后是否销毁内容 */
  destroyOnHidden?: boolean;
  /**
   * 底部区域
   * - undefined：传入 onConfirm 或 showFooter=true 时渲染默认底栏
   * - null：不渲染底栏
   * - ReactNode：自定义底栏
   */
  footer?: React.ReactNode | null;
  /** footer 为 undefined 时，强制显示/隐藏默认底栏 */
  showFooter?: boolean;
  cancelText?: React.ReactNode;
  confirmText?: React.ReactNode;
  confirmLoading?: boolean;
  confirmDisabled?: boolean;
  confirmLoadingText?: React.ReactNode;
  onConfirm?: () => void | Promise<void>;
  footerVariant?: BaseModalFooterVariant;
  /** 内容区最大高度，超出滚动 */
  bodyMaxHeight?: number | string;
  bodyClassName?: string;
  headerClassName?: string;
  className?: string;
  children?: React.ReactNode;
  footerClassName?: string;
  /** antd Modal：关闭后是否将焦点还回触发元素（替代已废弃的 focusTriggerAfterClose） */
  focusAfterClose?: boolean;
  /** 调用方指定时，优先作为对话框的无障碍名称 */
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

const BaseModal: React.FC<BaseModalProps> = ({
  open,
  visible,
  title,
  onClose,
  onCancel,
  closable = true,
  maskClosable = true,
  width = 540,
  centered = true,
  destroyOnHidden = true,
  footer,
  showFooter,
  cancelText = 'Cancel',
  confirmText = 'Save',
  confirmLoading = false,
  confirmDisabled = false,
  confirmLoadingText,
  onConfirm,
  footerVariant = 'default',
  bodyMaxHeight,
  bodyClassName,
  headerClassName,
  className,
  children,
  footerClassName,
  focusAfterClose,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  ...rest
}) => {
  const isOpen = open ?? visible ?? false;

  const notifyClose = useCallback(() => {
    onClose?.();
  }, [onClose]);

  const handleCancel = useCallback<NonNullable<ModalProps['onCancel']>>(
    (event) => {
      event.stopPropagation();
      notifyClose();
      onCancel?.(event);
    },
    [notifyClose, onCancel],
  );

  const resolvedFooter = useMemo(() => {
    if (footer === null) {
      return null;
    }
    if (footer !== undefined) {
      return footer;
    }
    if (showFooter === false) {
      return null;
    }
    if (!onConfirm && showFooter !== true) {
      return null;
    }

    const loadingLabel = confirmLoadingText ?? confirmText;

    return (
      <div
        className={classNames(
          styles.footer,
          footerVariant === 'danger' && styles.footerDanger,
        )}
      >
        <Button
          htmlType="button"
          className={styles.cancelBtn}
          onClick={(event) => {
            event.stopPropagation();
            notifyClose();
          }}
        >
          {cancelText}
        </Button>
        <Button
          htmlType="button"
          type="primary"
          className={classNames(
            styles.confirmBtn,
            footerVariant === 'danger' && styles.confirmBtnDanger,
          )}
          loading={confirmLoading}
          disabled={confirmDisabled}
          onClick={onConfirm}
        >
          {confirmLoading ? loadingLabel : confirmText}
        </Button>
      </div>
    );
  }, [
    cancelText,
    confirmDisabled,
    confirmLoading,
    confirmLoadingText,
    confirmText,
    footer,
    footerVariant,
    notifyClose,
    onConfirm,
    showFooter,
  ]);

  const bodyContent = bodyMaxHeight ? (
    <div className={styles.bodyScroll} style={{ maxHeight: bodyMaxHeight }}>
      {children}
    </div>
  ) : (
    children
  );

  const hasTitle = title !== undefined && title !== null;
  const titleAnchorRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const dialog = titleAnchorRef.current?.closest('[role="dialog"]');
    if (!(dialog instanceof HTMLElement)) return undefined;
    if (typeof ariaLabel === 'string' && ariaLabel) {
      dialog.setAttribute('aria-label', ariaLabel);
      dialog.removeAttribute('aria-labelledby');
      return () => {
        if (dialog.getAttribute('aria-label') === ariaLabel) {
          dialog.removeAttribute('aria-label');
        }
      };
    }
    if (typeof ariaLabelledBy === 'string' && ariaLabelledBy) {
      dialog.setAttribute('aria-labelledby', ariaLabelledBy);
      return () => {
        if (dialog.getAttribute('aria-labelledby') === ariaLabelledBy) {
          dialog.removeAttribute('aria-labelledby');
        }
      };
    }
    return undefined;
  }, [ariaLabel, ariaLabelledBy, isOpen, hasTitle]);

  const titleBlock = hasTitle ? (
    <div
      ref={titleAnchorRef}
      className={classNames(styles.titleBlock, headerClassName)}
    >
      <ModalTitleRow title={title} closable={closable} onClose={handleCancel} />
    </div>
  ) : closable ? (
    <div
      ref={titleAnchorRef}
      className={classNames(
        styles.titleBlock,
        styles.closeOnly,
        headerClassName,
      )}
    >
      <ModalCloseButton onClick={handleCancel} />
    </div>
  ) : null;

  /** antd 6 运行时已支持 focusAfterClose，ModalProps 类型尚未同步 */
  const modalCompatProps = {
    ...rest,
    ...(focusAfterClose !== undefined ? { focusAfterClose } : {}),
  } as ModalProps;

  return (
    <Modal
      {...modalCompatProps}
      rootClassName="wiki-support"
      open={isOpen}
      title={null}
      width={width}
      centered={centered}
      destroyOnHidden={destroyOnHidden}
      closable={false}
      mask={{ closable: maskClosable }}
      onCancel={handleCancel}
      footer={resolvedFooter}
      className={classNames(styles.baseModal, className)}
      classNames={{
        body: classNames(styles.body, bodyClassName),
        footer: classNames(styles.modalFooter, footerClassName),
      }}
    >
      {titleBlock}
      {bodyContent}
    </Modal>
  );
};

export default BaseModal;
