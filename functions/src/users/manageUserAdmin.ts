/**
 * SUFFAH Server-Authoritative User Management & Moderation Cloud Functions
 *
 * Moves privileged user status, role, approval, suspension, and moderation updates
 * from direct client Firestore writes to authenticated Admin SDK Cloud Functions.
 * Preserves existing Firestore rules for defense-in-depth and student self-profile edits.
 */
import { https, logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { auth, db } from "../config/admin";
import { collections } from "../shared/firestore";
import {
  requireAdminUser,
  requireAuthenticatedUser,
  type VerifiedUser,
} from "../auth/verifyAuth";
import { buildPrivilegedCustomClaims } from "../auth/customClaims";
import {
  assertTenantMember,
  type TenantAuthContext,
  type TenantRole,
} from "../shared/tenantAuth";
import {
  failedPreconditionError,
  invalidArgumentError,
  notFoundError,
  permissionDeniedError,
} from "../shared/errors";
import type { UserRole } from "../shared/types";

const ALLOWED_ROLES: readonly UserRole[] = [
  "student",
  "teacher",
  "assistant_teacher",
  "moderator",
  "admin",
  "super_admin",
];

const ALLOWED_STATUSES = [
  "pending",
  "approved",
  "active",
  "rejected",
  "deactivated",
  "suspended",
] as const;

type AllowedStatus = (typeof ALLOWED_STATUSES)[number];

const ALLOWED_MODERATION_ACTIONS = [
  "warn_user",
  "mute_user",
  "suspend_user",
  "temporary_ban",
  "permanent_ban",
  "temporary_suspension",
  "permanent_suspension",
  "shadow_restriction",
  "remove_content",
  "escalate_to_admin",
  "dismiss_report",
] as const;

type AllowedModerationAction = (typeof ALLOWED_MODERATION_ACTIONS)[number];

const HARD_SUSPENSION_ACTIONS = new Set<string>([
  "suspend_user",
  "permanent_ban",
  "permanent_suspension",
]);

const MODERATOR_FORBIDDEN_ACTIONS = new Set<string>([
  "suspend_user",
  "permanent_ban",
  "permanent_suspension",
]);

const USER_MODERATION_FIELD_ACTIONS = new Set<string>([
  "warn_user",
  "mute_user",
  "suspend_user",
  "temporary_ban",
  "permanent_ban",
  "temporary_suspension",
  "permanent_suspension",
  "shadow_restriction",
]);

const ALLOWED_ADMIN_UPDATE_PAYLOAD_KEYS = new Set<string>([
  "targetUid",
  "status",
  "role",
  "name",
  "teacher_id",
  "teacherId",
  "photo_url",
  "organization_id",
  "organizationId",
  "reason",
  "source",
]);

function normalizeOrgId(value: unknown, fallback = "mslb-main"): string {
  const clean = typeof value === "string" ? value.trim() : "";
  return clean || fallback;
}

function isApprovedLikeStatus(status: string): boolean {
  return status === "approved" || status === "active";
}

function isInactiveOrSuspendedStatus(status: string): boolean {
  return ["suspended", "deactivated", "rejected", "deleted"].includes(status);
}

function isValidPhotoUrl(url: string): boolean {
  if (url === "") return true;
  return url.length <= 500 && url.startsWith("https://");
}

async function isSuperAdminMfaPolicyRequired(): Promise<boolean> {
  try {
    const snap = await db.collection("app_settings").doc("security_policy").get();
    return snap.exists && snap.data()?.enforce_super_admin_mfa === true;
  } catch {
    return false;
  }
}

async function assertSuperAdminPrivilege(actor: VerifiedUser): Promise<void> {
  if (!actor.emailVerified || actor.role !== "super_admin") {
    throw permissionDeniedError("Verified super_admin authority is required for this operation.");
  }
  const enforceMfa = await isSuperAdminMfaPolicyRequired();
  if (enforceMfa && !actor.mfaVerified) {
    throw permissionDeniedError("Multi-factor authentication (MFA) is required for super-admin operations.");
  }
}

async function safeSyncPrivilegedAuthState(
  targetUid: string,
  prevRole: UserRole,
  nextRole: UserRole,
  nextStatus: string,
  orgId: string
): Promise<void> {
  const roleInvolvesPrivilege =
    prevRole === "admin" ||
    prevRole === "super_admin" ||
    nextRole === "admin" ||
    nextRole === "super_admin";
  const isNowSuspended = isInactiveOrSuspendedStatus(nextStatus);

  if (!roleInvolvesPrivilege && !isNowSuspended) {
    return;
  }

  try {
    const authUser = await auth.getUser(targetUid);
    if (roleInvolvesPrivilege) {
      const existingClaims = (authUser.customClaims || {}) as Record<string, unknown>;
      await auth.setCustomUserClaims(targetUid, {
        ...existingClaims,
        ...buildPrivilegedCustomClaims(nextRole, orgId),
      });
    }
    if (isNowSuspended || ((prevRole === "super_admin" || prevRole === "admin") && nextRole !== prevRole)) {
      await auth.revokeRefreshTokens(targetUid);
    }
  } catch (err: any) {
    const code = String(err?.code || "");
    if (code === "auth/user-not-found") {
      logger.warn(`[manageUserAdmin] Auth record absent for uid=${targetUid}; Firestore/claims partial skip.`);
      return;
    }
    logger.warn(`[manageUserAdmin] Auth claim/token sync warning for uid=${targetUid}: ${err?.message || code}`);
  }
}

export interface AdminManageUserPayload {
  targetUid: string;
  status?: AllowedStatus;
  role?: UserRole;
  name?: string;
  teacher_id?: string | null;
  teacherId?: string | null;
  photo_url?: string | null;
  organization_id?: string;
  organizationId?: string;
  reason?: string;
  source?: string;
}

export async function executeAdminManageUser(
  actor: VerifiedUser,
  rawPayload: AdminManageUserPayload & Record<string, unknown>,
  authContext?: TenantAuthContext
): Promise<{
  success: true;
  targetUid: string;
  organizationId: string;
  role: UserRole;
  status: string;
  changedFields: string[];
}> {
  if (!actor.emailVerified || (actor.role !== "admin" && actor.role !== "super_admin")) {
    throw permissionDeniedError("Verified admin role required.");
  }
  if (!rawPayload || typeof rawPayload !== "object") {
    throw invalidArgumentError("Update payload is required.");
  }
  if ("founder" in rawPayload) {
    throw permissionDeniedError("Founder privilege cannot be modified via user management API.");
  }

  for (const key of Object.keys(rawPayload)) {
    if (!ALLOWED_ADMIN_UPDATE_PAYLOAD_KEYS.has(key)) {
      throw invalidArgumentError(`Unsupported or disallowed user update field '${key}'.`);
    }
  }

  const targetUid = typeof rawPayload.targetUid === "string" ? rawPayload.targetUid.trim() : "";
  if (!targetUid) {
    throw invalidArgumentError("targetUid is required.");
  }

  const userRef = collections.users().doc(targetUid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw notFoundError("Target user account was not found.");
  }

  const targetData = userSnap.data() || {};
  const existingOrgId = typeof targetData.organization_id === "string" && targetData.organization_id.trim()
    ? targetData.organization_id.trim()
    : "";
  const requestedOrgId = normalizeOrgId(rawPayload.organizationId ?? rawPayload.organization_id, "");

  if (existingOrgId && requestedOrgId && existingOrgId !== requestedOrgId && actor.role !== "super_admin") {
    throw permissionDeniedError("Cannot reassign a user to a different organization.");
  }

  // Legacy users without organization_id belong strictly to 'mslb-main' (never caller-supplied org)
  const effectiveOrgId = existingOrgId || "mslb-main";
  if (requestedOrgId && effectiveOrgId !== requestedOrgId && actor.role !== "super_admin") {
    throw permissionDeniedError("Cannot reassign a legacy or cross-organization user to a different organization.");
  }

  await assertTenantMember(
    actor.uid,
    actor.email,
    effectiveOrgId,
    ["admin", "super_admin"],
    authContext ?? {
      emailVerified: actor.emailVerified,
      customClaims: actor.isSuperAdminClaim ? { super_admin: true, role: "super_admin" } : undefined,
    }
  );

  const prevRole = (typeof targetData.role === "string" && ALLOWED_ROLES.includes(targetData.role as UserRole)
    ? targetData.role
    : "student") as UserRole;
  const prevStatus = String(targetData.status || "pending").trim().toLowerCase();
  const targetIsFounder = targetData.founder === true;

  if (targetIsFounder || prevRole === "super_admin") {
    await assertSuperAdminPrivilege(actor);
  }

  let nextRole: UserRole = prevRole;
  if (rawPayload.role !== undefined) {
    const candidateRole = String(rawPayload.role).trim() as UserRole;
    if (!ALLOWED_ROLES.includes(candidateRole)) {
      throw invalidArgumentError(`Invalid role '${candidateRole}'.`);
    }
    if (targetUid === actor.uid && candidateRole !== prevRole) {
      throw permissionDeniedError("Administrators cannot modify their own role.");
    }
    if (candidateRole === "admin" || candidateRole === "super_admin" || prevRole === "admin") {
      await assertSuperAdminPrivilege(actor);
    }
    if (targetUid === actor.uid && prevRole === "super_admin" && candidateRole !== "super_admin") {
      const otherSupers = await collections
        .users()
        .where("role", "==", "super_admin")
        .where("status", "in", ["approved", "active"])
        .limit(5)
        .get();
      if (!otherSupers.docs.some((d) => d.id !== actor.uid)) {
        throw failedPreconditionError("Cannot demote the last active super_admin.");
      }
    }
    nextRole = candidateRole;
  }

  let nextStatus: string = prevStatus;
  if (rawPayload.status !== undefined) {
    const candidateStatus = String(rawPayload.status).trim().toLowerCase() as AllowedStatus;
    if (!(ALLOWED_STATUSES as readonly string[]).includes(candidateStatus)) {
      throw invalidArgumentError(`Invalid status '${candidateStatus}'.`);
    }
    if (targetUid === actor.uid) {
      throw permissionDeniedError("Administrators cannot change their own account status.");
    }
    nextStatus = candidateStatus;
  }

  const updateFields: Record<string, unknown> = {};
  const changedFields: string[] = [];

  if (rawPayload.name !== undefined) {
    if (typeof rawPayload.name !== "string") {
      throw invalidArgumentError("name must be a string.");
    }
    const cleanName = rawPayload.name.trim();
    if (cleanName.length < 1 || cleanName.length > 120) {
      throw invalidArgumentError("name must be between 1 and 120 characters.");
    }
    updateFields.name = cleanName;
    changedFields.push("name");
  }

  if (rawPayload.photo_url !== undefined) {
    const cleanPhoto = rawPayload.photo_url === null ? "" : String(rawPayload.photo_url).trim();
    if (!isValidPhotoUrl(cleanPhoto)) {
      throw invalidArgumentError("photo_url must be empty or an https:// URL <= 500 chars.");
    }
    updateFields.photo_url = cleanPhoto;
    changedFields.push("photo_url");
  }

  const rawTeacherId = rawPayload.teacherId !== undefined ? rawPayload.teacherId : rawPayload.teacher_id;
  if (rawTeacherId !== undefined) {
    const cleanTeacherId = rawTeacherId === null ? null : String(rawTeacherId).trim();
    if (cleanTeacherId && cleanTeacherId.length > 40) {
      throw invalidArgumentError("teacher_id must be <= 40 characters.");
    }
    updateFields.teacher_id = cleanTeacherId;
    changedFields.push("teacher_id");
  }

  if (rawPayload.role !== undefined && nextRole !== prevRole) {
    updateFields.role = nextRole;
    changedFields.push("role");
  }

  if (rawPayload.status !== undefined && nextStatus !== prevStatus) {
    updateFields.status = nextStatus;
    changedFields.push("status");
  }

  if (!existingOrgId || (requestedOrgId && existingOrgId !== requestedOrgId && actor.role === "super_admin")) {
    updateFields.organization_id = effectiveOrgId;
    if (effectiveOrgId !== existingOrgId) {
      changedFields.push("organization_id");
    }
  }

  if (changedFields.length === 0) {
    return {
      success: true,
      targetUid,
      organizationId: effectiveOrgId,
      role: nextRole,
      status: nextStatus,
      changedFields: [],
    };
  }

  const now = FieldValue.serverTimestamp();
  updateFields.updated_at = now;

  const batch = db.batch();
  batch.update(userRef, updateFields);

  const effectiveName = String(updateFields.name ?? targetData.name ?? "User").trim() || "User";
  batch.set(
    db.collection("public_profiles").doc(targetUid),
    {
      uid: targetUid,
      name: effectiveName,
      role: nextRole,
      status: nextStatus,
      organization_id: effectiveOrgId,
      searchable: isApprovedLikeStatus(nextStatus),
      is_active: isApprovedLikeStatus(nextStatus),
      updated_at: now,
    },
    { merge: true }
  );

  const membershipRef = db.collection("organization_memberships").doc(`${effectiveOrgId}_${targetUid}`);
  batch.set(
    membershipRef,
    {
      organization_id: effectiveOrgId,
      user_id: targetUid,
      role: nextRole as TenantRole,
      status: isApprovedLikeStatus(nextStatus) ? "active" : "suspended",
      updated_at: now,
    },
    { merge: true }
  );

  await batch.commit();

  // Keep teacher roster profile name consistent if updated for a faculty account
  if (typeof updateFields.name === "string" && (nextRole === "teacher" || nextRole === "assistant_teacher")) {
    const teacherRef = db.collection("teachers").doc(targetUid);
    const teacherSnap = await teacherRef.get();
    if (teacherSnap.exists) {
      await teacherRef.update({ name: updateFields.name, updated_at: now }).catch(() => {});
    }
  }

  await safeSyncPrivilegedAuthState(targetUid, prevRole, nextRole, nextStatus, effectiveOrgId);

  const cleanReason = typeof rawPayload.reason === "string" ? rawPayload.reason.trim().slice(0, 400) : "";
  const cleanSource = typeof rawPayload.source === "string" ? rawPayload.source.trim().slice(0, 80) : "cloud_function:adminManageUser";

  const auditWrites: Promise<unknown>[] = [
    db.collection("admin_logs").add({
      action: "admin_user_update",
      actor_uid: actor.uid,
      actor_role: actor.role,
      target_uid: targetUid,
      organization_id: effectiveOrgId,
      changed_fields: changedFields,
      previous_status: prevStatus,
      new_status: nextStatus,
      previous_role: prevRole,
      new_role: nextRole,
      reason: cleanReason,
      source: cleanSource,
      timestamp: now,
    }),
  ];

  if (nextRole !== prevRole) {
    auditWrites.push(
      db.collection("role_transition_audit_logs").add({
        actor: actor.uid,
        actor_role: actor.role,
        organization_id: effectiveOrgId,
        target_user: targetUid,
        previous_role: prevRole,
        new_role: nextRole,
        reason: cleanReason,
        source: cleanSource,
        timestamp: now,
      })
    );
  }

  await Promise.all(auditWrites);

  return {
    success: true,
    targetUid,
    organizationId: effectiveOrgId,
    role: nextRole,
    status: nextStatus,
    changedFields,
  };
}

export const adminManageUser = https.onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<AdminManageUserPayload & Record<string, unknown>>) => {
    const actor = await requireAdminUser(request);
    return executeAdminManageUser(actor, request.data || ({} as any), {
      emailVerified: actor.emailVerified,
      customClaims: request.auth?.token as Record<string, unknown> | undefined,
    });
  }
);

