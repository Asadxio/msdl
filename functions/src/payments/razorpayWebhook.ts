/**
 * MSLB Razorpay Webhook — Cloud Function
 * 
 * Receives Razorpay payment events and finalizes payments.
 * 
 * SECURITY MODEL:
 * - Public HTTP endpoint (no Firebase Auth — Razorpay calls this)
 * - Security via HMAC-SHA256 signature verification against RAZORPAY_KEY_SECRET
 * - Constant-time comparison to prevent timing attacks
 * - Replay protection via payment_gateway_events deduplication
 * - Idempotent: duplicate events are safely ignored
 * 
 * CRITICAL: DO NOT add x-webhook-timestamp validation.
 * Razorpay does not send this header. Only x-razorpay-signature is used.
 * 
 * DEPLOYMENT: This function URL must be configured in Razorpay Dashboard
 * ONLY after Stage C test verification is complete.
 */
import { onRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import * as crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config/admin";
import { RAZORPAY_KEY_SECRET } from "../config/secrets";
import { collections } from "../shared/firestore";
import { deliverPushNotificationInternal } from "../notifications/sendNotification";

// Supported Razorpay webhook events (captured/paid only — never grant access on uncaptured payment.authorized)
const SUPPORTED_EVENTS = [
  "payment.captured",
  "order.paid",
];

export const razorpayWebhook = onRequest(
  {
    region: "us-central1",
    secrets: [RAZORPAY_KEY_SECRET],
    invoker: "public",
    // Raw body must be available for HMAC verification
    // Firebase Functions v2 provides req.rawBody as Buffer
  },
  async (req, res) => {
    // 1. Only accept POST
    if (req.method !== "POST") {
      res.status(405).send("Method Not Allowed");
      return;
    }

    // 2. Extract raw body for HMAC verification
    // Firebase Functions v2 provides req.rawBody
    const rawBody: Buffer | undefined = (req as any).rawBody;
    if (!rawBody || rawBody.length === 0) {
      logger.warn("[razorpayWebhook] Missing raw body");
      res.status(400).send("Bad Request: empty body");
      return;
    }

    // 3. Extract Razorpay signature header
    const receivedSignature = req.headers["x-razorpay-signature"];
    if (!receivedSignature || typeof receivedSignature !== "string") {
      logger.warn("[razorpayWebhook] Missing x-razorpay-signature header");
      res.status(401).send("Unauthorized: missing signature");
      return;
    }

    // 4. HMAC-SHA256 verification using dedicated RAZORPAY_WEBHOOK_SECRET when configured.
    // Falls back to RAZORPAY_KEY_SECRET ONLY while the owner completes Secret Manager rollout
    // so live webhooks are not disrupted during transition.
    const dedicatedWebhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
    const webhookSecret = dedicatedWebhookSecret || RAZORPAY_KEY_SECRET.value();
    if (!dedicatedWebhookSecret) {
      logger.warn("[razorpayWebhook] RAZORPAY_WEBHOOK_SECRET env var not set; falling back to RAZORPAY_KEY_SECRET.");
    }
    if (!webhookSecret) {
      logger.error("[razorpayWebhook] Webhook secret not configured");
      res.status(500).send("Internal configuration error");
      return;
    }

    const expectedSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    // Constant-time comparison to prevent timing attacks
    const expBuf = Buffer.from(expectedSignature, "hex");
    let signaturesMatch = false;
    try {
      const recBuf = Buffer.from(receivedSignature, "hex");
      if (expBuf.length === recBuf.length) {
        signaturesMatch = crypto.timingSafeEqual(expBuf, recBuf);
      }
    } catch {
      signaturesMatch = false;
    }

    if (!signaturesMatch) {
      logger.warn("[razorpayWebhook] Signature verification FAILED");
      res.status(401).send("Unauthorized: invalid signature");
      return;
    }

    logger.info("[razorpayWebhook] Signature verified ✓");

    // 5. Parse payload
    let payload: any;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch (err) {
      logger.error("[razorpayWebhook] JSON parse failed", err);
      res.status(400).send("Bad Request: invalid JSON");
      return;
    }

    const eventId: string = payload?.id ?? payload?.event_id ?? "";
    const eventType: string = payload?.event ?? "";

    // 6. Validate event type
    if (!SUPPORTED_EVENTS.includes(eventType)) {
      logger.info(`[razorpayWebhook] Unsupported event type=${eventType}, acknowledging`);
      res.status(200).send("OK"); // Acknowledge but don't process
      return;
    }

    // 7. Atomic replay/duplicate protection via payment_gateway_events transaction
    if (eventId) {
      const dedupeRef = db.collection("payment_gateway_events").doc(eventId);
      const isDuplicate = await db.runTransaction(async (tx) => {
        const existing = await tx.get(dedupeRef);
        if (existing.exists) {
          const st = String(existing.data()?.status || "").toLowerCase();
          // Allow retry only if a prior attempt explicitly failed
          if (st !== "failed") {
            return true;
          }
        }
        tx.set(dedupeRef, {
          event_id: eventId,
          event_type: eventType,
          received_at_ms: Date.now(),
          received_at: FieldValue.serverTimestamp(),
          status: "processing",
        }, { merge: true });
        return false;
      });
      if (isDuplicate) {
        logger.info(`[razorpayWebhook] Duplicate event id=${eventId}, acknowledging safely`);
        await db.collection("payment_processor_audit_logs").add({
          event: "webhook_duplicate",
          event_id: eventId,
          event_type: eventType,
          received_at_ms: Date.now(),
          received_at: FieldValue.serverTimestamp(),
        }).catch(() => {});
        res.status(200).send("OK");
        return;
      }
    }

    // 8. Route to payment finalizer
    try {
      await finalizePayment(payload, eventType, eventId);
      
      // Mark event as completed
      if (eventId) {
        await db.collection("payment_gateway_events").doc(eventId).update({
          status: "completed",
          completed_at_ms: Date.now(),
          completed_at: FieldValue.serverTimestamp(),
        });
      }

      res.status(200).send("OK");
    } catch (err: any) {
      logger.error("[razorpayWebhook] Finalization failed", err);
      
      // Mark event as failed
      if (eventId) {
        await db.collection("payment_gateway_events").doc(eventId).update({
          status: "failed",
          error: err?.message ?? "unknown",
          failed_at_ms: Date.now(),
        }).catch(() => {});
      }

      // Return 500 so Razorpay retries transient failures (failed event doc is eligible for retry above)
      res.status(500).send("Webhook finalization error");
    }
  }
);

/**
 * Payment finalizer — ports the semantics of payment_finalizer.py to TypeScript.
 * 
 * Handles:
 * - payment.captured: payment successfully captured
 * - payment.authorized: payment authorized (may need capture)
 * - order.paid: order fully paid
 */
async function finalizePayment(payload: any, eventType: string, eventId: string): Promise<void> {
  // Extract payment data from Razorpay payload
  const payment = payload?.payload?.payment?.entity ?? payload?.payload?.order?.entity ?? {};
  const order = payload?.payload?.order?.entity ?? {};

  const razorpayPaymentId: string = payment?.id ?? "";
  const razorpayOrderId: string = payment?.order_id ?? order?.id ?? "";
  const paidAmount: number = payment?.amount ?? order?.amount_paid ?? 0;
  const currency: string = payment?.currency ?? order?.currency ?? "INR";

  if (!razorpayOrderId) {
    logger.warn("[finalizePayment] No order ID in payload — cannot finalize");
    return;
  }

  logger.info(`[finalizePayment] Processing orderId=${razorpayOrderId} paymentId=${razorpayPaymentId}`);

  // 1. Find the corresponding payment document in Firestore
  const paymentsQuery = await collections.payments()
    .where("provider_order_id", "==", razorpayOrderId)
    .limit(1)
    .get();

  if (paymentsQuery.empty) {
    logger.warn(`[finalizePayment] No payment document found for orderId=${razorpayOrderId}`);
    // Still log to audit
    await db.collection("payment_processor_audit_logs").add({
      event: "finalization_no_payment_found",
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      event_id: eventId,
      event_type: eventType,
      created_at_ms: Date.now(),
      created_at: FieldValue.serverTimestamp(),
    });
    return;
  }

  const paymentDoc = paymentsQuery.docs[0];
  const paymentData = paymentDoc.data();
  const paymentDocId = paymentDoc.id;

  // 2. Idempotency & terminal-state check — never reactivate refunded/rejected/cancelled payments
  const currentState = String(paymentData.state || paymentData.status || "").toLowerCase();
  if (currentState === "succeeded") {
    logger.info(`[finalizePayment] Payment already succeeded id=${paymentDocId} — skipping`);
    return;
  }
  if (["refunded", "rejected", "cancelled", "canceled"].includes(currentState)) {
    logger.warn(`[finalizePayment] Ignoring webhook for terminal payment id=${paymentDocId} state=${currentState}`);
    return;
  }

  const userId: string = paymentData.user_id;
  const paymentDomain: "academic_fee" | "donation" = paymentData.payment_domain || 
    (["sadqa", "sadqah", "zakat", "fitra", "fitrah", "langar", "donation_other"].includes(paymentData.payment_type || paymentData.type) ? "donation" : "academic_fee");
  const isAcademic = paymentDomain === "academic_fee";
  const courseId: string | null = isAcademic ? (paymentData.course_id ?? null) : null;
  const orgId: string = paymentData.organization_id || "mslb-main";

  if (!userId) {
    logger.error(`[finalizePayment] Payment has no user_id — cannot finalize id=${paymentDocId}`);
    return;
  }

  // 2b. Strict amount and currency consistency validation (reject zero/missing paidAmount)
  if (paymentData.amount && (paidAmount <= 0 || paidAmount !== paymentData.amount)) {
    logger.error(`[finalizePayment] Amount mismatch! Expected: ${paymentData.amount}, Received: ${paidAmount}`);
    await db.collection("payment_processor_audit_logs").add({
      event: "finalization_amount_mismatch",
      organization_id: orgId,
      payment_doc_id: paymentDocId,
      expected_amount: paymentData.amount,
      received_amount: paidAmount,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      event_id: eventId,
      created_at_ms: Date.now(),
      created_at: FieldValue.serverTimestamp(),
    });
    return;
  }

  if (currency && paymentData.currency && currency !== paymentData.currency) {
    logger.error(`[finalizePayment] Currency mismatch! Expected: ${paymentData.currency}, Received: ${currency}`);
    return;
  }

  // 3. Run finalization in a Firestore batch for atomicity
  const batch = db.batch();
  const now = FieldValue.serverTimestamp();
  const nowMs = Date.now();

  // 3a. Update payment document to succeeded
  batch.update(paymentDoc.ref, {
    state: "succeeded",
    status: "succeeded",
    provider_payment_id: razorpayPaymentId,
    paid_amount: paidAmount,
    paid_currency: currency,
    payment_domain: paymentDomain,
    organization_id: orgId,
    finalized_at: now,
    finalized_at_ms: nowMs,
    finalized_by: "razorpay_webhook_v2",
  });

  // 3b. Create enrollment ONLY IF academic fee and courseId present
  // A donation MUST NEVER grant an enrollment or activate a course subscription!
  if (isAcademic && courseId) {
    const enrollmentId = `${userId}:${courseId}`;
    const enrollmentRef = collections.enrollments().doc(enrollmentId);
    batch.set(enrollmentRef, {
      user_id: userId,
      course_id: courseId,
      organization_id: orgId,
      payment_id: paymentDocId,
      provider_order_id: razorpayOrderId,
      provider_payment_id: razorpayPaymentId,
      created_at: now,
      updated_at: now,
      enrolled_at_ms: nowMs,
      status: "active",
      source: "payment",
    }, { merge: true });

    // 3c. Create/update subscription for academic student
    const subscriptionRef = collections.subscriptions().doc(userId);
    batch.set(subscriptionRef, {
      user_id: userId,
      organization_id: orgId,
      status: "active",
      last_payment_id: paymentDocId,
      provider_order_id: razorpayOrderId,
      provider_payment_id: razorpayPaymentId,
      updated_at: now,
      activated_at_ms: nowMs,
      source: "razorpay_webhook_v2",
    }, { merge: true });
  }

  // 3d. Write audit log
  const auditRef = db.collection("payment_processor_audit_logs").doc();
  batch.set(auditRef, {
    event: isAcademic ? "academic_payment_finalized" : "donation_finalized",
    payment_domain: paymentDomain,
    payment_type: paymentData.payment_type || paymentData.type,
    payment_doc_id: paymentDocId,
    organization_id: orgId,
    user_id: userId,
    course_id: courseId,
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: razorpayPaymentId,
    paid_amount: paidAmount,
    event_id: eventId,
    event_type: eventType,
    finalized_at: now,
    finalized_at_ms: nowMs,
    source: "razorpay_webhook_v2",
  });

  // 4. Commit atomically
  await batch.commit();

  logger.info(`[finalizePayment] SUCCESS userId=${userId} paymentId=${paymentDocId} orderId=${razorpayOrderId} domain=${paymentDomain}`);

  // 5. Send automated confirmation notification (Native FCM Push + In-App Record)
  try {
    const notifTitle = isAcademic
      ? "🎓 Fee Payment Successful — Enrollment Activated"
      : "🤲 JazakAllah Khair for Your Donation";
    const amountRupees = Math.round(paidAmount / 100);
    const notifBody = isAcademic
      ? `Mubarak! Your payment of ₹${amountRupees} has been received and your course admission is active.`
      : `Your contribution of ₹${amountRupees} (${paymentData.payment_type || "Donation"}) has been received. May Allah reward you.`;
    const notifRoute = isAcademic && courseId ? `/course/${courseId}` : "/payment-history";
    const dedupeId = `payment_notif_${paymentDocId}_${userId}`;

    await deliverPushNotificationInternal({
      recipientUids: [userId],
      title: notifTitle,
      body: notifBody,
      channelId: "announcements",
      organizationId: orgId,
      sentByUid: "system",
      dedupeId,
      data: {
        type: "payment_success",
        payment_id: paymentDocId,
        payment_domain: paymentDomain,
        route: notifRoute,
        ...(courseId ? { course_id: courseId } : {}),
      },
    }).catch((pushErr) => logger.warn("[finalizePayment] Push dispatch non-fatal error:", pushErr));

    await collections.notifications().add({
      user_id: userId,
      recipient_id: userId,
      actor_id: "system",
      channel: "announcements",
      event: isAcademic ? "payment_success" : "donation_success",
      title: notifTitle,
      body: notifBody,
      message: notifBody,
      route: notifRoute,
      read: { [userId]: false },
      data: {
        payment_id: paymentDocId,
        payment_domain: paymentDomain,
        route: notifRoute,
        ...(courseId ? { course_id: courseId } : {}),
      },
      created_at: FieldValue.serverTimestamp(),
      created_at_ms: Date.now(),
      dedupe_id: dedupeId,
      organization_id: orgId,
    }).catch(() => {});
  } catch (notifErr) {
    logger.warn("[finalizePayment] Error writing notification record:", notifErr);
  }
}
