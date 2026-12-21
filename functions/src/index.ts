import { setGlobalOptions } from "firebase-functions/v2";

/**
 * Configure global options for all Cloud Functions v2 (62 total exports).
 * cpu: 'gcf_gen1' (0.166 vCPU for 256MB) keeps single-instance steady usage
 * at ~10.3 vCPU across all 62 functions; deploy sequentially via
 * `node scripts/deployBatches.js --apply` so revision overlap never exceeds
 * the GCP us-central1 regional vCPU quota.
 */
setGlobalOptions({
  region: "us-central1",
  cpu: "gcf_gen1",
  maxInstances: 10,
});
export { sendNotification } from "./notifications/sendNotification";
export { getQuizQuestions } from "./quiz/getQuizQuestions";
export { getQuizCategoryCounts } from "./quiz/getQuizCategoryCounts";
export { submitQuiz } from "./quiz/submitQuiz";
export { razorpayWebhook } from "./payments/razorpayWebhook";
export { createRazorpayOrder } from "./payments/createRazorpayOrder";
export { verifyRazorpayPayment } from "./payments/verifyRazorpayPayment";
/** @deprecated Phase 8: Maintained for legacy fallback; unused in modern automated online fees flow */
export { submitPaymentReference } from "./payments/submitPaymentReference";
export { adminPaymentAction } from "./payments/adminPaymentAction";
export { adminRefundPayment } from "./payments/adminRefundPayment";
export { enrollInFreeCourse } from "./payments/enrollInFreeCourse";
export { generateCertificate } from "./certificates/generateCertificate";
export { createStatusCheck } from "./status/statusChecks";

export { reactToStatus } from "./status/reactToStatus";

// ─── P0.1: Secure AI Gateway (Gemini key in Secret Manager — NOT in APK) ───────
export { askAITutor } from "./ai/askAITutor";
export { generateAIFlashcards } from "./ai/generateAIFlashcards";
export { generateAIQuiz } from "./ai/generateAIQuiz";

// ─── Phase 50/51: Multi-Tenant SaaS Organizations ─────────────────────────────
export {
  createOrganization,
  updateOrganizationStatus,
  recordManualPayment,
  updateOrganizationSettings,
  bulkImportStudents,
  inviteUserToOrganization,
} from "./organizations/organizationService";

// ─── Phase 65: New Student Welcome Message & Onboarding Communication ────────
export {
  onUserCreatedWelcomeTrigger,
  retryStudentWelcomeMessage,
  getWhatsAppProviderHealthCallable,
} from "./onboarding/welcomeCommunication";

// ─── Phase 74: Production Course Delete Safety (13 Dependency Checks) ───────────
export { deleteCourse } from "./courses/deleteCourse";

// ─── Teacher Claim / Access Code System ───────────────────────────────────────
export { claimTeacherAccessCode } from "./teachers/claimTeacherAccessCode";
export { createOrganizationTeacher } from "./teachers/createOrganizationTeacher";

// ─── Phase 78: End-to-End Automated Notification Triggers ───────────────────
export {
  onUserApprovalTrigger,
  onSubmissionWrittenTrigger,
  onLiveClassWrittenTrigger,
  onLessonWrittenTrigger,
  onAssignmentCreatedTrigger,
  onCertificateIssuedTrigger,
  onPaymentSubmittedNotifyAdminsTrigger,
  onPrivacyRequestCreatedAlertTrigger,
  onPendingStudentSignupNotifyAdminsTrigger,
} from "./notifications/notificationTriggers";

// ─── Phase 79: User Data & Play Store Account Deletion Compliance ─────────────
export { processAccountDeletion } from "./privacy/processAccountDeletion";
export { submitSignedInDeletionRequest } from "./privacy/submitSignedInDeletionRequest";
export {
  initiatePublicDeletionVerification,
  verifyPublicDeletionRequest,
} from "./privacy/publicVerification";

// ─── Master Remediation Phase 1: Attendance Batch, Recording Access & RTDB Sync ─
export { markCourseAttendanceBatch } from "./attendance/markCourseAttendanceBatch";
export {
  getRecordingPlaybackUrl,
  getProtectedMediaUrl,
  setRecordingPublishState,
  deleteRecordingSecurely,
} from "./recordings/recordingAccess";
export {
  onChatWrittenSyncRtdb,
  onUserWrittenSyncRtdb,
  onMembershipWrittenSyncRtdb,
  syncMyChatRtdbAccess,
} from "./notifications/rtdbAccessSync";

// ─── Batch 3: Server-Side Agora RTC Token Generator ──────────────────────────
export { generateAgoraToken } from "./live/generateAgoraToken";

// ─── Phase 2 Security: Server-Authoritative Custom Claims ────────────────────
export {
  syncUserCustomClaims,
  refreshMyPrivilegedClaims,
} from "./auth/customClaims";

// ─── Batch 5: Suffah Portal Lead Capture ─────────────────────────────────────
export { submitMadrasaLead } from "./leads/submitMadrasaLead";

// ─── Phase 2.1 Security: Server-Authoritative User Admin & Moderation ─────────
export {
  adminManageUser,
  adminBulkUpdateUsersStatus,
  moderateUserAction,
} from "./users/manageUserAdmin";

// ─── v1.0.31 Settings Hardening: Sessions, Platform Config, Profile & Hours ──
export { revokeMySessions } from "./auth/revokeMySessions";
export { updatePlatformConfig } from "./platform/platformConfig";
export { updateMyProfile } from "./users/updateMyProfile";
export { updateTeacherAvailability } from "./teachers/updateTeacherAvailability";


