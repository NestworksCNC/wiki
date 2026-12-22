import React, { useEffect, useState, type ReactElement } from 'react';
import classNames from 'classnames';
import { Tooltip } from 'antd';
import { CheckOutlinedSVG, CloseSVG } from '@/icons/generated';
import type { PasswordRuleStatus } from '@/utils/passwordRules';
import styles from './index.module.less';

/** 三条规则都通过后，气泡再停留一会儿再收起 */
const PASS_HIDE_DELAY_MS = 1500;

export interface PasswordRuleHintProps {
  visible: boolean;
  children?: ReactElement;
  lengthStatus: PasswordRuleStatus;
  charsetStatus: PasswordRuleStatus;
  compositionStatus: PasswordRuleStatus;
  lengthText: string;
  charsetText: string;
  compositionText: string;
}

function RuleIcon({ status }: { status: PasswordRuleStatus }) {
  if (status === 'fail') {
    return <CloseSVG className={styles.iconSvg} width={12} height={12} aria-hidden />;
  }
  if (status === 'pass') {
    return <CheckOutlinedSVG className={styles.iconSvg} width={12} height={12} aria-hidden />;
  }
  return <span className={styles.idleDot} aria-hidden />;
}

function RuleRow({ status, text }: { status: PasswordRuleStatus; text: string }) {
  return (
    <div className={classNames(styles.row, styles[status])}>
      <span className={styles.icon}>
        <RuleIcon status={status} />
      </span>
      <span className={styles.text}>{text}</span>
    </div>
  );
}

export const PasswordRuleHint: React.FC<PasswordRuleHintProps> = ({
  visible,
  children,
  lengthStatus,
  charsetStatus,
  compositionStatus,
  lengthText,
  charsetText,
  compositionText,
}) => {
  const allPassed =
    lengthStatus === 'pass' && charsetStatus === 'pass' && compositionStatus === 'pass';
  const [open, setOpen] = useState(visible);

  useEffect(() => {
    if (visible) {
      setOpen(true);
      return undefined;
    }
    if (!allPassed) {
      setOpen(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setOpen(false), PASS_HIDE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [visible, allPassed]);

  const title = (
    <div className={styles.list}>
      <RuleRow status={lengthStatus} text={lengthText} />
      <RuleRow status={compositionStatus} text={compositionText} />
      <RuleRow status={charsetStatus} text={charsetText} />
    </div>
  );

  if (!children) return null;

  return (
    <Tooltip
      title={title}
      open={open}
      trigger={[]}
      destroyOnHidden={false}
      placement="bottomLeft"
      color="#FFFFFF"
      arrow
      classNames={{ root: styles.overlay }}
      styles={{
        container: {
          padding: '6px 8px',
          borderRadius: 8,
          pointerEvents: 'none',
        },
      }}
      getPopupContainer={(node) => node.parentElement ?? document.body}
    >
      <div className={styles.trigger}>{children}</div>
    </Tooltip>
  );
};
