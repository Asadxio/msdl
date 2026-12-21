/**
 * Global platform configuration & emergency feature flags.
 * Strictly restricted to verified Super Admins (Custom Claims + active role).
 */
import { onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config/admin";
import { requireSuperAdminUser } from "../auth/verifyAuth";
import { invalidArgumentError } from "../shared/errors";

export interface UpdatePlatformConfigPayload {
  maintenance_enabled?: boolean;
  maintenance_message?: string;
  signups_enabled?: boolean;
  ai_enabled?: boolean;
}

export const updatePlatformConfig = onCall(
  { region: "us-central1" },
  async (request) => {
    const actor = await requireSuperAdminUser(request);
    const data = (request.data || {}) as UpdatePlatformConfigPayload;

    const patch: Record<string, unknown> = {
      updated_at: FieldValue.serverTimestamp(),
      updated_at_ms: Date.now(),
    };

    if (data.maintenance_enabled !== undefined) {
      if (typeof data.maintenance_enabled !== "boolean") {
        throw invalidArgumentError("maintenance_enabled must be a boolean.");
      }
      patch.maintenance_enabled = data.maintenance_enabled;
    }

    if (data.maintenance_message !== undefined) {
      if (typeof data.maintenance_message !== "string" || data.maintenance_message.length > 400) {
        throw invalidArgumentError("maintenance_message must be a string up to 400 characters.");
      }
      patch.maintenance_message = data.maintenance_message.trim();
    }

    if (data.signups_enabled !== undefined) {
      if (typeof data.signups_enabled !== "boolean") {
        throw invalidArgumentError("signups_enabled must be a boolean.");
      }
      patch.signups_enabled = data.signups_enabled;
    }

    if (data.ai_enabled !== undefined) {
      if (typeof data.ai_enabled !== "boolean") {
        throw invalidArgumentError("ai_enabled must be a boolean.");
      }
      patch.ai_enabled = data.ai_enabled;
    }

    const docRef = db.collection("platform_config").doc("global");
    await docRef.set(patch, { merge: true });

    await db.collection("role_transition_audit_logs").add({
      action: "platform_config_updated",
      actor_uid: actor.uid,
      organization_id: actor.organization_id || "mslb-main",
      fields: Object.keys(patch).filter((k) => k !== "updated_at" && k !== "updated_by"),
      created_at: FieldValue.serverTimestamp(),
    }).catch(() => {});

    const updatedSnap = await docRef.get();
    logger.info(`[updatePlatformConfig] Updated by uid=${actor.uid}`);
    return {
      success: true,
      config: updatedSnap.data() || patch,
    };
  }
);
