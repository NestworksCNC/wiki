import type { ButtonProps as AntdButtonProps } from 'antd';
import type { ReactNode } from 'react';

/**
 * 按钮视觉种类（设计稿五种默认样式）。
 *
 * - `white`：白底，用于浅背景上的次要操作
 * - `gray`：灰底，用于危险确认、弱化主操作（如弹窗 Delete）
 * - `black`：黑底白字，用于主 CTA（如 Open、弹窗 Confirm）
 * - `outlined`：白底线框，用于取消、次要按钮（默认）
 * - `brand`：品牌绿底，用于登录/表单提交等品牌主操作
 */
export type ButtonVariant = 'white' | 'gray' | 'black' | 'outlined' | 'brand';

/**
 * 按钮高度档位（单位 px），与设计稿一一对应。
 * 组件内部自动匹配字号、圆角、icon 尺寸与内边距，无需业务侧再写样式。
 */
export type ButtonHeight = 28 | 32 | 36 | 40 | 48 | 56;

/**
 * C 端公共按钮 Props。
 *
 * @remarks
 * 基于 antd `Button` 封装。以下 antd prop **请勿直接传入**，由 `variant` / `height` 接管：
 * `type`、`color`、`variant`、`danger`、`size`、`icon`、`iconPosition`。
 *
 * 以下 antd prop **可直接使用**（与原生行为一致）：
 * `loading`、`disabled`、`htmlType`、`onClick`、`autoFocus`、`tabIndex`、`id`、`style` 等。
 *
 * @example
 * ```tsx
 * <Button variant="outlined" height={40} fixedWidth onClick={onCancel}>Cancel</Button>
 * <Button variant="black" height={40} loading={loading} onClick={onConfirm}>Confirm</Button>
 * ```
 */
export interface ButtonProps extends Omit<
  AntdButtonProps,
  'type' | 'color' | 'variant' | 'danger' | 'size' | 'icon' | 'iconPosition'
> {
  /**
   * 按钮视觉种类。
   * @default 'outlined'
   */
  variant?: ButtonVariant;

  /**
   * 按钮高度（px）。可选 28 / 32 / 36 / 40 / 48 / 56。
   * @default 32
   */
  height?: ButtonHeight;

  /**
   * 左侧图标（可选）。与 `children`、`suffixIcon` 组合为「左 icon + 文字 + 右 icon」。
   * 传 SVGR 组件实例即可，如 `prefixIcon={<UploadSVG />}`。
   */
  prefixIcon?: ReactNode;

  /**
   * 右侧图标（可选）。见 `prefixIcon`。
   */
  suffixIcon?: ReactNode;

  /**
   * 按钮文字内容。纯图标按钮时可省略，仅传 `prefixIcon`。
   */
  children?: ReactNode;

  /**
   * 是否撑满父容器宽度（`width: 100%`）。
   * 常用于表单提交、登录页主按钮。
   * @default false
   */
  block?: boolean;

  /**
   * 是否使用固定宽度 120px。
   * 常用于弹窗底栏 Cancel / Confirm 成对按钮。
   * @default false
   */
  fixedWidth?: boolean;

  /** 附加 class，与内部样式类叠加 */
  className?: string;
}
