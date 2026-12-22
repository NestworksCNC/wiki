import { communitySite } from '@/constants';

export function openInNewWindow(path: string) {
  const url = new URL(path, communitySite);
  if (url.origin === new URL(communitySite).origin) {
    window.open(url.href, '_blank', 'noopener,noreferrer');
  }
}
