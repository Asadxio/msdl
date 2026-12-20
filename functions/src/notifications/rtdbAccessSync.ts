/**
 * RTDB Security Metadata Sync (WS05 + Phase 2 Suspension Revocation)
 *
 * Syncs authoritative Firestore /chats/{chatId} participant lists,
 * /users/{uid} approval/suspension status, and /organization_memberships
 * into Firebase Realtime Database under server-only nodes (/chat_access, /user_access)
 * so suspended, deactivated, or removed users lose RTDB chat/presence access promptly.
 */
import { https, logger } from "firebase-functions/v2";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { db, rtdb } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { assertTenantMember } from "../shared/tenantAuth";
import { invalidArgumentError, notFoundError, permissionDeniedError } from "../shared/errors";

function buildChatAccessRecord(chatData: FirebaseFirestore.DocumentData): Record<string, any> {
  const orgId =
    typeof chatData.organization_id === "string" && chatData.organization_id.trim()
      ? chatData.organization_id.trim()
      : "mslb-main";
  const participantsMap: Record<string, boolean> = {};
  if (Array.isArray(chatData.participants)) {
    for (const p of chatData.participants) {
      if (typeof p === "string" && p.trim()) {
        participantsMap[p.trim()] = true;
      }
    }
  }
  return {
    organization_id: orgId,
    is_broadcast: Boolean(chatData.is_broadcast || chatData.type === "broadcast"),
    participants: participantsMap,
    updated_at: Date.now(),
  };
}

/**
 * Removes or restores a user's participant flag across all matching RTDB chat_access entries.
 */
export async function syncUserChatsRtdbParticipation(
  uid: string,
  allowed: boolean,
  filterOrgId?: string
): Promise<number> {
  const cleanUid = (uid || "").trim();
  if (!cleanUid) return 0;

  const chatsSnap = await db
    .collection("chats")
    .where("participants", "array-contains", cleanUid)
    .get();

  if (chatsSnap.empty) return 0;

  const updates: Record<string, boolean | null> = {};
  let touched = 0;

  for (const chatDoc of chatsSnap.docs) {
    const data = chatDoc.data();
    const chatOrg =
      typeof data.organization_id === "string" && data.organization_id.trim()
        ? data.organization_id.trim()
        : "mslb-main";

    if (filterOrgId && chatOrg !== filterOrgId) {
      continue;
    }

    updates[`chat_access/${chatDoc.id}/participants/${cleanUid}`] = allowed ? true : null;
    touched += 1;
  }

  if (touched > 0) {
    await rtdb.ref().update(updates);
  }
  return touched;
}

export const onChatWrittenSyncRtdb = onDocumentWritten(
  { document: "chats/{chatId}", region: "us-central1" },
  async (event) => {
    const chatId = event.params.chatId;
    const afterData = event.data?.after?.data();
    const accessRef = rtdb.ref(`chat_access/${chatId}`);

    if (!afterData) {
      await accessRef.remove();
      return;
    }

    await accessRef.set(buildChatAccessRecord(afterData));
  }
);

export const onUserWrittenSyncRtdb = onDocumentWritten(
  { document: "users/{uid}", region: "us-central1" },
  async (event) => {
    const uid = event.params.uid;
    const afterData = event.data?.after?.data();
    const userAccessRef = rtdb.ref(`user_access/${uid}`);

    if (!afterData) {
      await Promise.all([
        userAccessRef.remove(),
        syncUserChatsRtdbParticipation(uid, false),
        rtdb.ref(`status/${uid}`).remove(),
      ]);
      return;
    }

    const orgId =
      typeof afterData.organization_id === "string" && afterData.organization_id.trim()
        ? afterData.organization_id.trim()
        : "mslb-main";
    const status = String(afterData.status || "pending").trim().toLowerCase();
    const approved = status === "approved" || status === "active";

    await Promise.all([
      userAccessRef.set({
        org: orgId,
        approved,
        status,
        role: String(afterData.role || "student"),
        updated_at: Date.now(),
      }),
      syncUserChatsRtdbParticipation(uid, approved),
    ]);

    if (!approved) {
      await rtdb.ref(`status/${uid}`).set({
        state: "offline",
        last_changed: Date.now(),
      }).catch(() => {});
    }
  }
);

