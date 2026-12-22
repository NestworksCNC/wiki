/*
 * @Description: C 端公共按钮，基于 antd Button 封装
 * @example import Button from '@/components/Button';
 * <Button variant="black" height={40} onClick={onConfirm}>Confirm</Button>
 */
import React, { forwardRef } from 'react';
import { Button as AntdButton } from 'antd';
import classNames from 'classnames';
import { mapAntdButtonProps } from './mapAntdButtonProps';
import type { ButtonHeight, ButtonProps } from './types';
import styles from './index.less';

const HEIGHT_CLASS_MAP: Record<ButtonHeight, string> = {
  28: styles.height28,
  32: styles.height32,
  36: styles.height36,
  40: styles.height40,
  48: styles.height48,
  56: styles.height56,
};

const VARIANT_CLASS_MAP = {
  white: styles.variantWhite,
  gray: styles.variantGray,
  black: styles.variantBlack,
  outlined: styles.variantOutlined,
  brand: styles.variantBrand,
} as const;

const Button = forwardRef<HTMLButtonElement | HTMLAnchorElement, ButtonProps>(
  (
    {
      variant = 'outlined',
      height = 32,
      prefixIcon,
      suffixIcon,
      children,
      block = false,
      fixedWidth = false,
      className,
      ...rest
    },
    ref,
  ) => {
    const antdMapped = mapAntdButtonProps(variant);
    const hasContent = prefixIcon || suffixIcon || children;

    return (
      <AntdButton
        ref={ref}
        {...antdMapped}
        {...rest}
        className={classNames(
          styles.button,
          VARIANT_CLASS_MAP[variant],
          HEIGHT_CLASS_MAP[height],
          block && styles.block,
          fixedWidth && styles.fixedWidth,
          className,
        )}
      >
        {hasContent ? (
          <span className={styles.inner}>
            {prefixIcon ? <span className={styles.prefixIcon}>{prefixIcon}</span> : null}
            {children ? <span className={styles.label}>{children}</span> : null}
            {suffixIcon ? <span className={styles.suffixIcon}>{suffixIcon}</span> : null}
          </span>
        ) : null}
      </AntdButton>
    );
  },
);

Button.displayName = 'Button';

export default Button;
export type { ButtonHeight, ButtonProps, ButtonVariant } from './types';