export interface AdminBulkUpdateUsersStatusPayload {
  userIds: string[];
  status: AllowedStatus;
  organizationId?: string;
}

export async function executeAdminBulkUpdateUsersStatus(
  actor: VerifiedUser,
  rawPayload: AdminBulkUpdateUsersStatusPayload,
  authContext?: TenantAuthContext
): Promise<{ success: true; updated: number; organizationId: string }> {
  if (!actor.emailVerified || (actor.role !== "admin" && actor.role !== "super_admin")) {
    throw permissionDeniedError("Verified admin role required.");
  }

  const candidateStatus = String(rawPayload?.status || "").trim().toLowerCase() as AllowedStatus;
  if (!(ALLOWED_STATUSES as readonly string[]).includes(candidateStatus)) {
    throw invalidArgumentError(`Invalid status '${candidateStatus}'.`);
  }

  const ids = Array.from(
    new Set(
      (Array.isArray(rawPayload?.userIds) ? rawPayload.userIds : [])
        .map((id) => (typeof id === "string" ? id.trim() : ""))
        .filter(Boolean)
    )
  ).slice(0, 100);

  if (ids.length === 0) {
    throw invalidArgumentError("At least one userId is required.");
  }

  const scopedOrgId = normalizeOrgId(rawPayload?.organizationId || actor.organization_id, "mslb-main");
  await assertTenantMember(
    actor.uid,
    actor.email,
    scopedOrgId,
    ["admin", "super_admin"],
    authContext ?? {
      emailVerified: actor.emailVerified,
      customClaims: actor.isSuperAdminClaim ? { super_admin: true, role: "super_admin" } : undefined,
    }
  );

  const userSnaps = await Promise.all(ids.map((uid) => collections.users().doc(uid).get()));
  const validatedTargets: Array<{
    uid: string;
    orgId: string;
    role: UserRole;
    name: string;
  }> = [];

  for (const snap of userSnaps) {
    if (!snap.exists) {
      throw notFoundError(`Target user '${snap.id}' not found.`);
    }
    if (snap.id === actor.uid) {
      throw permissionDeniedError("Bulk status update cannot include the acting administrator.");
    }
    const data = snap.data() || {};
    const targetOrg = typeof data.organization_id === "string" && data.organization_id.trim()
      ? data.organization_id.trim()
      : "mslb-main";

    if (actor.role !== "super_admin" && targetOrg !== scopedOrgId) {
      throw permissionDeniedError(`Cross-organization target '${snap.id}' denied.`);
    }

    const targetRole = (typeof data.role === "string" && ALLOWED_ROLES.includes(data.role as UserRole)
      ? data.role
      : "student") as UserRole;

    if ((data.founder === true || targetRole === "super_admin" || targetRole === "admin") && actor.role !== "super_admin") {
      throw permissionDeniedError("Only super_admin can bulk-update privileged accounts.");
    }

    validatedTargets.push({
      uid: snap.id,
      orgId: targetOrg,
      role: targetRole,
      name: String(data.name || "User").trim() || "User",
    });
  }

  const now = FieldValue.serverTimestamp();
  const batch = db.batch();

  for (const target of validatedTargets) {
    const patch: Record<string, unknown> = {
      status: candidateStatus,
      updated_at: now,
    };
    if (isApprovedLikeStatus(candidateStatus)) {
      patch.organization_id = target.orgId;
    }
    batch.update(collections.users().doc(target.uid), patch);
    batch.set(
      db.collection("public_profiles").doc(target.uid),
      {
        uid: target.uid,
        name: target.name,
        role: target.role,
        status: candidateStatus,
        organization_id: target.orgId,
        searchable: isApprovedLikeStatus(candidateStatus),
        is_active: isApprovedLikeStatus(candidateStatus),
        updated_at: now,
      },
      { merge: true }
    );
    batch.set(
      db.collection("organization_memberships").doc(`${target.orgId}_${target.uid}`),
      {
        organization_id: target.orgId,
        user_id: target.uid,
        role: target.role as TenantRole,
        status: isApprovedLikeStatus(candidateStatus) ? "active" : "suspended",
        updated_at: now,
      },
      { merge: true }
    );
  }

  await batch.commit();

  if (isInactiveOrSuspendedStatus(candidateStatus)) {
    await Promise.all(
      validatedTargets.map((t) => auth.revokeRefreshTokens(t.uid).catch(() => {}))
    );
  }

  await db.collection("admin_logs").add({
    action: `bulk_user_status_${candidateStatus}`,
    actor_uid: actor.uid,
    actor_role: actor.role,
    organization_id: scopedOrgId,
    target_uids: validatedTargets.map((t) => t.uid),
    updated_count: validatedTargets.length,
    source: "cloud_function:adminBulkUpdateUsersStatus",
    timestamp: now,
  });

  return {
    success: true,
    updated: validatedTargets.length,
    organizationId: scopedOrgId,
  };
}

