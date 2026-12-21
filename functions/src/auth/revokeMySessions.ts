/**
 * Revoke all Firebase Auth refresh tokens for the signed-in caller
 * so every other device/session is forced to re-authenticate.
 */
import { onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { auth, db } from "../config/admin";
import { requireAuthenticatedUser } from "./verifyAuth";

export const revokeMySessions = onCall(
  { region: "us-central1" },
  async (request) => {
    const caller = await requireAuthenticatedUser(request, { allowSuspended: true });
    await auth.revokeRefreshTokens(caller.uid);

    await db.collection("security_events").add({
      event: "user_revoked_all_sessions",
      severity: "low",
      uid: caller.uid,
      organization_id: caller.organization_id || "mslb-main",
      details: { action: "self_service_revoke_refresh_tokens" },
      created_at_ms: Date.now(),
      created_at: FieldValue.serverTimestamp(),
    }).catch(() => {});

    logger.info(`[revokeMySessions] Revoked refresh tokens for uid=${caller.uid}`);
    return { success: true, revokedAt: Date.now() };
  }
);
