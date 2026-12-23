import type { ButtonProps as AntdButtonProps } from 'antd';
import type { ButtonVariant } from './types';

type AntdMappedProps = Pick<AntdButtonProps, 'color' | 'variant'>;

const VARIANT_ANTD_MAP: Record<ButtonVariant, AntdMappedProps> = {
  white: { color: 'default', variant: 'solid' },
  gray: { color: 'default', variant: 'filled' },
  black: { color: 'default', variant: 'solid' },
  outlined: { color: 'default', variant: 'outlined' },
  brand: { color: 'green', variant: 'solid' },
};

export function mapAntdButtonProps(variant: ButtonVariant): AntdMappedProps {
  return VARIANT_ANTD_MAP[variant];
}
