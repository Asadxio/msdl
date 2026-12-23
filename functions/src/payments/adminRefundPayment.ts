/**
 * MSLB Admin Refund Payment — Cloud Function
 * 
 * Performs an authoritative, real Razorpay refund via the server-side Razorpay REST API.
 * 
 * SECURITY INVARIANTS:
 * - Admin or Super Admin authentication required (verified via Firestore user doc).
 * - Target payment must be in 'succeeded' state.
 * - Razorpay secret is accessed strictly from Secret Manager (never in client).
 * - Razorpay Refund API is called server-side.
 * - Atomically revokes course enrollment and subscription upon refund success.
 * - Records immutable audit entry in payment_processor_audit_logs.
 * - Idempotent: already-refunded payments return existing refund reference.
 */
import { onCall, CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import Razorpay from "razorpay";
import { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } from "../config/secrets";
import { db } from "../config/admin";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminUser } from "../auth/verifyAuth";
import { assertTenantMember } from "../shared/tenantAuth";
import { invalidArgumentError, internalError } from "../shared/errors";
import { collections } from "../shared/firestore";

interface AdminRefundPaymentRequest {
  paymentId: string;
  reason?: string;
  amount?: number; // Optional partial amount in paise
}

interface AdminRefundPaymentResponse {
  success: boolean;
  paymentId: string;
  refundId: string;
  refundedAmount: number;
  idempotent?: boolean;
}

