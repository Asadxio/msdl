import crypto from "crypto";
import { onCall, type CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { auth, db } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { assertTenantMember } from "../shared/tenantAuth";
import { collections } from "../shared/firestore";
import { invalidArgumentError, permissionDeniedError } from "../shared/errors";

export interface CreateOrganizationTeacherPayload {
  organization_id: string;
  name: string;
  email: string;
  password?: string;
  title?: string;
  phone?: string;
  photo_url?: string;
}

function getTeacherCounterDocId(organizationId: string): string {
  return organizationId === "mslb-main"
    ? "teacher_id_counter"
    : `teacher_id_counter_${organizationId}`;
}

async function allocateTeacherIdAtomic(organizationId: string): Promise<string> {
  const counterRef = db.collection("app_settings").doc(getTeacherCounterDocId(organizationId));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const current = snap.exists ? Number(snap.data()?.last_sequence ?? 0) : 0;
    const next = current + 1;
    tx.set(
      counterRef,
      {
        last_sequence: next,
        organization_id: organizationId,
        updated_at: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return `TCH-${String(next).padStart(4, "0")}`;
  });
}

export const createOrganizationTeacher = onCall(
  { region: "us-central1" },
  async (request: CallableRequest<CreateOrganizationTeacherPayload>) => {
    const caller = await requireAuthenticatedUser(request);
    const data = request.data || ({} as CreateOrganizationTeacherPayload);

    const orgId = String(data.organization_id || "").trim();
    const name = String(data.name || "").trim();
    const email = String(data.email || "").trim().toLowerCase();
    const rawPassword = typeof data.password === "string" ? data.password.trim() : "";
    const title = String(data.title || "").trim() || "Teacher";
    const phone = String(data.phone || "").trim();
    const photoUrl = String(data.photo_url || "").trim();

    if (!orgId) {
      throw invalidArgumentError("organization_id is required.");
    }
    if (name.length < 2 || name.length > 120) {
      throw invalidArgumentError("Teacher name must be between 2 and 120 characters.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw invalidArgumentError("Please enter a valid teacher email address.");
    }
    if (rawPassword && rawPassword.length < 6) {
      throw invalidArgumentError("Password must be at least 6 characters long.");
    }

    await assertTenantMember(caller.uid, caller.email, orgId, ["admin", "super_admin"]);

    let targetUid = "";
    let createdNewAuth = false;
    let passwordSetupLink: string | null = null;

    let existingAuthUser: Awaited<ReturnType<typeof auth.getUserByEmail>> | null = null;
    try {
      existingAuthUser = await auth.getUserByEmail(email);
    } catch (err: any) {
      if (err?.code !== "auth/user-not-found") {
        throw err;
      }
    }

    if (existingAuthUser) {
      const existingUserSnap = await collections.users().doc(existingAuthUser.uid).get();
      if (existingUserSnap.exists) {
        const uData = existingUserSnap.data()!;
        const existingOrg =
          typeof uData.organization_id === "string" && uData.organization_id.trim()
            ? uData.organization_id.trim()
            : "mslb-main";
        if (existingOrg !== orgId) {
          throw permissionDeniedError(
            "An account with this email already belongs to another madrasa."
          );
        }
        if (uData.role === "admin" || uData.role === "super_admin") {
          throw invalidArgumentError(
            "This email belongs to an administrator account. Manage admin roles in Manage Users."
          );
        }
      }
      targetUid = existingAuthUser.uid;
    } else {
      const initialPassword =
        rawPassword || `${crypto.randomBytes(12).toString("hex")}Aa1!`;
      const created = await auth.createUser({
        email,
        password: initialPassword,
        displayName: name,
        emailVerified: true,
      });
      targetUid = created.uid;
      createdNewAuth = true;

      if (!rawPassword) {
        try {
          passwordSetupLink = await auth.generatePasswordResetLink(email);
        } catch (linkErr) {
          logger.warn("[createOrganizationTeacher] Could not generate password reset link:", linkErr);
        }
      }
    }

    // Preserve existing teacher_id if already allocated, otherwise allocate atomically
    const teacherRef = collections.teachers().doc(targetUid);
    const existingTeacherSnap = await teacherRef.get();
    const existingTeacherId = existingTeacherSnap.exists
      ? String(existingTeacherSnap.data()?.teacher_id || "").trim()
      : "";
    const teacherId = existingTeacherId || (await allocateTeacherIdAtomic(orgId));

    const now = FieldValue.serverTimestamp();
    const batch = db.batch();

    batch.set(
      collections.users().doc(targetUid),
      {
        uid: targetUid,
        name,
        email,
        ...(phone ? { phone } : {}),
        ...(photoUrl ? { photo_url: photoUrl } : {}),
        role: "teacher",
        status: "approved",
        teacher_id: teacherId,
        organization_id: orgId,
        updated_at: now,
        ...(createdNewAuth ? { created_at: now } : {}),
      },
      { merge: true }
    );

    batch.set(
      db.collection("public_profiles").doc(targetUid),
      {
        uid: targetUid,
        name,
        role: "teacher",
        status: "approved",
        organization_id: orgId,
        searchable: true,
        is_active: true,
        ...(photoUrl ? { photo_url: photoUrl } : {}),
        updated_at: now,
      },
      { merge: true }
    );

    batch.set(
      db.collection("organization_memberships").doc(`${orgId}_${targetUid}`),
      {
        organization_id: orgId,
        user_id: targetUid,
        role: "teacher",
        status: "active",
        invited_by: caller.uid,
        updated_at: now,
        joined_at: now,
      },
      { merge: true }
    );

    batch.set(
      teacherRef,
      {
        id: targetUid,
        user_uid: targetUid,
        teacher_id: teacherId,
        name,
        title,
        email,
        ...(phone ? { phone } : {}),
        photo_url: photoUrl,
        organization_id: orgId,
        status: "approved",
        verification_status: "verified",
        assigned_courses: existingTeacherSnap.exists
          ? existingTeacherSnap.data()?.assigned_courses || []
          : [],
        courses: existingTeacherSnap.exists
          ? existingTeacherSnap.data()?.courses || []
          : [],
        updated_at: now,
        ...(!existingTeacherSnap.exists ? { created_at: now } : {}),
      },
      { merge: true }
    );

    batch.set(db.collection("role_transition_audit_logs").doc(), {
      action: "admin_create_teacher",
      actor_uid: caller.uid,
      actor_email: caller.email,
      target_uid: targetUid,
      target_email: email,
      organization_id: orgId,
      teacher_id: teacherId,
      created_new_auth: createdNewAuth,
      created_at: now,
    });

    await batch.commit();

    logger.info(
      `[createOrganizationTeacher] org=${orgId} uid=${targetUid} teacher_id=${teacherId} newAuth=${createdNewAuth}`
    );

    return {
      success: true,
      uid: targetUid,
      teacher_id: teacherId,
      created_new_auth: createdNewAuth,
      password_setup_link: passwordSetupLink,
    };
  }
);
