/** 允许的特殊字符白名单（18 个）：! @ # $ % ^ & * ( ) - _ = + . , ? / */
export const PASSWORD_SPECIAL_CHARS = '!@#$%^&*()-_=+.,?/';
export const PASSWORD_MAX_BYTES = 56;
/** 注册 / 重置共用：6–20 */
export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 20;

const ALLOWED_CHAR_RE = /^[A-Za-z0-9!@#$%^&*()\-_=+.,?/]*$/;

export type PasswordRuleStatus = 'idle' | 'fail' | 'pass';

export interface PasswordLengthOptions {
  minLength: number;
  maxLength: number;
  maxBytes?: number;
}

/** 注册、重置密码使用同一套长度与字节限制 */
export const PASSWORD_RULE_OPTIONS: PasswordLengthOptions = {
  minLength: PASSWORD_MIN_LENGTH,
  maxLength: PASSWORD_MAX_LENGTH,
  maxBytes: PASSWORD_MAX_BYTES,
};

export interface PasswordRuleResult {
  lengthOk: boolean;
  /** 每个字符都在白名单内 */
  charsetOk: boolean;
  /** 同时包含字母和数字 */
  compositionOk: boolean;
  allOk: boolean;
  hasUnsupportedChar: boolean;
  lengthStatus: PasswordRuleStatus;
  charsetStatus: PasswordRuleStatus;
  compositionStatus: PasswordRuleStatus;
}

export function stripUnsupportedPasswordChars(value: string): {
  next: string;
  hadUnsupported: boolean;
} {
  const next = [...value].filter((ch) => ALLOWED_CHAR_RE.test(ch)).join('');
  return { next, hadUnsupported: next !== value };
}

export function evaluatePasswordRules(
  password: string,
  options: PasswordLengthOptions = PASSWORD_RULE_OPTIONS,
): PasswordRuleResult {
  const { minLength, maxLength, maxBytes } = options;
  const empty = password.length === 0;
  const byteLen = new TextEncoder().encode(password).length;
  const withinBytes = maxBytes == null || byteLen <= maxBytes;
  const lengthOk = password.length >= minLength && password.length <= maxLength && withinBytes;
  const charsetOk = ALLOWED_CHAR_RE.test(password);
  const compositionOk = /[a-zA-Z]/.test(password) && /[0-9]/.test(password);

  return {
    lengthOk,
    charsetOk,
    compositionOk,
    allOk: !empty && lengthOk && charsetOk && compositionOk,
    hasUnsupportedChar: !charsetOk,
    lengthStatus: empty ? 'idle' : lengthOk ? 'pass' : 'fail',
    charsetStatus: empty ? 'idle' : charsetOk ? 'pass' : 'fail',
    compositionStatus: empty ? 'idle' : compositionOk ? 'pass' : 'fail',
  };
}

export function resolvePasswordRuleStatuses(
  result: PasswordRuleResult,
  submittedEmpty: boolean,
): Pick<PasswordRuleResult, 'lengthStatus' | 'charsetStatus' | 'compositionStatus'> {
  if (submittedEmpty) {
    return { lengthStatus: 'fail', charsetStatus: 'fail', compositionStatus: 'fail' };
  }
  return {
    lengthStatus: result.lengthStatus,
    charsetStatus: result.charsetStatus,
    compositionStatus: result.compositionStatus,
  };
}

export function shouldShowPasswordRuleHint(params: {
  password: string;
  focused: boolean;
  submittedEmpty: boolean;
  allOk: boolean;
}): boolean {
  if (params.allOk) return false;
  if (params.focused || params.submittedEmpty) return true;
  return params.password.length > 0;
}
