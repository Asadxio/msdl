/**
 * MSLB SaaS Multi-Tenant Organization Service
 * Server-side management for Organizations, Memberships, Invitations, and Bulk Ingestion.
 */
import { https, logger } from "firebase-functions/v2";
import { onCall } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config/admin";
import { requireAdminUser, requireAuthenticatedUser } from "../auth/verifyAuth";
import { assertTenantMember } from "../shared/tenantAuth";
import { invalidArgumentError, permissionDeniedError, notFoundError, resourceExhaustedError } from "../shared/errors";
import { STARTER_ISLAMIC_QUIZZES } from "./starterQuizzes";

export interface CreateOrganizationPayload {
  id?: string;
  name: string;
  name_arabic?: string;
  slug?: string;
  tagline?: string;
  logo_url?: string;
  phone?: string;
  email?: string;
  website?: string;
  whatsapp_channel?: string;
  whatsapp_contact?: string;
  instagram?: string;
  youtube_link?: string;
  telegram_link?: string;
  about_madrasa?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  timezone?: string;
  status?: "active" | "trial";
  plan_id?: string;
  student_limit?: number;
  teacher_limit?: number;
  primary_color?: string;
  secondary_color?: string;
  starter_course_name?: string;
  principal_name?: string;
  upi_id?: string;
  upi_name?: string;
  is_demo?: boolean;
}

export interface UpdateOrgStatusPayload {
  organization_id: string;
  status: "active" | "trial" | "suspended" | "archived";
  reason?: string;
}

export interface BulkStudentRow {
  name: string;
  email?: string;
  phone?: string;
  guardian_name?: string;
  guardian_phone?: string;
  course_id?: string;
  course_name?: string;
}

export interface BulkImportPayload {
  organization_id: string;
  students: BulkStudentRow[];
}

export interface InviteUserPayload {
  organization_id: string;
  email?: string;
  phone?: string;
  name: string;
  role: "teacher" | "assistant_teacher" | "student" | "moderator" | "admin";
}

/**
 * 1. createOrganization
 * Allows an approved admin/founder to create a new institution workspace.
 * Automatically provisions owner membership with institutional admin role.
 */