/**
 * Synchronizes organization_memberships status changes (suspend, revoke, delete)
 * into RTDB user_access and chat_access immediately.
 */
export const onMembershipWrittenSyncRtdb = onDocumentWritten(
  { document: "organization_memberships/{membershipId}", region: "us-central1" },
  async (event) => {
    const afterData = event.data?.after?.data();
    const beforeData = event.data?.before?.data();
    const sourceData = afterData || beforeData;
    if (!sourceData) return;

    const uid = typeof sourceData.user_id === "string" ? sourceData.user_id.trim() : "";
    const orgId = typeof sourceData.organization_id === "string" ? sourceData.organization_id.trim() : "";
    if (!uid || !orgId) return;

    const memberStatus = afterData ? String(afterData.status || "active").trim().toLowerCase() : "deleted";
    const isActiveMember = Boolean(afterData && memberStatus === "active");

    await syncUserChatsRtdbParticipation(uid, isActiveMember, orgId);

    const userSnap = await db.collection("users").doc(uid).get().catch(() => null);
    const userOrg =
      userSnap?.exists && typeof userSnap.data()?.organization_id === "string"
        ? userSnap.data()!.organization_id.trim()
        : "";
    const userStatus = userSnap?.exists ? String(userSnap.data()?.status || "pending").toLowerCase() : "pending";
    const userApproved = userStatus === "approved" || userStatus === "active";

    if (!userOrg || userOrg === orgId) {
      await rtdb.ref(`user_access/${uid}`).set({
        org: orgId,
        approved: isActiveMember && userApproved,
        status: isActiveMember ? userStatus : memberStatus,
        role: String(afterData?.role || userSnap?.data()?.role || "student"),
        updated_at: Date.now(),
      });
    }
  }
);

/**
 * On-demand authoritative sync callable for legacy/existing chats so opening
 * any authorized Firestore chat populates /chat_access/{chatId} cleanly.
 */
export const syncMyChatRtdbAccess = https.onCall(
  { region: "us-central1" },
  async (request) => {
    const caller = await requireAuthenticatedUser(request);
    const chatId = typeof request.data?.chatId === "string" ? request.data.chatId.trim() : "";
    if (!chatId) {
      throw invalidArgumentError("chatId is required.");
    }

    const chatSnap = await db.collection("chats").doc(chatId).get();
    if (!chatSnap.exists) {
      throw notFoundError("Chat not found.");
    }

    const chatData = chatSnap.data()!;
    const participants: string[] = Array.isArray(chatData.participants) ? chatData.participants : [];
    const chatOrg = String(chatData.organization_id || "mslb-main").trim() || "mslb-main";

    // Enforce active tenant membership and verified account state
    const membership = await assertTenantMember(
      caller.uid,
      caller.email,
      chatOrg,
      ["student", "teacher", "assistant_teacher", "moderator", "admin", "super_admin"],
      {
        emailVerified: caller.emailVerified,
        customClaims: request.auth?.token as Record<string, unknown> | undefined,
      }
    );

    const isSameOrgAdmin = membership.role === "admin" || membership.role === "super_admin";
    if (!participants.includes(caller.uid) && !isSameOrgAdmin) {
      throw permissionDeniedError("Not authorized to sync RTDB access for this chat.");
    }

    await Promise.all([
      rtdb.ref(`chat_access/${chatId}`).set(buildChatAccessRecord(chatData)),
      rtdb.ref(`user_access/${caller.uid}`).set({
        org: chatOrg,
        approved: true,
        role: membership.role,
        updated_at: Date.now(),
      }),
    ]);

    logger.info(`[syncMyChatRtdbAccess] Synced RTDB access for chatId=${chatId}, uid=${caller.uid}`);
    return { success: true };
  }
);