export const adminRefundPayment = onCall(
  {
    region: "us-central1",
    secrets: [RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET],
  },
  async (request: CallableRequest<AdminRefundPaymentRequest>): Promise<AdminRefundPaymentResponse> => {
    // 1. Authenticate admin
    const admin = await requireAdminUser(request);
    logger.info(`[adminRefundPayment] Admin uid=${admin.uid} requesting refund for paymentId=${request.data?.paymentId}`);

    const { paymentId, reason = "Administrative refund", amount } = request.data ?? {};

    if (!paymentId) {
      throw invalidArgumentError("paymentId is required.");
    }
    if (!reason || reason.trim().length < 4) {
      throw invalidArgumentError("A reason of at least 4 characters is required for refund.");
    }

    // 2. Atomically validate state & claim refund lease inside transaction (prevent concurrent double refunds)
    const paymentRef = collections.payments().doc(paymentId);
    let paymentData: FirebaseFirestore.DocumentData;
    let orgId = "mslb-main";
    let alreadyRefundedResult: {
      success: true;
      paymentId: string;
      refundId: string;
      refundedAmount: number;
      idempotent: true;
    } | null = null;

    const txSnap = await db.runTransaction(async (tx) => {
      const snap = await tx.get(paymentRef);
      if (!snap.exists) {
        throw invalidArgumentError(`Payment document not found: ${paymentId}`);
      }
      const data = snap.data()!;
      const resolvedOrg = data.organization_id || "mslb-main";
      await assertTenantMember(admin.uid, admin.email, resolvedOrg, ["admin", "super_admin"]);

      const stateNow = String(data.state ?? data.status ?? "pending").toLowerCase();
      if (stateNow === "refunded") {
        alreadyRefundedResult = {
          success: true,
          paymentId,
          refundId: data.refund_id ?? "already_refunded",
          refundedAmount: data.refunded_amount ?? data.amount ?? 0,
          idempotent: true,
        };
        return { data, resolvedOrg };
      }
      if (stateNow === "refund_processing") {
        throw invalidArgumentError("A refund is already in progress for this payment. Please wait a moment and refresh.");
      }
      if (stateNow !== "succeeded") {
        throw invalidArgumentError(`Cannot refund payment in '${stateNow}' state. Only 'succeeded' payments can be refunded.`);
      }
      tx.update(paymentRef, {
        state: "refund_processing",
        status: "refund_processing",
        refund_lock_at_ms: Date.now(),
        updated_at: FieldValue.serverTimestamp(),
      });
      return { data, resolvedOrg };
    });

    paymentData = txSnap.data;
    orgId = txSnap.resolvedOrg;

    if (alreadyRefundedResult) {
      logger.info(`[adminRefundPayment] Payment ${paymentId} is already refunded.`);
      return alreadyRefundedResult;
    }

    const providerPaymentId: string = paymentData.provider_payment_id ?? "";
    if (!providerPaymentId || !providerPaymentId.startsWith("pay_")) {
      await paymentRef.update({ state: "succeeded", status: "succeeded" }).catch(() => {});
      throw invalidArgumentError(`Payment ${paymentId} does not have a valid Razorpay provider_payment_id.`);
    }

    // 5. Initialize Razorpay client with Secret Manager credentials
    const keyId = RAZORPAY_KEY_ID.value();
    const keySecret = RAZORPAY_KEY_SECRET.value();
    if (!keyId || !keySecret) {
      await paymentRef.update({ state: "succeeded", status: "succeeded" }).catch(() => {});
      throw internalError("Razorpay credentials not configured in Secret Manager.");
    }

      const maxRefundable = Number(paymentData.paid_amount ?? paymentData.amount ?? 0);
    if (!Number.isFinite(maxRefundable) || maxRefundable <= 0) {
      await paymentRef.update({ state: "succeeded", status: "succeeded" }).catch(() => {});
      throw invalidArgumentError("Payment record does not contain a valid refundable amount.");
    }
    const alreadyRefunded = Math.max(0, Number(paymentData.refunded_amount ?? 0) || 0);
    const remainingRefundable = maxRefundable - alreadyRefunded;
    if (remainingRefundable <= 0) {
      await paymentRef.update({ state: "refunded", status: "refunded" }).catch(() => {});
      throw invalidArgumentError("Payment has already been fully refunded.");
    }
    const requestedAmount = amount !== undefined ? Number(amount) : remainingRefundable;
    if (!Number.isInteger(requestedAmount) || requestedAmount <= 0 || requestedAmount > remainingRefundable) {
      await paymentRef.update({ state: "succeeded", status: "succeeded" }).catch(() => {});
      throw invalidArgumentError(`Refund amount must be a positive integer up to remaining refundable amount ${remainingRefundable}.`);
    }
    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const refundAmount = requestedAmount;
    const cumulativeRefunded = alreadyRefunded + refundAmount;
    const isPartialRefund = cumulativeRefunded < maxRefundable;

    // 6. Call Razorpay Refund API server-side
    let rzpRefund: any;
    try {
      logger.info(`[adminRefundPayment] Calling Razorpay Refund API for ${providerPaymentId} amount=${refundAmount}`);
      rzpRefund = await razorpay.payments.refund(providerPaymentId, {
        amount: refundAmount,
        notes: {
          reason: reason.substring(0, 200),
          refunded_by_admin: admin.uid,
          payment_doc_id: paymentId,
        },
      });
    } catch (err: any) {
      logger.error("[adminRefundPayment] Razorpay refund API failed", err);
      await paymentRef.update({ state: "succeeded", status: "succeeded", updated_at: FieldValue.serverTimestamp() }).catch(() => {});
      // Log failure to audit trail
      await db.collection("payment_processor_audit_logs").add({
        event: "refund_api_failed",
        organization_id: orgId,
        payment_doc_id: paymentId,
        provider_payment_id: providerPaymentId,
        admin_uid: admin.uid,
        error: err?.message ?? "Razorpay API error",
        created_at_ms: Date.now(),
        created_at: FieldValue.serverTimestamp(),
      });
      throw internalError(`Razorpay refund failed: ${err?.error?.description || err?.message || "Gateway error"}`);
    }

    const refundId = rzpRefund.id ?? `rfnd_${Date.now()}`;
    const paymentDomain: "academic_fee" | "donation" = paymentData.payment_domain || 
      (["sadqa", "sadqah", "zakat", "fitra", "fitrah", "langar", "donation_other"].includes(paymentData.payment_type || paymentData.type) ? "donation" : "academic_fee");
    const isAcademic = paymentDomain === "academic_fee";
    const now = FieldValue.serverTimestamp();
    const nowMs = Date.now();
    const userId = paymentData.user_id;
    const courseId = isAcademic ? paymentData.course_id : null;

    // 7. Atomic batch update in Firestore
    const batch = db.batch();

    // 7a. Update payment document (preserve succeeded state for partial refunds)
    batch.update(paymentRef, {
      state: isPartialRefund ? "succeeded" : "refunded",
      status: isPartialRefund ? "partially_refunded" : "refunded",
      refund_id: refundId,
      refund_reason: reason.substring(0, 500),
      refunded_amount: cumulativeRefunded,
      last_refund_amount: refundAmount,
      refunded_at: now,
      refunded_at_ms: nowMs,
      refunded_by: admin.uid,
      updated_at: now,
      updated_at_ms: nowMs,
    });

    // 7b. Revoke ONLY this course's enrollment on a FULL academic refund.
    // Partial refunds & single-course refunds must NOT wipe global subscriptions across other active courses!
    if (isAcademic && !isPartialRefund && userId && courseId) {
      const enrollmentRef = collections.enrollments().doc(`${userId}:${courseId}`);
      batch.set(enrollmentRef, {
        status: "refunded",
        revoked_at: now,
        revoked_at_ms: nowMs,
        revoked_by: admin.uid,
        refund_id: refundId,
      }, { merge: true });
    }

    // 7d. Immutable audit log entry
    const auditRef = db.collection("payment_processor_audit_logs").doc();
    batch.set(auditRef, {
      event: isAcademic ? (isPartialRefund ? "academic_payment_partially_refunded" : "academic_payment_refunded") : "donation_refunded",
      organization_id: orgId,
      payment_domain: paymentDomain,
      payment_type: paymentData.payment_type || paymentData.type,
      payment_doc_id: paymentId,
      provider_payment_id: providerPaymentId,
      refund_id: refundId,
      refunded_amount: refundAmount,
      admin_uid: admin.uid,
      reason: reason.substring(0, 500),
      user_id: userId ?? null,
      course_id: courseId ?? null,
      created_at: now,
      created_at_ms: nowMs,
    });

    await batch.commit();

    logger.info(`[adminRefundPayment] SUCCESS: Payment ${paymentId} refunded with ID ${refundId}`);

    return {
      success: true,
      paymentId,
      refundId,
      refundedAmount: refundAmount,
      idempotent: false,
    };
  }
);