export const createOrganization = onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<CreateOrganizationPayload>) => {
    const caller = await requireAuthenticatedUser(request);
    if (!caller.emailVerified) {
      throw permissionDeniedError("Please verify your email address before creating a new madrasa workspace.");
    }
    logger.info(`[createOrganization] Called by uid=${caller.uid}, role=${caller.role}`);

    const payload = request.data;
    if (!payload?.name || typeof payload.name !== "string" || payload.name.trim().length === 0) {
      throw invalidArgumentError("Organization name is required.");
    }

    const cleanName = payload.name.trim();
    const generatedSlug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    const orgId = (payload.id || payload.slug || generatedSlug).trim().toLowerCase();
    const RESERVED_ORG_SLUGS = new Set([
      "mslb-main",
      "admin",
      "super-admin",
      "system",
      "api",
      "default",
      "support",
      "billing",
      "suffah",
      "root",
      "auth",
    ]);
    if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(orgId) || RESERVED_ORG_SLUGS.has(orgId)) {
      throw invalidArgumentError("Invalid or reserved organization identifier/slug (use 3–50 lowercase letters, numbers, or hyphens).");
    }

    const orgRef = db.collection("organizations").doc(orgId);
    const existing = await orgRef.get();
    if (existing.exists) {
      throw invalidArgumentError(`Organization '${orgId}' already exists. Please choose a different name or slug.`);
    }

    const isSuperAdmin = caller.role === "super_admin";

    // Prevent existing students/teachers/moderators of another campus from using self-service
    // createOrganization to self-promote to admin or detach from their existing organization.
    const existingCallerSnap = await db.collection("users").doc(caller.uid).get();
    if (!isSuperAdmin && existingCallerSnap.exists) {
      const existingRole = String(existingCallerSnap.data()?.role || "student").toLowerCase();
      const existingStatus = String(existingCallerSnap.data()?.status || "pending").toLowerCase();
      const existingOrg = String(existingCallerSnap.data()?.organization_id || "").trim();
      if (
        existingOrg &&
        existingOrg !== orgId &&
        ["student", "teacher", "assistant_teacher", "moderator"].includes(existingRole) &&
        ["approved", "active", "pending"].includes(existingStatus)
      ) {
        throw permissionDeniedError(
          "This account is already registered with an existing madrasa. Please sign up with a separate administrator email to create a new madrasa workspace."
        );
      }
    }

    // Anti-spam guard: cap non-super_admin accounts at 2 active/trial organizations
    if (!isSuperAdmin) {
      const existingOwnedSnap = await db
        .collection("organizations")
        .where("created_by", "==", caller.uid)
        .limit(10)
        .get();
      const activeOwnedCount = existingOwnedSnap.docs.filter((docSnap) => {
        const st = String(docSnap.data().status || "active").toLowerCase();
        return st !== "archived" && st !== "deleted";
      }).length;
      if (activeOwnedCount >= 2) {
        throw resourceExhaustedError(
          "You can create up to 2 madrasa workspaces per account. Contact support@suffahportal.com if you need additional branches."
        );
      }
    }

    const initialStatus = "active";
    const initialPaymentStatus = isSuperAdmin ? "received" : "pending";

    const newOrg = {
      id: orgId,
      name: cleanName,
      name_arabic: payload.name_arabic || "",
      slug: (payload.slug || orgId).toLowerCase().trim(),
      tagline: payload.tagline || "",
      logo_url: payload.logo_url || "",
      phone: payload.phone || "",
      email: payload.email || "",
      website: payload.website || "",
      whatsapp_channel: payload.whatsapp_channel || "",
      whatsapp_contact: payload.whatsapp_contact || "",
      instagram: payload.instagram || "",
      youtube_link: payload.youtube_link || "",
      telegram_link: payload.telegram_link || "",
      about_madrasa: payload.about_madrasa?.trim() || "",
      address: payload.address || "",
      city: payload.city || "",
      state: payload.state || "",
      country: payload.country || "India",
      timezone: payload.timezone || "Asia/Kolkata",
      status: initialStatus,
      plan_id: payload.plan_id || "full",
      subscription_status: "active",
      payment_status: initialPaymentStatus,
      payment_reference: "",
      payment_confirmed_at: null,
      activated_by: isSuperAdmin ? caller.uid : null,
      student_limit: typeof payload.student_limit === "number" ? payload.student_limit : 10000,
      teacher_limit: typeof payload.teacher_limit === "number" ? payload.teacher_limit : 500,
      primary_color: payload.primary_color || "#005F46",
      secondary_color: payload.secondary_color || "#C8A84E",
      upi_id: payload.upi_id || "",
      upi_name: payload.upi_name || cleanName,
      setup_checklist_dismissed: false,
      is_demo: Boolean(payload.is_demo),
      created_by: caller.uid,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    };

    await orgRef.set(newOrg);

    // Create Owner Membership using canonical {orgId}_{uid} identifier
    const membershipId = `${orgId}_${caller.uid}`;
    const assignedRole = caller.role === "super_admin" ? "super_admin" : "admin";
    await db.collection("organization_memberships").doc(membershipId).set({
      organization_id: orgId,
      user_id: caller.uid,
      role: assignedRole,
      status: "active",
      joined_at: FieldValue.serverTimestamp(),
      created_at: FieldValue.serverTimestamp(),
    });

    // Provision or upgrade user profile to institutional admin for this organization
    const principalName = payload.principal_name?.trim() || caller.email.split("@")[0] || `${cleanName} Admin`;
    const userDocRef = db.collection("users").doc(caller.uid);
    const userSnap = await userDocRef.get();
    if (!userSnap.exists) {
      await userDocRef.set({
        name: principalName,
        email: caller.email,
        phone: payload.phone || "",
        role: assignedRole,
        status: "approved",
        organization_id: orgId,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      });
    } else {
      await userDocRef.set({
        role: assignedRole,
        organization_id: orgId,
        status: "approved",
        name: principalName,
        updated_at: FieldValue.serverTimestamp(),
      }, { merge: true });
    }

    // Keep public_profiles synchronized with the newly created organization_id for tenant-scoped chat & directory
    const existingPublic = await db.collection("public_profiles").doc(caller.uid).get();
    const existingPublicData = existingPublic.exists ? (existingPublic.data() || {}) : {};
    await db.collection("public_profiles").doc(caller.uid).set({
      uid: caller.uid,
      name: principalName,
      role: assignedRole,
      status: "approved",
      organization_id: orgId,
      searchable: true,
      is_active: true,
      photo_url: existingPublicData.photo_url || "",
      avatar: existingPublicData.avatar || "person",
      updated_at: FieldValue.serverTimestamp(),
    }, { merge: true });

    // Optional: Auto-provision starter course if requested
    let createdCourseId: string | null = null;
    if (payload.starter_course_name && payload.starter_course_name.trim().length > 0) {
      const courseDoc = await db.collection("courses").add({
        name: payload.starter_course_name.trim(),
        organization_id: orgId,
        teacher_name: principalName || "Madrasa Faculty",
        schedule: "Mon to Fri",
        class_time: "10:00 AM",
        admission_fee: 0,
        course_fee: 0,
        fee: 0,
        description: `Foundation curriculum for ${cleanName}`,
        subjects: [],
        created_by: caller.uid,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      });
      createdCourseId = courseDoc.id;
    }

    // Seed Day-1 Starter Islamic Quiz Pack so new madrasas never open an empty Quizzes tab
    let seededQuizCount = 0;
    if (orgId !== "mslb-main") {
      try {
        const quizBatch = db.batch();
        for (const seed of STARTER_ISLAMIC_QUIZZES) {
          const quizRef = db.collection("quizzes").doc();
          quizBatch.set(quizRef, {
            ...seed,
            organization_id: orgId,
            is_starter: true,
            created_by: caller.uid,
            created_at: FieldValue.serverTimestamp(),
          });
        }
        await quizBatch.commit();
        seededQuizCount = STARTER_ISLAMIC_QUIZZES.length;
      } catch (quizSeedErr) {
        logger.warn(`[createOrganization] Starter quiz seeding warning for ${orgId}:`, quizSeedErr);
      }
    }

    logger.info(`[createOrganization] Successfully created organization: ${orgId} with owner: ${caller.uid} (starterQuizzes=${seededQuizCount})`);
    return { success: true, organization: newOrg, starter_course_id: createdCourseId, starter_quizzes_count: seededQuizCount };
  }
);

