import type { DispatchNotificationInput, NotificationPayload } from '@/lib/notificationTypes';

export function buildNotificationRoute(input: Pick<DispatchNotificationInput, 'route' | 'data'>): string {
  if (input.route?.pathname) {
    let resolvedPath = input.route.pathname;
    const remainingParams: Record<string, string> = {};
    if (input.route.params) {
      for (const [k, v] of Object.entries(input.route.params)) {
        const placeholder = `[${k}]`;
        if (resolvedPath.includes(placeholder)) {
          resolvedPath = resolvedPath.replace(placeholder, encodeURIComponent(String(v)));
        } else {
          remainingParams[k] = String(v);
        }
      }
    }
    const q = new URLSearchParams(remainingParams).toString();
    return q ? `${resolvedPath}?${q}` : resolvedPath;
  }
  const d = input.data || {};
  const callId = String(d.call_id || '').trim();
  if (callId) return `/call/${callId}`;
  const chatId = String(d.chat_id || '').trim();
  if (chatId) return `/chat/${chatId}`;
  const classId = String(d.live_class_id || '').trim();
  if (classId) return `/live-class/${classId}`;
  return '/notifications';
}

export function buildNotificationPayload(input: DispatchNotificationInput, dedupeId: string): NotificationPayload {
  const route = buildNotificationRoute(input);
  return {
    type: input.event,
    route,
    version: 1,
    push_dedupe_id: dedupeId,
    ts: Date.now(),
    ...(input.data || {} as Record<string, string | number | boolean>),
  } as NotificationPayload;
}
