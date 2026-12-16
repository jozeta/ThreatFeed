import type { AlertMatch } from './intelligence/alertEngine';

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission();
}

/** Title, body and click target of the one notification that summarises new alert matches */
export function formatAlertNotification(matches: AlertMatch[]): { title: string; body: string; hash: string } {
  const lines = matches.slice(0, 4).map(m => `• ${m.title} [${m.ruleName}]`);
  if (matches.length > 4) lines.push(`…and ${matches.length - 4} more`);
  return {
    title: `ThreatFeed: ${matches.length} new ${matches.length === 1 ? 'match' : 'matches'}`,
    body: lines.join('\n'),
    hash: matches.some(m => m.kind === 'vulns') ? '#/feed/vulns' : matches.some(m => m.kind === 'ransomware') ? '#/feed/ransomware' : '#/feed/news',
  };
}

const TAG = 'threatfeed-alerts';
// How long to wait for a registered service worker to become active before using the constructor instead
const WORKER_READY_TIMEOUT_MS = 3000;
// What public/sw.js posts to the page when a notification is clicked
const CLICK_MESSAGE = 'threatfeed:notification-click';
// Only the app's own routes (#/…) are opened from a click
const isAppHash = (hash: unknown): hash is string => typeof hash === 'string' && /^#\/[^\s]*$/.test(hash);

/** The active service worker registration, or null without one (or when it is not active within the timeout) */
async function workerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    // `ready` never settles when no worker is registered (localhost, a browser that refused it): ask first
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return null;
    if (registration.active) return registration;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), WORKER_READY_TIMEOUT_MS); });
    try {
      return await Promise.race([navigator.serviceWorker.ready, timeout]);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/**
 * One desktop notification for everything the alert rules matched. A fixed tag makes a newer summary
 * replace the previous one instead of stacking up. It goes through the service worker where there is one:
 * Android Chrome has no Notification constructor ("Illegal constructor"), and public/sw.js handles the click.
 */
export async function notifyAlertMatches(matches: AlertMatch[]): Promise<void> {
  if (!notificationsSupported() || Notification.permission !== 'granted' || matches.length === 0) return;
  const { title, body, hash } = formatAlertNotification(matches);
  const options: NotificationOptions = { body, tag: TAG, icon: `${import.meta.env.BASE_URL}icon.svg`, data: { hash } };
  const registration = await workerRegistration();
  if (registration) {
    try {
      await registration.showNotification(title, options);
      return;
    } catch (err) {
      console.warn('Could not show the notification through the service worker:', err);
    }
  }
  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      window.location.hash = hash;
      notification.close();
    };
  } catch (err) {
    console.warn('Could not show the notification:', err);
  }
}

/** Opens the route a notification shown by the service worker points to, when it is clicked; returns the unsubscribe */
export function listenForNotificationClicks(): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => {};
  const worker = navigator.serviceWorker;
  const onMessage = (event: MessageEvent) => {
    const data = event.data as { type?: unknown; hash?: unknown } | null;
    if (data?.type === CLICK_MESSAGE && isAppHash(data.hash)) window.location.hash = data.hash;
  };
  worker.addEventListener('message', onMessage);
  return () => worker.removeEventListener('message', onMessage);
}