/**
 * 2. updateOrganizationStatus
 * Super Admin authority to suspend, reactivate, or archive an institution.
 */
export const updateOrganizationStatus = onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<UpdateOrgStatusPayload>) => {
    const caller = await requireAdminUser(request);
    if (caller.role !== "super_admin") {
      throw permissionDeniedError("Only Platform Super Admins can update organization status.");
    }

    const { organization_id, status, reason } = request.data;
    if (!organization_id || !status) {
      throw invalidArgumentError("organization_id and status are required.");
    }

    if (!["active", "trial", "suspended", "archived"].includes(status)) {
      throw invalidArgumentError("Invalid status value.");
    }

    const orgRef = db.collection("organizations").doc(organization_id);
    const orgSnap = await orgRef.get();
    if (!orgSnap.exists) {
      throw notFoundError(`Organization '${organization_id}' not found.`);
    }

    await orgRef.update({
      status,
      status_reason: reason || "",
      status_updated_by: caller.uid,
      updated_at: FieldValue.serverTimestamp(),
    });

    // Write audit log
    await db.collection("admin_logs").add({
      action: `org_status_${status}`,
      organization_id,
      performed_by: caller.email || caller.uid,
      reason: reason || "",
      created_at: FieldValue.serverTimestamp(),
    });

    logger.info(`[updateOrganizationStatus] Org ${organization_id} updated to ${status} by ${caller.uid}`);
    return { success: true, organization_id, status };
  }
);

