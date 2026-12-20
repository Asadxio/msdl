/**
 * MSLB Authentication & Authorization Helpers for Cloud Functions
 *
 * Server-side verification combining Firebase Custom Claims + Firestore user state
 * and optional MFA verification for super-admin operations.
 */
import { https, logger } from "firebase-functions/v2";
import { auth, db } from "../config/admin";
import { collections } from "../shared/firestore";
import { unauthenticatedError, permissionDeniedError } from "../shared/errors";
import type { UserRole } from "../shared/types";

export interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  organization_id?: string;
  mfaVerified: boolean;
  signInSecondFactor: string | null;
  customClaimsRole?: string;
  isSuperAdminClaim: boolean;
}

export interface RequireAuthOptions {
  /** Allow self-service privacy deletion workflows even when suspended */
  allowSuspended?: boolean;
}

/**
 * Verify that the request comes from an authenticated Firebase user.
 * Combines Firebase Custom Claims (for super_admin when emailVerified) with
 * authoritative Firestore `users/{uid}` role & account status checks.
 */
export async function requireAuthenticatedUser(
  request: https.CallableRequest,
  options?: RequireAuthOptions
): Promise<VerifiedUser> {
  const hasAuth = Boolean(request.auth);
  const authUid = request.auth?.uid ?? "null";
  logger.info(`[requireAuthenticatedUser:diagnostic] hasAuth=${hasAuth}, uid=${authUid}`);

  if (!request.auth) {
    logger.warn("[requireAuthenticatedUser] request.auth is missing/null (unauthenticated)");
    throw unauthenticatedError();
  }

  const { uid, token } = request.auth;
  const email = typeof token.email === "string" ? token.email : "";
  const emailVerified = Boolean(token.email_verified);
  const signInSecondFactor =
    typeof (token as any)?.firebase?.sign_in_second_factor === "string"
      ? (token as any).firebase.sign_in_second_factor
      : null;
  const mfaVerified = Boolean(signInSecondFactor);
  const customClaimsRole = typeof (token as any)?.role === "string" ? String((token as any).role).trim() : undefined;
  const isSuperAdminClaim =
    emailVerified &&
    (token as any)?.super_admin === true &&
    customClaimsRole === "super_admin";

  // Read authoritative user document from Firestore (status + org + role)
  const userSnap = await collections.users().doc(uid).get();
  if (!userSnap.exists) {
    if (isSuperAdminClaim) {
      return {
        uid,
        email,
        emailVerified,
        role: "super_admin",
        organization_id: typeof (token as any)?.org_id === "string" ? (token as any).org_id : "mslb-main",
        mfaVerified,
        signInSecondFactor,
        customClaimsRole,
        isSuperAdminClaim,
      };
    }
    logger.warn(`[requireAuthenticatedUser] Firestore users doc not found for uid=${uid}; returning base student context.`);
    return {
      uid,
      email,
      emailVerified,
      role: "student" as UserRole,
      organization_id: "mslb-main",
      mfaVerified,
      signInSecondFactor,
      customClaimsRole,
      isSuperAdminClaim: false,
    };
  }

  const userData = userSnap.data()!;
  const status = String(userData.status ?? "pending").trim().toLowerCase();
  const organization_id =
    typeof userData.organization_id === "string" && userData.organization_id.trim()
      ? userData.organization_id.trim()
      : (typeof (token as any)?.org_id === "string" && (token as any).org_id.trim()
          ? String((token as any).org_id).trim()
          : "mslb-main");

  // Reject deactivated, rejected, deleted, or suspended users from active backend RPCs
  if (status === "deactivated" || status === "rejected" || status === "deleted") {
    logger.warn(`[requireAuthenticatedUser] Access denied: uid=${uid} status=${status}`);
    throw unauthenticatedError();
  }
  if (status === "suspended" && !options?.allowSuspended) {
    logger.warn(`[requireAuthenticatedUser] Suspended account blocked: uid=${uid}`);
    throw permissionDeniedError("Your account is currently suspended.");
  }

  const docRole = (userData.role ?? "student") as UserRole;
  // Verified Custom Claim takes precedence if account is active/approved
  let effectiveRole: UserRole = docRole;
  if (isSuperAdminClaim && (status === "approved" || status === "active")) {
    effectiveRole = "super_admin";
  }

  // Unverified accounts cannot hold privileged staff authority on server RPCs
  if (
    !emailVerified &&
    ["super_admin", "admin", "moderator", "teacher", "assistant_teacher"].includes(effectiveRole)
  ) {
    effectiveRole = "student";
  }

  return {
    uid,
    email,
    emailVerified,
    role: effectiveRole,
    organization_id,
    mfaVerified,
    signInSecondFactor,
    customClaimsRole,
    isSuperAdminClaim,
  };
}

/**
 * Verify that the request comes from an admin or super_admin user.
 * Rejects students, teachers, and unverified callers.
 */
export async function requireAdminUser(
  request: https.CallableRequest
): Promise<VerifiedUser> {
  const user = await requireAuthenticatedUser(request);

  if (!user.emailVerified || (user.role !== "admin" && user.role !== "super_admin")) {
    await collections.securityEvents().add({
      event: "admin_function_access_denied",
      uid: user.uid,
      role: user.role,
      emailVerified: user.emailVerified,
      createdAtMs: Date.now(),
    });
    throw permissionDeniedError("Verified admin role required.");
  }

  return user;
}

/**
 * Verify that the caller is a platform super_admin (via Custom Claims or verified server doc)
 * and enforce MFA when security policy requires it.
 */
export async function requireSuperAdminUser(
  request: https.CallableRequest,
  options?: { requireMfa?: boolean }
): Promise<VerifiedUser> {
  const user = await requireAdminUser(request);
  if (user.role !== "super_admin") {
    await collections.securityEvents().add({
      event: "super_admin_function_access_denied",
      uid: user.uid,
      role: user.role,
      createdAtMs: Date.now(),
    });
    throw permissionDeniedError("Super Admin authority required.");
  }

  let policyRequiresMfa = Boolean(options?.requireMfa);
  if (!policyRequiresMfa) {
    try {
      const secSnap = await db.collection("app_settings").doc("security_policy").get();
      if (secSnap.exists && secSnap.data()?.enforce_super_admin_mfa === true) {
        policyRequiresMfa = true;
      }
    } catch {
      // Fail open on optional policy lookup only when not explicitly required
    }
  }

  if (policyRequiresMfa && !user.mfaVerified) {
    await collections.securityEvents().add({
      event: "super_admin_mfa_required_denied",
      uid: user.uid,
      createdAtMs: Date.now(),
    });
    throw permissionDeniedError("Multi-factor authentication (MFA) is required for super-admin operations.");
  }

  return user;
}

/**
 * Verify Firebase ID token directly (for HTTP functions / webhooks).
 */
export async function verifyIdToken(idToken: string): Promise<{ uid: string; email: string }> {
  try {
    const decoded = await auth.verifyIdToken(idToken, true);
    return { uid: decoded.uid, email: decoded.email ?? "" };
  } catch {
    throw unauthenticatedError();
  }
}
