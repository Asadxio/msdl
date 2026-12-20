/**
 * SUFFAH Server-Authoritative Custom Claims & Privileged Access Control
 *
 * Replaces client-side/email allowlists with Firebase Auth Custom Claims backed
 * by Firestore role state and MFA enforcement readiness.
 */
import { https, logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { auth, db } from "../config/admin";
import { collections } from "../shared/firestore";
import { requireAuthenticatedUser, requireSuperAdminUser } from "./verifyAuth";
import {
  failedPreconditionError,
  invalidArgumentError,
  notFoundError,
  permissionDeniedError,
} from "../shared/errors";
import type { UserRole } from "../shared/types";

const ALLOWED_CLAIM_ROLES: UserRole[] = [
  "student",
  "teacher",
  "assistant_teacher",
  "moderator",
  "admin",
  "super_admin",
];

export interface PrivilegedCustomClaims {
  role: UserRole;
  super_admin: boolean;
  org_id: string;
  claims_version: number;
}

export function buildPrivilegedCustomClaims(
  role: UserRole,
  organizationId: string
): PrivilegedCustomClaims {
  return {
    role,
    super_admin: role === "super_admin",
    org_id: organizationId || "mslb-main",
    claims_version: 2,
  };
}

export interface SyncUserClaimsPayload {
  targetUid: string;
  role: UserRole;
  organizationId?: string;
  reason?: string;
}

/**
 * Super-Admin callable to grant, update, or revoke Firebase Auth Custom Claims
 * and sync the corresponding Firestore role + audit trail.
 */
export const syncUserCustomClaims = https.onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<SyncUserClaimsPayload>) => {
    const actor = await requireSuperAdminUser(request);
    const targetUid = typeof request.data?.targetUid === "string" ? request.data.targetUid.trim() : "";
    const nextRole = typeof request.data?.role === "string" ? (request.data.role.trim() as UserRole) : ("" as UserRole);
    const requestedOrgId = typeof request.data?.organizationId === "string" ? request.data.organizationId.trim() : "";
    const reason = typeof request.data?.reason === "string" ? request.data.reason.trim().slice(0, 400) : "";

    if (!targetUid) {
      throw invalidArgumentError("targetUid is required.");
    }
    if (!ALLOWED_CLAIM_ROLES.includes(nextRole)) {
      throw invalidArgumentError(`Invalid role '${String(nextRole)}'.`);
    }

    let authUser;
    try {
      authUser = await auth.getUser(targetUid);
    } catch {
      throw notFoundError(`Firebase Auth account not found for uid '${targetUid}'.`);
    }

    if (
      (nextRole === "super_admin" || nextRole === "admin") &&
      !authUser.emailVerified
    ) {
      throw failedPreconditionError("Cannot grant privileged claims to an unverified email account.");
    }

    const userRef = collections.users().doc(targetUid);
    const userSnap = await userRef.get();
    const userData = userSnap.exists ? (userSnap.data() || {}) : {};
    const currentStatus = String(userData.status || "approved").trim().toLowerCase();

    if (
      nextRole === "super_admin" &&
      ["suspended", "deactivated", "rejected", "deleted"].includes(currentStatus)
    ) {
      throw failedPreconditionError("Cannot grant super_admin claims to an inactive or suspended account.");
    }

    // Protect against revoking the caller's own last super_admin role accidentally
    if (targetUid === actor.uid && nextRole !== "super_admin") {
      const otherSupers = await collections.users()
        .where("role", "==", "super_admin")
        .where("status", "in", ["approved", "active"])
        .limit(5)
        .get();
      const remaining = otherSupers.docs.filter((d) => d.id !== actor.uid);
      if (remaining.length === 0) {
        throw failedPreconditionError(
          "Cannot revoke the last remaining super_admin without an active backup super_admin."
        );
      }
    }

    const orgId =
      requestedOrgId ||
      (typeof userData.organization_id === "string" && userData.organization_id.trim()
        ? userData.organization_id.trim()
        : "mslb-main");

    const existingClaims = (authUser.customClaims || {}) as Record<string, unknown>;
    const mergedClaims = {
      ...existingClaims,
      ...buildPrivilegedCustomClaims(nextRole, orgId),
    };

    await auth.setCustomUserClaims(targetUid, mergedClaims);
    // Revoke refresh tokens when demoting from a privileged role so stale tokens expire quickly
    const prevRole = String(userData.role || existingClaims.role || "student");
    if ((prevRole === "super_admin" || prevRole === "admin") && nextRole !== prevRole) {
      await auth.revokeRefreshTokens(targetUid);
    }

    const now = FieldValue.serverTimestamp();
    await userRef.set(
      {
        role: nextRole,
        organization_id: orgId,
        claims_synced_at: now,
        claims_version: 2,
        updated_at: now,
      },
      { merge: true }
    );

    await Promise.all([
      db.collection("role_transition_audit_logs").add({
        actor: actor.uid,
        actor_role: actor.role,
        target_user: targetUid,
        previous_role: prevRole,
        new_role: nextRole,
        organization_id: orgId,
        reason: reason || "syncUserCustomClaims",
        source: "cloud_function:syncUserCustomClaims",
        timestamp: now,
      }),
      db.collection("admin_logs").add({
        action: "custom_claims_updated",
        actor_uid: actor.uid,
        target_uid: targetUid,
        previous_role: prevRole,
        new_role: nextRole,
        organization_id: orgId,
        reason,
        created_at: now,
      }),
    ]);

    logger.info(`[syncUserCustomClaims] Updated claims target=${targetUid.slice(0, 8)}*** role=${nextRole}`);
    return {
      success: true,
      targetUid,
      role: nextRole,
      super_admin: nextRole === "super_admin",
      organizationId: orgId,
    };
  }
);