export interface RecordManualPaymentPayload {
  organization_id: string;
  payment_reference?: string;
  payment_status?: "pending" | "received" | "waived" | "not_required";
  plan_id?: string;
  student_limit?: number;
  teacher_limit?: number;
  activate_now?: boolean;
}

/**
 * 2b. recordManualPayment
 * Super Admin operational action to record manual/offline payment and activate institution.
 * NO online subscription billing or automated payment gateways.
 */
export const recordManualPayment = onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<RecordManualPaymentPayload>) => {
    const caller = await requireAdminUser(request);
    if (caller.role !== "super_admin") {
      throw permissionDeniedError("Only Platform Super Admins can record manual payments and activate institutions.");
    }

    const {
      organization_id,
      payment_reference,
      payment_status = "received",
      plan_id,
      student_limit,
      teacher_limit,
      activate_now = true,
    } = request.data;

    if (!organization_id) {
      throw invalidArgumentError("organization_id is required.");
    }
    const cleanRef = typeof payment_reference === "string" && payment_reference.trim().length > 0
      ? payment_reference.trim()
      : `OWNER-${payment_status.toUpperCase()}-${Date.now()}`;

    const orgRef = db.collection("organizations").doc(organization_id);
    const orgSnap = await orgRef.get();
    if (!orgSnap.exists) {
      throw notFoundError(`Organization '${organization_id}' not found.`);
    }

    const updatePayload: Record<string, any> = {
      payment_status,
      payment_reference: payment_status === "pending" ? "" : cleanRef,
      payment_confirmed_at: payment_status === "pending" ? null : FieldValue.serverTimestamp(),
      activated_by: payment_status === "pending" ? null : caller.uid,
      updated_at: FieldValue.serverTimestamp(),
    };

    if (activate_now) {
      updatePayload.status = "active";
      updatePayload.subscription_status = "active";
    }

    if (plan_id) {
      updatePayload.plan_id = plan_id;
    }
    if (typeof student_limit === "number" && student_limit > 0) {
      updatePayload.student_limit = student_limit;
    }
    if (typeof teacher_limit === "number" && teacher_limit > 0) {
      updatePayload.teacher_limit = teacher_limit;
    }

    await orgRef.update(updatePayload);

    // Audit log
    await db.collection("admin_logs").add({
      action: "record_manual_payment",
      organization_id,
      payment_reference: cleanRef,
      payment_status,
      activated_by: caller.email || caller.uid,
      created_at: FieldValue.serverTimestamp(),
    });

    logger.info(`[recordManualPayment] Recorded payment for org ${organization_id} ref=${cleanRef} by ${caller.uid}`);
    return { success: true, organization_id, payment_status, status: activate_now ? "active" : orgSnap.data()?.status };
  }
);

export interface UpdateOrgSettingsPayload {
  organization_id: string;
  name?: string;
  name_arabic?: string;
  tagline?: string;
  logo_url?: string;
  phone?: string;
  email?: string;
  website?: string;
  whatsapp_channel?: string;
  whatsapp_contact?: string;
  instagram?: string;
  youtube_link?: string;
  telegram_link?: string;
  about_madrasa?: string;
  donation_url?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  timezone?: string;
  primary_color?: string;
  secondary_color?: string;
  upi_id?: string;
  upi_name?: string;
  bank_name?: string;
  account_number?: string;
  ifsc_code?: string;
  account_holder?: string;
  fee_instructions?: string;
  standard_fee?: number;
  monthly_fee?: number;
  donation_content?: string;
  setup_checklist_dismissed?: boolean;
  fee_configured?: boolean;
  auto_approve_verified_students?: boolean;
  razorpay_enabled?: boolean;
  direct_upi_enabled?: boolean;
  min_attendance_percent?: number;
  passing_score_percent?: number;
  fee_due_day?: number;
}

