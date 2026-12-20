import { ENV } from '@/config/environments';
import { auth } from '@/lib/firebase';
import { maskUid, redactSensitiveText } from '@/lib/logSanitizer';

type FirestoreDebugContext = {
  collection: string;
  operation: 'listen' | 'get' | 'add' | 'set' | 'update' | 'delete' | 'count';
  path?: string;
  query?: string;
  role?: string | null;
  status?: string | null;
};

function getErrorCode(error: unknown): string {
  const maybe = error as { code?: unknown } | undefined;
  return typeof maybe?.code === 'string' ? maybe.code : 'unknown';
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return redactSensitiveText(error.message);
  const maybe = error as { message?: unknown } | undefined;
  return typeof maybe?.message === 'string' ? redactSensitiveText(maybe.message) : 'Unknown Firestore error';
}

export function logFirestoreFailure(context: FirestoreDebugContext, error: unknown): void {
  const isProd = ENV === 'production';
  const uid = auth.currentUser?.uid ? (isProd ? maskUid(auth.currentUser.uid) : auth.currentUser.uid) : null;
  const payload = {
    collection: context.collection,
    operation: context.operation,
    path: redactSensitiveText(context.path || ''),
    query: redactSensitiveText(context.query || ''),
    uid,
    role: context.role || null,
    status: context.status || null,
    errorCode: getErrorCode(error),
    errorMessage: getErrorMessage(error),
  };
  if (isProd) {
    console.warn('[FirestoreDebug]', payload);
  } else {
    console.log('[FirestoreDebug]', payload);
  }
}
