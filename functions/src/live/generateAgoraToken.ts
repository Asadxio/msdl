import { createHmac } from "node:crypto";
import { deflateSync } from "node:zlib";
import { onCall, CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { db } from "../config/admin";
import { AGORA_CREDENTIALS_JSON } from "../config/secrets";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { assertOrgOperational, assertTenantMember } from "../shared/tenantAuth";
import { invalidArgumentError, notFoundError, permissionDeniedError, internalError } from "../shared/errors";

interface GenerateAgoraTokenRequest {
  classId: string;
  organizationId?: string;
  uid?: number;
  preferredAppId?: string;
}

interface GenerateAgoraTokenResponse {
  appId: string;
  token: string;
  channelName: string;
  uid: number;
  expireSeconds: number;
}

interface AgoraServerAccount {
  appId: string;
  appCertificate: string;
  label?: string;
}

class ByteBuf {
  private chunks: Buffer[] = [];

  putUint16(v: number): this {
    const b = Buffer.allocUnsafe(2);
    b.writeUInt16LE(v, 0);
    this.chunks.push(b);
    return this;
  }

  putUint32(v: number): this {
    const b = Buffer.allocUnsafe(4);
    b.writeUInt32LE(v, 0);
    this.chunks.push(b);
    return this;
  }

  putBytes(b: Buffer): this {
    this.putUint16(b.length);
    this.chunks.push(b);
    return this;
  }

  putString(s: string): this {
    return this.putBytes(Buffer.from(s, "utf8"));
  }

  putTreeMapUInt32(map: Record<number, number>): this {
    const keys = Object.keys(map)
      .map(Number)
      .sort((a, b) => a - b);
    this.putUint16(keys.length);
    for (const k of keys) {
      this.putUint16(k);
      this.putUint32(map[k]);
    }
    return this;
  }

  pack(): Buffer {
    return Buffer.concat(this.chunks);
  }
}

export function buildAgoraAccessToken007(params: {
  appId: string;
  appCertificate: string;
  channelName: string;
  uid: number;
  expireSeconds?: number;
  canPublishAudio?: boolean;
}): string {
  const {
    appId,
    appCertificate,
    channelName,
    uid,
    expireSeconds = 14400, // 4 hours per class token
    canPublishAudio = true,
  } = params;

  const issueTs = Math.floor(Date.now() / 1000);
  const salt = Math.floor(Math.random() * 99999999) + 1;

  const issueTsBuf = new ByteBuf().putUint32(issueTs).pack();
  let signing = createHmac("sha256", issueTsBuf).update(appCertificate.trim(), "utf8").digest();
  const saltBuf = new ByteBuf().putUint32(salt).pack();
  signing = createHmac("sha256", saltBuf).update(signing).digest();

  const serviceTypeBuf = new ByteBuf().putUint16(1).pack();
  const privileges: Record<number, number> = {
    1: expireSeconds, // kPrivilegeJoinChannel
  };
  if (canPublishAudio) {
    privileges[2] = expireSeconds; // kPrivilegePublishAudioStream
    privileges[4] = expireSeconds; // kPrivilegePublishDataStream
  }
  const privBuf = new ByteBuf().putTreeMapUInt32(privileges).pack();
  const uidStr = uid === 0 ? "" : String(uid);
  const rtcPayloadBuf = new ByteBuf().putString(channelName).putString(uidStr).pack();
  const serviceRtcPack = Buffer.concat([serviceTypeBuf, privBuf, rtcPayloadBuf]);

  const headerBuf = new ByteBuf()
    .putString(appId.trim())
    .putUint32(issueTs)
    .putUint32(expireSeconds)
    .putUint32(salt)
    .putUint16(1)
    .pack();
  const signingInfo = Buffer.concat([headerBuf, serviceRtcPack]);
  const signature = createHmac("sha256", signing).update(signingInfo).digest();

  const content = Buffer.concat([new ByteBuf().putBytes(signature).pack(), signingInfo]);
  const compressed = deflateSync(content);
  return "007" + compressed.toString("base64");
}

function formatScopedChannelName(classId: string, organizationId: string): string {
  const cleanClass = (classId || "live_general").replace(/[^a-zA-Z0-9_]/g, "_");
  if (!organizationId || organizationId === "mslb-main") {
    return `mslb_${cleanClass}`.slice(0, 64);
  }
  const cleanOrg = organizationId.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 18);
  return `org_${cleanOrg}_${cleanClass}`.slice(0, 64);
}

function loadAgoraAccounts(): AgoraServerAccount[] {
  const raw = AGORA_CREDENTIALS_JSON.value();
  const parsed = JSON.parse(raw) as AgoraServerAccount[];
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("AGORA_CREDENTIALS_JSON secret is empty or malformed.");
  }
  return parsed.filter((a) => Boolean(a?.appId && a?.appCertificate));
}

