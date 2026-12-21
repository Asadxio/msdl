/**
 * Safe self-service profile editor for approved users.
 * Enforces allowlisted fields, name cooldown (30 days), anti-impersonation filter,
 * and atomic sync to public_profiles/{uid}.
 */
import { onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { invalidArgumentError, failedPreconditionError } from "../shared/errors";

const BLOCKED_NAME_REGEX = /(admin|moderator|principal|ustaadha|ustadha|founder|system)/i;
const NAME_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

export interface UpdateMyProfilePayload {
  name?: string;
  phone?: string;
  photo_url?: string;
  whatsapp_consent?: boolean;
}

export const updateMyProfile = onCall(
  { region: "us-central1" },
  async (request) => {
    const caller = await requireAuthenticatedUser(request);
    const data = (request.data || {}) as UpdateMyProfilePayload;

    const userRef = db.collection("users").doc(caller.uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) {
      throw failedPreconditionError("User profile not found.");
    }
    const existing = userSnap.data() || {};

    const userPatch: Record<string, unknown> = {
      updated_at: FieldValue.serverTimestamp(),
    };
    const publicPatch: Record<string, unknown> = {
      uid: caller.uid,
      updated_at: FieldValue.serverTimestamp(),
    };

    if (data.name !== undefined) {
      if (typeof data.name !== "string") {
        throw invalidArgumentError("Name must be a string.");
      }
      const trimmedName = data.name.trim();
      const currentName = String(existing.name || "").trim();
      if (trimmedName !== currentName) {
        if (trimmedName.length < 3 || trimmedName.length > 40) {
          throw invalidArgumentError("Name must be between 3 and 40 characters.");
        }
        if (/\d/.test(trimmedName)) {
          throw invalidArgumentError("Name cannot contain numbers.");
        }
        if (BLOCKED_NAME_REGEX.test(trimmedName)) {
          throw invalidArgumentError("This name contains a reserved title word.");
        }
        const prevUpdated = existing.name_updated_at;
        if (prevUpdated instanceof Timestamp) {
          const elapsed = Date.now() - prevUpdated.toMillis();
          if (elapsed < NAME_COOLDOWN_MS) {
            const daysLeft = Math.ceil((NAME_COOLDOWN_MS - elapsed) / (24 * 60 * 60 * 1000));
            throw failedPreconditionError(
              `Display name can be changed once every 30 days. Please try again in ${daysLeft} day(s).`
            );
          }
        }
        userPatch.name = trimmedName;
        userPatch.name_updated_at = FieldValue.serverTimestamp();
        publicPatch.name = trimmedName;
      }
    }

    if (data.phone !== undefined) {
      if (typeof data.phone !== "string") {
        throw invalidArgumentError("Phone must be a string.");
      }
      const cleanPhone = data.phone.trim();
      if (cleanPhone.length > 30) {
        throw invalidArgumentError("Phone number is too long.");
      }
      if (cleanPhone.length > 0 && !/^[+\d][\d\s\-()]{6,29}$/.test(cleanPhone)) {
        throw invalidArgumentError("Please enter a valid mobile number.");
      }
      userPatch.phone = cleanPhone;
    }

    if (data.photo_url !== undefined) {
      if (typeof data.photo_url !== "string" || data.photo_url.length > 500) {
        throw invalidArgumentError("Invalid photo URL.");
      }
      const cleanPhoto = data.photo_url.trim();
      if (cleanPhoto.length > 0 && !cleanPhoto.startsWith("https://")) {
        throw invalidArgumentError("Photo URL must use HTTPS.");
      }
      userPatch.photo_url = cleanPhoto;
      publicPatch.photo_url = cleanPhoto;
    }

    if (data.whatsapp_consent !== undefined) {
      if (typeof data.whatsapp_consent !== "boolean") {
        throw invalidArgumentError("whatsapp_consent must be a boolean.");
      }
      userPatch.whatsapp_consent = data.whatsapp_consent;
      userPatch.whatsapp_consent_at = FieldValue.serverTimestamp();
    }

    const batch = db.batch();
    batch.update(userRef, userPatch);
    if (Object.keys(publicPatch).length > 2) {
      const publicRef = db.collection("public_profiles").doc(caller.uid);
      batch.set(publicRef, {
        ...publicPatch,
        organization_id: String(existing.organization_id || caller.organization_id || "mslb-main"),
      }, { merge: true });
    }
    await batch.commit();

    logger.info(`[updateMyProfile] Updated uid=${caller.uid} keys=${Object.keys(userPatch).join(",")}`);
    return { success: true };
  }
);
