export function isDonationPayment(item: {
  payment_domain?: string;
  payment_type?: string;
  type?: string;
}): boolean {
  if (item.payment_domain === 'donation') return true;
  if (item.payment_domain === 'academic_fee') return false;
  const typeStr = String(item.payment_type || item.type || '').toLowerCase();
  return ['sadqa', 'sadqah', 'zakat', 'fitra', 'fitrah', 'langar', 'donation_other'].includes(typeStr);
}

export function normalizePaymentAmountInr(item: {
  amount?: number;
  amount_rupees?: number;
  amount_unit?: string;
  provider?: string;
  source?: string;
  provider_order_id?: string;
}): number {
  if (typeof item.amount_rupees === 'number' && Number.isFinite(item.amount_rupees)) {
    return item.amount_rupees;
  }
  const raw = Number(item.amount || 0);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (item.amount_unit === 'paise') return raw / 100;
  if (item.amount_unit === 'inr' || item.amount_unit === 'rupees') return raw;
  if (
    (item.provider === 'razorpay' || item.source === 'direct_upi_intent' || Boolean(item.provider_order_id)) &&
    raw >= 100 &&
    raw % 100 === 0
  ) {
    return raw / 100;
  }
  return raw > 10000 ? raw / 100 : raw;
}

export function formatMonthlyDueDateLabel(referenceDate = new Date(), dueDay?: number | null): string {
  const safeDay =
    typeof dueDay === 'number' && Number.isInteger(dueDay) && dueDay >= 1 && dueDay <= 28
      ? dueDay
      : 5;
  const dueDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), safeDay);
  return dueDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Extracts a clean 12-digit numeric UTR (or alphanumeric UPI ref) from pasted receipt/SMS text.
 */
export function extractUtrFromClipboardText(raw: string): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  // Prefer exact 12-digit UPI UTR numbers commonly found in GPay/PhonePe/Paytm/Bank SMS
  const twelveDigitMatch = text.match(/\b(\d{12})\b/);
  if (twelveDigitMatch) return twelveDigitMatch[1];
  // Fallback to alphanumeric ref token >= 6 chars matching Firestore rule ^[a-zA-Z0-9_./#-]+$
  const cleaned = text.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_./#-]/g, '');
  return cleaned.slice(0, 30);
}
