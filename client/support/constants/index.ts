const host = document.getElementById('wiki-support')!;
export const TURNSTILE_SITE_KEY = host.dataset.turnstile || '0x4AAAAAACL8JaM3XbGW42tW';
export const IS_FULL_FEATURE_SET = host.dataset.features === 'full';
export const communitySite = host.dataset.community || 'https://www.worksbase.com';
export const SESSION_KEY = 'wiki.support.account';
export const DEVICE_KEY = 'wiki.support.device';