/**
 * 2c. updateOrganizationSettings
 * Allows an institutional Admin to update their own madrasa profile/branding.
 * Strictly prevents modification of platform quotas, status, and payment state.
 */
export const updateOrganizationSettings = onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<UpdateOrgSettingsPayload>) => {
    const caller = await requireAuthenticatedUser(request);
    const { organization_id, ...settings } = request.data;

    if (!organization_id) {
      throw invalidArgumentError("organization_id is required.");
    }

    // Verify caller is admin of this organization OR super_admin
    await assertTenantMember(caller.uid, caller.email, organization_id, ["admin", "super_admin"]);

    const orgRef = db.collection("organizations").doc(organization_id);
    const orgSnap = await orgRef.get();
    if (!orgSnap.exists) {
      throw notFoundError(`Organization '${organization_id}' not found.`);
    }

    const allowedUpdates: Record<string, any> = {
      updated_at: FieldValue.serverTimestamp(),
    };

    if (typeof settings.name === "string" && settings.name.trim().length > 0) allowedUpdates.name = settings.name.trim();
    if (typeof settings.name_arabic === "string") allowedUpdates.name_arabic = settings.name_arabic.trim();
    if (typeof settings.tagline === "string") allowedUpdates.tagline = settings.tagline.trim();
    if (typeof settings.logo_url === "string") allowedUpdates.logo_url = settings.logo_url.trim();
    if (typeof settings.phone === "string") allowedUpdates.phone = settings.phone.trim();
    if (typeof settings.email === "string") allowedUpdates.email = settings.email.trim();
    if (typeof settings.website === "string") allowedUpdates.website = settings.website.trim();
    if (typeof settings.whatsapp_channel === "string") allowedUpdates.whatsapp_channel = settings.whatsapp_channel.trim();
    if (typeof settings.whatsapp_contact === "string") allowedUpdates.whatsapp_contact = settings.whatsapp_contact.trim();
    if (typeof settings.instagram === "string") allowedUpdates.instagram = settings.instagram.trim();
    if (typeof settings.youtube_link === "string") allowedUpdates.youtube_link = settings.youtube_link.trim();
    if (typeof settings.telegram_link === "string") allowedUpdates.telegram_link = settings.telegram_link.trim();
    if (typeof settings.about_madrasa === "string") allowedUpdates.about_madrasa = settings.about_madrasa.trim();
    if (typeof settings.donation_url === "string") allowedUpdates.donation_url = settings.donation_url.trim();
    if (typeof settings.address === "string") allowedUpdates.address = settings.address.trim();
    if (typeof settings.city === "string") allowedUpdates.city = settings.city.trim();
    if (typeof settings.state === "string") allowedUpdates.state = settings.state.trim();
    if (typeof settings.country === "string") allowedUpdates.country = settings.country.trim();
    if (typeof settings.timezone === "string") allowedUpdates.timezone = settings.timezone.trim();
    if (typeof settings.primary_color === "string") allowedUpdates.primary_color = settings.primary_color.trim();
    if (typeof settings.secondary_color === "string") allowedUpdates.secondary_color = settings.secondary_color.trim();
    if (typeof settings.upi_id === "string") allowedUpdates.upi_id = settings.upi_id.trim();
    if (typeof settings.upi_name === "string") allowedUpdates.upi_name = settings.upi_name.trim();
    if (typeof settings.bank_name === "string") allowedUpdates.bank_name = settings.bank_name.trim();
    if (typeof settings.account_number === "string") allowedUpdates.account_number = settings.account_number.trim();
    if (typeof settings.ifsc_code === "string") allowedUpdates.ifsc_code = settings.ifsc_code.trim().toUpperCase();
    if (typeof settings.account_holder === "string") allowedUpdates.account_holder = settings.account_holder.trim();
    if (typeof settings.fee_instructions === "string") allowedUpdates.fee_instructions = settings.fee_instructions.trim();
    const rawMonthlyFee = typeof settings.standard_fee === "number" ? settings.standard_fee : settings.monthly_fee;
    if (typeof rawMonthlyFee === "number" && Number.isFinite(rawMonthlyFee) && rawMonthlyFee >= 0 && rawMonthlyFee <= 1000000) {
      const normalizedFee = Math.round(rawMonthlyFee);
      allowedUpdates.standard_fee = normalizedFee;
      allowedUpdates.monthly_fee = normalizedFee;
    }
    if (typeof settings.donation_content === "string") {
      allowedUpdates.donation_content = settings.donation_content.trim().slice(0, 2000);
    }
    if (typeof settings.setup_checklist_dismissed === "boolean") allowedUpdates.setup_checklist_dismissed = settings.setup_checklist_dismissed;
    if (typeof settings.fee_configured === "boolean") allowedUpdates.fee_configured = settings.fee_configured;
    if (typeof settings.auto_approve_verified_students === "boolean") {
      allowedUpdates.auto_approve_verified_students = settings.auto_approve_verified_students;
    }
    if (typeof settings.razorpay_enabled === "boolean") {
      allowedUpdates.razorpay_enabled = settings.razorpay_enabled;
    }
    if (typeof settings.direct_upi_enabled === "boolean") {
      allowedUpdates.direct_upi_enabled = settings.direct_upi_enabled;
    }
    if (
      typeof settings.min_attendance_percent === "number" &&
      Number.isFinite(settings.min_attendance_percent) &&
      settings.min_attendance_percent >= 0 &&
      settings.min_attendance_percent <= 100
    ) {
      allowedUpdates.min_attendance_percent = Math.round(settings.min_attendance_percent);
    }
    if (
      typeof settings.passing_score_percent === "number" &&
      Number.isFinite(settings.passing_score_percent) &&
      settings.passing_score_percent >= 0 &&
      settings.passing_score_percent <= 100
    ) {
      allowedUpdates.passing_score_percent = Math.round(settings.passing_score_percent);
    }
    if (
      typeof settings.fee_due_day === "number" &&
      Number.isInteger(settings.fee_due_day) &&
      settings.fee_due_day >= 1 &&
      settings.fee_due_day <= 28
    ) {
      allowedUpdates.fee_due_day = settings.fee_due_day;
    }

    await orgRef.update(allowedUpdates);

    // Dual-write sensitive billing & contact PII into private subcollection (readable only by approved org members).
    // Note: Keep legacy doc fields until Play Store v1.0.34/v1.0.37 clients migrate to reading private/billing.
    const privateBillingUpdates: Record<string, any> = {};
    for (const k of [
      "phone",
      "email",
      "address",
      "upi_id",
      "upi_name",
      "bank_name",
      "account_number",
      "ifsc_code",
      "account_holder",
      "fee_instructions",
    ]) {
      if (k in allowedUpdates) {
        privateBillingUpdates[k] = allowedUpdates[k];
      }
    }
    if (Object.keys(privateBillingUpdates).length > 0) {
      privateBillingUpdates.updated_at = FieldValue.serverTimestamp();
      await orgRef.collection("private").doc("billing").set(privateBillingUpdates, { merge: true });
    }

    logger.info(`[updateOrganizationSettings] Org ${organization_id} settings updated by ${caller.uid}`);
    return { success: true, organization_id, updated: allowedUpdates };
  }
);

