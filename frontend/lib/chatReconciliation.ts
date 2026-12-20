import { logChatMetric } from '@/lib/chatTelemetry';

export type Msg = {
  id: string;
  client_id?: string;
  localOnly?: boolean;
  status?: string;
  text?: string;
  read_by?: string[];
  deleted_for?: string[];
  deleted_for_everyone?: boolean;
  is_deleted?: boolean;
  media_url?: string;
  media_path?: string;
  media_name?: string;
  reactions?: Record<string, string>;
  created_at?: { toDate?: () => Date } | null;
};

const STATUS_RANK: Record<string, number> = {
  failed: 0,
  pending: 1,
  uploading: 2,
  retrying: 3,
  sent: 4,
  delivered: 5,
  seen: 6,
};

function mergeMonotonicMsg(primary: Msg, secondary: Msg): Msg {
  const mergedReadBy = Array.from(new Set([...(secondary.read_by || []), ...(primary.read_by || [])]));
  const mergedDeletedFor = Array.from(new Set([...(secondary.deleted_for || []), ...(primary.deleted_for || [])]));
  const isDeleted = !!(primary.deleted_for_everyone || primary.is_deleted || secondary.deleted_for_everyone || secondary.is_deleted);
  const pRank = STATUS_RANK[primary.status || 'sent'] ?? 4;
  const sRank = STATUS_RANK[secondary.status || 'sent'] ?? 4;
  const status = pRank >= sRank ? primary.status : secondary.status;
  return {
    ...secondary,
    ...primary,
    read_by: mergedReadBy,
    deleted_for: mergedDeletedFor,
    deleted_for_everyone: isDeleted,
    is_deleted: isDeleted,
    ...(isDeleted
      ? { text: '🚫 This message was deleted', media_url: undefined, media_path: undefined, media_name: undefined }
      : (primary.media_path || secondary.media_path
          ? { media_path: primary.media_path || secondary.media_path }
          : {})),
    reactions: primary.reactions && Object.keys(primary.reactions).length > 0 ? primary.reactions : (secondary.reactions || {}),
    status,
  };
}

function ms(m: Msg): number {
  if (!m) return 0;
  try {
    const d = m.created_at?.toDate ? m.created_at.toDate() : null;
    if (d && !isNaN(d.getTime())) return d.getTime();
  } catch {
    // ignore
  }
  if (typeof (m as any).created_at_ms === 'number' && (m as any).created_at_ms > 0) {
    return (m as any).created_at_ms;
  }
  if (typeof (m as any).sent_at_ms === 'number' && (m as any).sent_at_ms > 0) {
    return (m as any).sent_at_ms;
  }
  if (m.localOnly || m.status === 'pending' || m.status === 'sending' || !m.created_at) {
    return Date.now();
  }
  return 0;
}

export function mergeServerAndLocal(server: Msg[], local: Msg[]): Msg[] {
  const localById = new Map<string, Msg>();
  for (const l of local) {
    localById.set(l.id, l);
  }
  const byId = new Map<string, Msg>();
  const byClient = new Map<string, Msg>();
  const out: Msg[] = [];
  for (const s of server) {
    const existingLocal = localById.get(s.id);
    const merged = existingLocal ? mergeMonotonicMsg(s, existingLocal) : s;
    byId.set(merged.id, merged);
    if (merged.client_id) byClient.set(merged.client_id, merged);
    out.push(merged);
  }
  for (const l of local) {
    if (byId.has(l.id)) continue;
    if (l.client_id && byClient.has(l.client_id)) {
      logChatMetric({ name: 'reconcile_conflict', ts: Date.now(), meta: { reason: 'client_id_replaced' } });
      continue;
    }
    if (l.localOnly && ms(l) + 10 * 60 * 1000 < Date.now()) continue; // stale local cleanup
    out.push(l);
  }
  out.sort((a, b) => ms(b) - ms(a));
  return out;
}

export function dedupeMessages(list: Msg[]): Msg[] {
  const seenId = new Set<string>();
  const seenClient = new Set<string>();
  const out: Msg[] = [];
  for (const m of list) {
    if (seenId.has(m.id)) {
      logChatMetric({ name: 'duplicate_suppressed', ts: Date.now(), meta: { reason: 'id' } });
      continue;
    }
    if (m.client_id && seenClient.has(m.client_id)) {
      logChatMetric({ name: 'duplicate_suppressed', ts: Date.now(), meta: { reason: 'client_id' } });
      continue;
    }
    seenId.add(m.id);
    if (m.client_id) seenClient.add(m.client_id);
    out.push(m);
  }
  return out;
}
