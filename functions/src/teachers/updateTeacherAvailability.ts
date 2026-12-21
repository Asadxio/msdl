/**
 * Server-validated teacher office hours & auto-reply availability preferences.
 * Stored in `teacher_availability/{uid}` (readable by org members, writable strictly via RPC).
 */
import { onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { invalidArgumentError, permissionDeniedError } from "../shared/errors";

const ALLOWED_ROLES = new Set(["teacher", "assistant_teacher", "admin", "super_admin"]);

export interface UpdateTeacherAvailabilityPayload {
  enabled: boolean;
  start_minute: number;
  end_minute: number;
  timezone: string;
  days: number[];
  auto_reply_message?: string;
}

export const updateTeacherAvailability = onCall(
  { region: "us-central1" },
  async (request) => {
    const caller = await requireAuthenticatedUser(request);
    if (!caller.emailVerified || !ALLOWED_ROLES.has(caller.role)) {
      throw permissionDeniedError("Only verified teachers or admins can configure office hours.");
    }

    const data = (request.data || {}) as UpdateTeacherAvailabilityPayload;
    if (typeof data.enabled !== "boolean") {
      throw invalidArgumentError("enabled must be a boolean.");
    }
    if (
      typeof data.start_minute !== "number" ||
      !Number.isInteger(data.start_minute) ||
      data.start_minute < 0 ||
      data.start_minute > 1439
    ) {
      throw invalidArgumentError("start_minute must be an integer between 0 and 1439.");
    }
    if (
      typeof data.end_minute !== "number" ||
      !Number.isInteger(data.end_minute) ||
      data.end_minute < 0 ||
      data.end_minute > 1439
    ) {
      throw invalidArgumentError("end_minute must be an integer between 0 and 1439.");
    }
    const timezone = typeof data.timezone === "string" ? data.timezone.trim() : "";
    if (!timezone || timezone.length > 64) {
      throw invalidArgumentError("A valid IANA timezone is required.");
    }
    const rawDays = Array.isArray(data.days) ? data.days : [1, 2, 3, 4, 5, 6];
    const cleanDays = Array.from(
      new Set(rawDays.filter((d) => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6))
    ).sort();
    if (cleanDays.length === 0) {
      throw invalidArgumentError("Please select at least one available day.");
    }
    const autoReply = typeof data.auto_reply_message === "string"
      ? data.auto_reply_message.trim().slice(0, 300)
      : "";

    const orgId = caller.organization_id || "mslb-main";
    const docRef = db.collection("teacher_availability").doc(caller.uid);
    const payload = {
      uid: caller.uid,
      organization_id: orgId,
      enabled: data.enabled,
      start_minute: data.start_minute,
      end_minute: data.end_minute,
      timezone,
      days: cleanDays,
      auto_reply_message: autoReply,
      updated_at: FieldValue.serverTimestamp(),
      updated_at_ms: Date.now(),
    };
    await docRef.set(payload, { merge: true });

    logger.info(`[updateTeacherAvailability] Saved for uid=${caller.uid} enabled=${data.enabled}`);
    return { success: true, availability: payload };
  }
);