/**
 * 3. bulkImportStudents
 * Server-side validated bulk intake for student rosters.
 * Performs strict validation on format, uniqueness, and org membership.
 */
export const bulkImportStudents = onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<BulkImportPayload>) => {
    const caller = await requireAuthenticatedUser(request);
    const { organization_id, students } = request.data;

    if (!organization_id || !Array.isArray(students) || students.length === 0) {
      throw invalidArgumentError("organization_id and a non-empty students list are required.");
    }

    // Verify caller is admin of this organization OR super_admin
    await assertTenantMember(caller.uid, caller.email, organization_id, ["admin", "super_admin"]);

    // Verify Organization is active
    const orgSnap = await db.collection("organizations").doc(organization_id).get();
    if (!orgSnap.exists) {
      throw notFoundError(`Organization '${organization_id}' not found.`);
    }
    const orgData = orgSnap.data();
    if (orgData?.status === "suspended" || orgData?.status === "archived") {
      throw permissionDeniedError(`Cannot import into ${orgData?.status} organization.`);
    }

    logger.info(`[bulkImportStudents] Importing ${students.length} rows for org=${organization_id} by=${caller.uid}`);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const phoneRegex = /^\+?[0-9]{7,15}$/;

    const rowErrors: Array<{ row: number; name: string; error: string }> = [];
    const validRows: BulkStudentRow[] = [];
    const seenIdentifiers = new Set<string>();

    for (let i = 0; i < students.length; i++) {
      const rowNum = i + 1;
      const row = students[i];

      if (!row.name || typeof row.name !== "string" || row.name.trim().length === 0) {
        rowErrors.push({ row: rowNum, name: "", error: "Missing required student name." });
        continue;
      }

      const cleanName = row.name.trim();
      const cleanEmail = row.email ? row.email.trim().toLowerCase() : "";
      const cleanPhone = row.phone ? row.phone.trim().replace(/[\s-]/g, "") : "";

      if (!cleanEmail && !cleanPhone) {
        rowErrors.push({ row: rowNum, name: cleanName, error: "At least one contact method (email or phone) is required." });
        continue;
      }

      if (cleanEmail && !emailRegex.test(cleanEmail)) {
        rowErrors.push({ row: rowNum, name: cleanName, error: `Invalid email format: '${cleanEmail}'.` });
        continue;
      }

      if (cleanPhone && !phoneRegex.test(cleanPhone)) {
        rowErrors.push({ row: rowNum, name: cleanName, error: `Invalid phone format: '${cleanPhone}'. Expected 7-15 digits.` });
        continue;
      }

      const identifierKey = cleanEmail || cleanPhone;
      if (seenIdentifiers.has(identifierKey)) {
        rowErrors.push({ row: rowNum, name: cleanName, error: `Duplicate in import file: '${identifierKey}'.` });
        continue;
      }
      seenIdentifiers.add(identifierKey);

      validRows.push({
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        guardian_name: row.guardian_name ? row.guardian_name.trim() : "",
        guardian_phone: row.guardian_phone ? row.guardian_phone.trim() : "",
        course_id: row.course_id ? row.course_id.trim() : "",
        course_name: row.course_name ? row.course_name.trim() : "",
      });
    }

    // Process valid rows in batched chunks
    let importedCount = 0;
    const BATCH_SIZE = 100;

    for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
      const chunk = validRows.slice(i, i + BATCH_SIZE);
      const batch = db.batch();

      for (const student of chunk) {
        // Optional class enrollment: verify course belongs to target org BEFORE writing user/membership
        let validatedCourseOrgOk = true;
        if (student.course_id) {
          const courseSnap = await db.collection("courses").doc(student.course_id).get();
          const courseOrg = courseSnap.exists
            ? String(courseSnap.data()?.organization_id || "mslb-main").trim() || "mslb-main"
            : "";
          if (!courseSnap.exists || courseOrg !== organization_id) {
            validatedCourseOrgOk = false;
            rowErrors.push({
              row: importedCount + rowErrors.length + 1,
              name: student.name,
              error: `Course '${student.course_id}' does not belong to organization '${organization_id}'.`,
            });
          }
        }
        if (!validatedCourseOrgOk) continue;

        // Deterministic synthetic student id for roster tracking
        const idSeed = (student.email || student.phone || `${Date.now()}_${Math.random()}`).replace(/[^a-z0-9]/gi, "_");
        const studentDocId = `student_${organization_id}_${idSeed}`;
        const studentRef = db.collection("users").doc(studentDocId);

        batch.set(
          studentRef,
          {
            uid: studentDocId,
            name: student.name,
            email: student.email || "",
            phone: student.phone || "",
            guardian_name: student.guardian_name || "",
            guardian_phone: student.guardian_phone || "",
            role: "student",
            status: "approved",
            organization_id,
            imported_by: caller.uid,
            imported_at: FieldValue.serverTimestamp(),
            created_at: FieldValue.serverTimestamp(),
            updated_at: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        // Sync tenant-scoped searchable public profile
        batch.set(
          db.collection("public_profiles").doc(studentDocId),
          {
            uid: studentDocId,
            name: student.name,
            role: "student",
            status: "approved",
            organization_id,
            searchable: true,
            is_active: true,
            photo_url: "",
            avatar: "person",
            updated_at: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        // Provision organization membership using canonical {orgId}_{uid} key
        const membershipRef = db.collection("organization_memberships").doc(`${organization_id}_${studentDocId}`);
        batch.set(
          membershipRef,
          {
            organization_id,
            user_id: studentDocId,
            role: "student",
            status: "active",
            joined_at: FieldValue.serverTimestamp(),
            created_at: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        // Optional class enrollment (already validated against target organization above)
        if (student.course_id) {
          const enrollmentRef = db.collection("enrollments").doc(`${studentDocId}:${student.course_id}`);
          batch.set(
            enrollmentRef,
            {
              user_id: studentDocId,
              course_id: student.course_id,
              organization_id,
              status: "active",
              user_name: student.name,
              user_email: student.email || "",
              course_name: student.course_name || "",
              enrolled_at: FieldValue.serverTimestamp(),
              created_at: FieldValue.serverTimestamp(),
              updated_at: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        importedCount++;
      }

      await batch.commit();
    }

    logger.info(`[bulkImportStudents] Completed org=${organization_id}: total=${students.length} imported=${importedCount} errors=${rowErrors.length}`);

    return {
      success: true,
      total_rows: students.length,
      imported_count: importedCount,
      failed_count: rowErrors.length,
      errors: rowErrors,
    };
  }
);

/**
 * 4. inviteUserToOrganization
 * Securely generate an institutional invitation link or record.
 */
export const inviteUserToOrganization = onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<InviteUserPayload>) => {
    const caller = await requireAuthenticatedUser(request);
    const { organization_id, email, phone, name, role } = request.data;

    if (!organization_id || !name || !role) {
      throw invalidArgumentError("organization_id, name, and role are required.");
    }

    if (!email && !phone) {
      throw invalidArgumentError("Either email or phone is required for invitation.");
    }

    // Role safety: caller cannot create super_admin via invitation
    if ((role as string) === "super_admin") {
      throw permissionDeniedError("Cannot invite platform super_admins.");
    }


    // Verify caller is admin of this organization OR super_admin
    await assertTenantMember(caller.uid, caller.email, organization_id, ["admin", "super_admin"]);

    const inviteRef = await db.collection("organization_invitations").add({
      organization_id,
      name: name.trim(),
      email: email ? email.trim().toLowerCase() : "",
      phone: phone ? phone.trim() : "",
      role,
      status: "pending",
      invited_by: caller.uid,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      created_at: FieldValue.serverTimestamp(),
    });

    logger.info(`[inviteUserToOrganization] Created invite ${inviteRef.id} for ${email || phone} to org ${organization_id}`);
    return { success: true, invite_id: inviteRef.id, organization_id, role };
  }
);
