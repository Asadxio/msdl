/**
 * RTDB Security Metadata Sync (WS05 Critical RTDB Containment)
 *
 * Syncs authoritative Firestore /chats/{chatId} participant lists and
 * /users/{uid} org/approval status into Firebase Realtime Database under
 * server-only nodes (/chat_access, /user_access) so RTDB security rules
 * can enforce strict participant & tenant boundaries without trusting clients.
 */
import { https, logger } from "firebase-functions/v2";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { db, rtdb } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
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
      await userAccessRef.remove();
      return;
    }

    const orgId =
      typeof afterData.organization_id === "string" && afterData.organization_id.trim()
        ? afterData.organization_id.trim()
        : "mslb-main";
    const status = String(afterData.status || "pending");

    await userAccessRef.set({
      org: orgId,
      approved: status === "approved" || status === "active",
      role: String(afterData.role || "student"),
      updated_at: Date.now(),
    });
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
    const callerOrg = String(caller.organization_id || "mslb-main").trim() || "mslb-main";
    const isSameOrgAdmin = caller.role === "admin" && chatOrg === callerOrg;
    const isSuperAdmin = caller.role === "super_admin";
    if (!participants.includes(caller.uid) && !isSameOrgAdmin && !isSuperAdmin) {
      throw permissionDeniedError("Not authorized to sync RTDB access for this chat.");
    }

    await Promise.all([
      rtdb.ref(`chat_access/${chatId}`).set(buildChatAccessRecord(chatData)),
      rtdb.ref(`user_access/${caller.uid}`).set({
        org: caller.organization_id || "mslb-main",
        approved: true,
        role: caller.role,
        updated_at: Date.now(),
      }),
    ]);

    logger.info(`[syncMyChatRtdbAccess] Synced RTDB access for chatId=${chatId}, uid=${caller.uid}`);
    return { success: true };
  }
);
