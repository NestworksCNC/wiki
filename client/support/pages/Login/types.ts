/**
 * 登录页类型定义
 */
import type { UiLang } from '@/locales/appLocale';

export type TabType = 'login' | 'signup';

export type SocialType = 'google' | 'facebook';

export type LanguageType = UiLang;

export interface FormErrors {
  email?: string;
  password?: string;
  agreed?: string;
  confirmPassword?: string;
  verificationCode?: string;
  turnstile?: string;
}
