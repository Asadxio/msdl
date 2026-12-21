export function isLikelyOffline(err: unknown): boolean {
  const message = String((err as any)?.message || '').toLowerCase();
  const code = String((err as any)?.code || '').toLowerCase();
  return (
    code.includes('network-request-failed')
    || message.includes('network request failed')
    || message.includes('failed to fetch')
    || message.includes('networkerror')
    || message.includes('timed out')
  );
}

export function normalizeFirebaseError(err: unknown, fallback: string): string {
  if (isLikelyOffline(err)) {
    return 'Connection is slow or unavailable. Please check your internet and try again.';
  }
  const code = String((err as any)?.code || '').toLowerCase();
  const message = String((err as any)?.message || '');
  const lowerMsg = message.toLowerCase();
  if (code.includes('permission-denied') || lowerMsg.includes('insufficient permissions')) {
    return 'Could not complete this request due to a server permission mismatch. Please update the app or contact Madrasa support.';
  }
  if (code.includes('resource-exhausted') || code.includes('too-many-requests')) {
    return 'Too many attempts right now. Please wait a minute and try again.';
  }
  if (code.includes('unavailable') || code.includes('deadline-exceeded')) {
    return 'The server is taking longer than expected. Please try again in a moment.';
  }
  if (code.includes('operation-not-allowed')) {
    return 'This sign-in method is currently unavailable. Please contact Madrasa support.';
  }
  return message || fallback;
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs = 15000, timeoutMessage = 'Request timed out'): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
    });
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