/**
 * Self-service claim synchronization from authoritative Firestore users/{uid}.
 * Never accepts a role parameter from client; only reflects verified server Firestore state.
 */
export const refreshMyPrivilegedClaims = https.onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest) => {
    const caller = await requireAuthenticatedUser(request);
    if (!caller.emailVerified) {
      throw permissionDeniedError("Verified email is required before syncing custom claims.");
    }

    const userSnap = await collections.users().doc(caller.uid).get();
    if (!userSnap.exists) {
      throw notFoundError("User profile not found.");
    }
    const userData = userSnap.data()!;
    const status = String(userData.status || "pending").trim().toLowerCase();
    if (!["approved", "active"].includes(status)) {
      throw permissionDeniedError("Account must be approved and active to sync claims.");
    }

    const serverRole = String(userData.role || "student").trim() as UserRole;
    if (!ALLOWED_CLAIM_ROLES.includes(serverRole)) {
      throw failedPreconditionError("Account has unsupported role.");
    }

    const orgId =
      typeof userData.organization_id === "string" && userData.organization_id.trim()
        ? userData.organization_id.trim()
        : "mslb-main";

    const authUser = await auth.getUser(caller.uid);
    const existingClaims = (authUser.customClaims || {}) as Record<string, unknown>;
    const nextClaims = buildPrivilegedCustomClaims(serverRole, orgId);

    const alreadyMatching =
      existingClaims.role === nextClaims.role &&
      existingClaims.super_admin === nextClaims.super_admin &&
      existingClaims.org_id === nextClaims.org_id &&
      existingClaims.claims_version === nextClaims.claims_version;

    if (!alreadyMatching) {
      await auth.setCustomUserClaims(caller.uid, {
        ...existingClaims,
        ...nextClaims,
      });
      await userSnap.ref.set(
        {
          claims_synced_at: FieldValue.serverTimestamp(),
          claims_version: 2,
        },
        { merge: true }
      );
    }

    return {
      success: true,
      role: nextClaims.role,
      super_admin: nextClaims.super_admin,
      organizationId: orgId,
      updated: !alreadyMatching,
    };
  }
);
