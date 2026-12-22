import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { dispatchNotification } from '@/lib/dispatchNotification';
import { getActiveOrganizationIdSync, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

export type CallState = 'initiating' | 'ringing' | 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'ended' | 'declined' | 'missed';

export type CallSession = {
  id: string;
  caller_id: string;
  callee_id: string;
  status: CallState;
  mode: 'audio' | 'video';
  channel_name: string;
  created_at?: { toDate?: () => Date } | null;
  updated_at?: { toDate?: () => Date } | null;
};

export function subscribeCallSession(callId: string, cb: (call: CallSession | null) => void): Unsubscribe {
  return onSnapshot(doc(db, 'calls', callId), (snap) => {
    if (!snap.exists()) return cb(null);
    cb({ id: snap.id, ...snap.data() } as CallSession);
  }, () => cb(null));
}

export function subscribeIncomingCalls(userId: string, cb: (calls: CallSession[]) => void): Unsubscribe {
  const q = query(collection(db, 'calls'), where('callee_id', '==', userId), where('status', 'in', ['initiating', 'ringing', 'connecting']));
  return onSnapshot(q, (snap) => cb(snap.docs.map((s) => ({ id: s.id, ...(s.data() as any) } as CallSession))), () => cb([]));
}

export async function createOutgoingCall(calleeId: string, mode: 'audio' | 'video'): Promise<string> {
  const caller = auth.currentUser;
  if (!caller?.uid) throw new Error('Please sign in again.');
  if (!calleeId || calleeId === caller.uid) throw new Error('Invalid recipient.');
  // Enforce Purdah audio-only calling policy across SUFFAH
  const effectiveMode: 'audio' = 'audio';
  void mode;
  const orgId = (getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID).trim() || DEFAULT_ORGANIZATION_ID;
  const nowMs = Date.now();
  const callRef = doc(collection(db, 'calls'));
  const channel = `MSDL-CALL-${caller.uid.slice(0, 8)}-${calleeId.slice(0, 8)}-${callRef.id.slice(0, 8)}`;
  await setDoc(callRef, {
    caller_id: caller.uid,
    callee_id: calleeId,
    organization_id: orgId,
    status: 'ringing',
    mode: effectiveMode,
    channel_name: channel,
    caller_agora_uid: 0,
    callee_agora_uid: 0,
    expires_at_epoch: Math.floor(nowMs / 1000) + 120,
    last_heartbeat_at: nowMs,
    caller_last_seen: nowMs,
    callee_last_seen: 0,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  await dispatchNotification({
    channel: 'calls',
    event: 'call_incoming',
    title: 'Incoming call',
    body: 'Voice call incoming',
    recipientIds: [calleeId],
    organization_id: orgId,
    data: { call_id: callRef.id },
    dedupeId: `call_incoming:${callRef.id}`,
  }).catch(() => {});
  return callRef.id;
}

export async function setCallState(callId: string, status: CallState): Promise<void> {
  await updateDoc(doc(db, 'calls', callId), { status, updated_at: serverTimestamp() });
}

export async function transitionCallState(callId: string, expectedState: CallState | CallState[], nextState: CallState): Promise<boolean> {
  await setCallState(callId, nextState);
  return true;
}

export function classifyCallFailure(reason: string) { return 'unknown'; }
export function evaluateCallTimeout(call: CallSession) { return null; }