export const generateAgoraToken = onCall(
  {
    region: "us-central1",
    secrets: [AGORA_CREDENTIALS_JSON],
  },
  async (request: CallableRequest<GenerateAgoraTokenRequest>): Promise<GenerateAgoraTokenResponse> => {
    const caller = await requireAuthenticatedUser(request);

    const classId = typeof request.data?.classId === "string" ? request.data.classId.trim() : "";
    if (!classId) {
      throw invalidArgumentError("classId is required.");
    }

    let targetOrg = typeof request.data?.organizationId === "string" && request.data.organizationId.trim()
      ? request.data.organizationId.trim()
      : caller.organization_id || "mslb-main";

    const classSnap = await db.collection("live_classes").doc(classId).get();
    if (!classSnap.exists) {
      throw notFoundError("Live class not found.");
    }
    const classData = classSnap.data() || {};
    const classOrg = String(classData.organization_id || "mslb-main").trim() || "mslb-main";
    if (caller.role !== "super_admin" && classOrg !== targetOrg) {
      throw permissionDeniedError("Cross-organization live class access denied.");
    }
    targetOrg = classOrg;

    await assertOrgOperational(targetOrg);
    const membership = await assertTenantMember(
      caller.uid,
      caller.email,
      targetOrg,
      ["student", "teacher", "assistant_teacher", "moderator", "admin", "super_admin"],
      {
        emailVerified: caller.emailVerified,
        customClaims: request.auth?.token as Record<string, unknown> | undefined,
      }
    );

    const courseId = String(classData.course_id || "").trim();
    const role = String(membership.role || caller.role || "student").toLowerCase();
    const isAdminOrMod = role === "admin" || role === "super_admin" || role === "moderator";
    const isTeacherRole = role === "teacher" || role === "assistant_teacher";
    let canPublishAudio = true;

    if (!isAdminOrMod) {
      if (isTeacherRole) {
        const isHostTeacher = String(classData.teacher_id || "").trim() === caller.uid;
        let isAssignedToCourse = isHostTeacher;
        if (!isAssignedToCourse && courseId) {
          const [courseSnap, teacherSnap] = await Promise.all([
            db.collection("courses").doc(courseId).get(),
            db.collection("teachers").doc(caller.uid).get(),
          ]);
          const courseData = courseSnap.exists ? (courseSnap.data() || {}) : {};
          const tData = teacherSnap.exists ? (teacherSnap.data() || {}) : {};
          const assignedTeachers = Array.isArray(courseData.assigned_teachers) ? courseData.assigned_teachers : [];
          const subjects = Array.isArray(courseData.subjects) ? courseData.subjects : [];
          const teacherCourses = [
            ...(Array.isArray(tData.assigned_courses) ? tData.assigned_courses : []),
            ...(Array.isArray(tData.courses) ? tData.courses : []),
          ].map((v) => String(v || "").trim());
          isAssignedToCourse =
            String(courseData.teacher_id || "").trim() === caller.uid ||
            assignedTeachers.includes(caller.uid) ||
            subjects.some((s: any) => String(s?.teacher_id || "").trim() === caller.uid) ||
            teacherCourses.includes(courseId);
        }
        if (!isAssignedToCourse) {
          throw permissionDeniedError("Only the assigned teacher or an admin can join this live class.");
        }
      } else {
        if (!courseId) {
          throw permissionDeniedError("This live class is missing an associated course.");
        }
        const enrollSnap = await db.collection("enrollments").doc(`${caller.uid}:${courseId}`).get();
        const enrollData = enrollSnap.exists ? (enrollSnap.data() || {}) : {};
        const enrollStatus = String(enrollData.status || "").toLowerCase();
        const isEnrolled = enrollSnap.exists && (enrollStatus === "active" || enrollStatus === "completed");
        if (!isEnrolled) {
          throw permissionDeniedError("You must be actively enrolled in this course to join the live class.");
        }
        const participantSnap = await db
          .collection("live_classes")
          .doc(classId)
          .collection("participants")
          .doc(caller.uid)
          .get();
        const forceMuted = Boolean(participantSnap.exists && participantSnap.data()?.force_muted === true);
        canPublishAudio = !(
          classData.audio_muted_all === true ||
          classData.privacy_shield_active === true ||
          forceMuted
        );
      }
    }

    let accounts: AgoraServerAccount[];
    try {
      accounts = loadAgoraAccounts();
    } catch (err: any) {
      logger.error("[generateAgoraToken] Secret config error:", err?.message || err);
      throw internalError("Voice classroom credentials unavailable.");
    }

    const preferredAppId = typeof request.data?.preferredAppId === "string"
      ? request.data.preferredAppId.trim().toLowerCase()
      : "";
    const selected = (preferredAppId && accounts.find((a) => a.appId.toLowerCase() === preferredAppId)) || accounts[0];

    const uid = typeof request.data?.uid === "number" && Number.isFinite(request.data.uid) && request.data.uid > 0
      ? Math.floor(request.data.uid)
      : Math.floor(Math.random() * 89999999) + 100000;

    const channelName = formatScopedChannelName(classId, targetOrg);
    const expireSeconds = 14400;
    const token = buildAgoraAccessToken007({
      appId: selected.appId,
      appCertificate: selected.appCertificate,
      channelName,
      uid,
      expireSeconds,
      canPublishAudio,
    });

    logger.info(`[generateAgoraToken] Issued token org=${targetOrg} classId=${classId} uid=${caller.uid}`);
    return {
      appId: selected.appId,
      token,
      channelName,
      uid,
      expireSeconds,
    };
  }
);