export const adminBulkUpdateUsersStatus = https.onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<AdminBulkUpdateUsersStatusPayload>) => {
    const actor = await requireAdminUser(request);
    return executeAdminBulkUpdateUsersStatus(actor, request.data || ({} as any), {
      emailVerified: actor.emailVerified,
      customClaims: request.auth?.token as Record<string, unknown> | undefined,
    });
  }
);

export interface ModerateUserActionPayload {
  targetUid: string;
  action: AllowedModerationAction;
  reason: string;
  evidenceRef?: string;
  reportId?: string;
  severity?: string;
  durationMinutes?: number;
  notes?: string;
}

export async function executeModerateUserAction(
  actor: VerifiedUser,
  rawPayload: ModerateUserActionPayload,
  authContext?: TenantAuthContext
): Promise<{
  success: true;
  targetUid: string;
  organizationId: string;
  action: AllowedModerationAction;
  moderationActionId: string;
}> {
  if (!actor.emailVerified || !["moderator", "admin", "super_admin"].includes(actor.role)) {
    throw permissionDeniedError("Verified moderator or admin role required.");
  }

  const targetUid = typeof rawPayload?.targetUid === "string" ? rawPayload.targetUid.trim() : "";
  const action = String(rawPayload?.action || "").trim() as AllowedModerationAction;
  const reason = typeof rawPayload?.reason === "string" ? rawPayload.reason.trim().slice(0, 500) : "";
  const evidenceRef = typeof rawPayload?.evidenceRef === "string"
    ? rawPayload.evidenceRef.trim().slice(0, 200)
    : (typeof rawPayload?.reportId === "string" ? rawPayload.reportId.trim().slice(0, 200) : "");
  const reportId = typeof rawPayload?.reportId === "string" ? rawPayload.reportId.trim() : "";
  const notes = typeof rawPayload?.notes === "string" ? rawPayload.notes.trim().slice(0, 1000) : "";
  const rawDuration = Number(rawPayload?.durationMinutes ?? 0);

  if (!targetUid) {
    throw invalidArgumentError("targetUid is required.");
  }
  if (targetUid === actor.uid) {
    throw permissionDeniedError("You cannot moderate your own account.");
  }
  if (!(ALLOWED_MODERATION_ACTIONS as readonly string[]).includes(action)) {
    throw invalidArgumentError(`Invalid moderation action '${action}'.`);
  }
  if (!reason) {
    throw invalidArgumentError("Moderation reason is required.");
  }
  if (!Number.isFinite(rawDuration) || rawDuration < 0 || rawDuration > 525600) {
    throw invalidArgumentError("durationMinutes must be between 0 and 525600.");
  }

  const userRef = collections.users().doc(targetUid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw notFoundError("Target user not found.");
  }
  const targetData = userSnap.data() || {};
  const targetOrgId = normalizeOrgId(targetData.organization_id, "mslb-main");
  const targetRole = String(targetData.role || "student").trim().toLowerCase();

  const membership = await assertTenantMember(
    actor.uid,
    actor.email,
    targetOrgId,
    ["moderator", "admin", "super_admin"],
    authContext ?? {
      emailVerified: actor.emailVerified,
      customClaims: actor.isSuperAdminClaim ? { super_admin: true, role: "super_admin" } : undefined,
    }
  );

  const actorRole = membership.role;
  if ((targetData.founder === true || targetRole === "super_admin") && actorRole !== "super_admin") {
    throw permissionDeniedError("Only super_admin can take moderation actions against super_admin or founder accounts.");
  }
  if (actorRole === "admin" && targetRole === "admin") {
    throw permissionDeniedError("Only super_admin can moderate another administrator.");
  }
  if (actorRole === "moderator") {
    if (["moderator", "admin", "super_admin"].includes(targetRole)) {
      throw permissionDeniedError("Moderators cannot moderate staff or administrative accounts.");
    }
    if (MODERATOR_FORBIDDEN_ACTIONS.has(action)) {
      throw permissionDeniedError("Escalation to an administrator is required for suspensions or permanent bans.");
    }
  }

  const nowMs = Date.now();
  const durationMinutes = Math.floor(rawDuration);
  const suspendedUntil = durationMinutes > 0 ? new Date(nowMs + durationMinutes * 60_000) : null;
  const now = FieldValue.serverTimestamp();

  const batch = db.batch();
  const actionRef = db.collection("moderation_actions").doc();
  batch.set(actionRef, {
    actor_uid: actor.uid,
    actor: actor.uid,
    actor_role: actorRole,
    target_uid: targetUid,
    target: targetUid,
    organization_id: targetOrgId,
    action,
    ...(rawPayload?.severity ? { severity: String(rawPayload.severity).slice(0, 32) } : {}),
    reason,
    duration_minutes: durationMinutes,
    suspended_until: suspendedUntil,
    evidence_ref: evidenceRef,
    notes,
    appeal_status: "open",
    timestamps: { created_at_ms: nowMs },
    timestamp: now,
    created_at: now,
  });

  if (reportId) {
    const reportRef = db.collection("moderation_reports").doc(reportId);
    const reportSnap = await reportRef.get();
    if (reportSnap.exists) {
      const reportOrg = normalizeOrgId(reportSnap.data()?.organization_id, targetOrgId);
      if (reportOrg !== targetOrgId && actorRole !== "super_admin") {
        throw permissionDeniedError("Cross-organization moderation report update denied.");
      }
      batch.update(reportRef, {
        state: action === "dismiss_report" ? "dismissed" : "actioned",
        moderation_notes: notes,
        actioned_by: actor.uid,
        actioned_at: now,
        actioned_at_ms: nowMs,
      });
    }
  }

  if (USER_MODERATION_FIELD_ACTIONS.has(action)) {
    const userPatch: Record<string, unknown> = {
      moderation_state: action,
      moderation_reason: reason,
      suspension_until: suspendedUntil,
      moderated_at: now,
      updated_at: now,
    };
    if (HARD_SUSPENSION_ACTIONS.has(action)) {
      userPatch.status = "suspended";
      batch.set(
        db.collection("public_profiles").doc(targetUid),
        {
          uid: targetUid,
          status: "suspended",
          organization_id: targetOrgId,
          searchable: false,
          is_active: false,
          updated_at: now,
        },
        { merge: true }
      );
      batch.set(
        db.collection("organization_memberships").doc(`${targetOrgId}_${targetUid}`),
        {
          organization_id: targetOrgId,
          user_id: targetUid,
          status: "suspended",
          updated_at: now,
        },
        { merge: true }
      );
    }
    batch.update(userRef, userPatch);
  }

  await batch.commit();

  if (HARD_SUSPENSION_ACTIONS.has(action)) {
    await auth.revokeRefreshTokens(targetUid).catch(() => {});
  }

  await db.collection("admin_logs").add({
    action: `moderation_${action}`,
    actor_uid: actor.uid,
    actor_role: actorRole,
    target_uid: targetUid,
    organization_id: targetOrgId,
    duration_minutes: durationMinutes,
    source: "cloud_function:moderateUserAction",
    timestamp: now,
  });

  return {
    success: true,
    targetUid,
    organizationId: targetOrgId,
    action,
    moderationActionId: actionRef.id,
  };
}

export const moderateUserAction = https.onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<ModerateUserActionPayload>) => {
    const actor = await requireAuthenticatedUser(request);
    return executeModerateUserAction(actor, request.data || ({} as any), {
      emailVerified: actor.emailVerified,
      customClaims: request.auth?.token as Record<string, unknown> | undefined,
    });
  }
);
