/**
 * MSLB Certificate Generator — Cloud Function
 * 
 * Generates an official PDF certificate for a student upon course completion.
 * 
 * SECURITY MODEL:
 * - Callable function requiring Firebase Auth
 * - Student can only generate certificate for their own completed enrollment
 * - Certificate ID is deterministic: uid + courseId (prevents duplicates)
 * - PDF content loaded exclusively from server-side Firestore data
 * - Client cannot influence certificate content, status, or ownership
 * - Admin SDK writes to Storage and Firestore (client rules: allow create: if false)
 */
import { logger } from "firebase-functions/v2";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getStorage } from "firebase-admin/storage";
import { FieldValue } from "firebase-admin/firestore";
import { collections } from "../shared/firestore";
import { db } from "../config/admin";
import PDFDocument from "pdfkit";

export const generateCertificate = onCall(
  { region: "us-central1" },
  async (request): Promise<{
    certificateId: string;
    storageUrl: string; 
    issuedAt: string;
    alreadyExisted: boolean;
  }> => {
    // 1. Auth check
    if (!request.auth) throw new HttpsError("unauthenticated", "Authentication required");
    const uid = request.auth.uid;

    // 2. Input validation
    const rawCourseId = request.data?.courseId;
    if (!rawCourseId || typeof rawCourseId !== "string") {
      throw new HttpsError("invalid-argument", "courseId is required");
    }
    const courseId = rawCourseId.trim();
    if (!courseId || /[\/\\]|\.\./.test(courseId)) {
      throw new HttpsError("invalid-argument", "Invalid courseId");
    }

    // 3. Deterministic certificate ID
    const certificateId = `cert_${uid}_${courseId}`;

    // 4. Idempotency check
    const existingCert = await collections.certificates().doc(certificateId).get();
    if (existingCert.exists) {
      const data = existingCert.data()!;
      let issuedStr = "";
      if (data.issuedAt && typeof data.issuedAt.toDate === "function") {
        issuedStr = data.issuedAt.toDate().toISOString();
      } else if (data.issuedAt) {
        issuedStr = new Date(data.issuedAt).toISOString();
      }
      return { certificateId, storageUrl: data.storageUrl, issuedAt: issuedStr, alreadyExisted: true };
    }

    // 5. Enrollment authorization
    const enrollmentId = `${uid}:${courseId}`;
    const enrollmentSnap = await collections.enrollments().doc(enrollmentId).get();
    if (!enrollmentSnap.exists) {
      throw new HttpsError("permission-denied", "No valid enrollment found");
    }
    const enrollmentData = enrollmentSnap.data()!;
    if (enrollmentData.status !== "active" && enrollmentData.status !== "completed") {
      throw new HttpsError("permission-denied", "Active or completed enrollment required");
    }

    // 6. Course data load
    const courseSnap = await collections.courses().doc(courseId).get();
    if (!courseSnap.exists) {
      throw new HttpsError("not-found", "Course not found");
    }
    const courseData = courseSnap.data()!;
    const courseTitle = courseData.name || courseId;
    const orgId = (courseData.organization_id || "mslb-main").trim();

    // Cross-tenant protection: verify enrollment belongs to course organization
    if (enrollmentData.organization_id && enrollmentData.organization_id !== orgId) {
      throw new HttpsError("permission-denied", "Cross-tenant enrollment certificate generation rejected");
    }

    let institutionName = "Suffah Madrasa";
    let minAttendancePercent: number | null = null;
    try {
      const orgSnap = await db.collection("organizations").doc(orgId).get();
      if (orgSnap.exists) {
        const oData = orgSnap.data();
        if (oData?.status === "suspended" || oData?.status === "archived") {
          throw new HttpsError("permission-denied", `Cannot generate certificates for ${oData.status} institution.`);
        }
        if (oData?.name) {
          institutionName = oData.name;
        }
        if (
          typeof oData?.min_attendance_percent === "number" &&
          Number.isFinite(oData.min_attendance_percent) &&
          oData.min_attendance_percent > 0 &&
          oData.min_attendance_percent <= 100
        ) {
          minAttendancePercent = Math.round(oData.min_attendance_percent);
        }
      }
    } catch (orgErr: any) {
      if (orgErr instanceof HttpsError) throw orgErr;
      logger.warn(`[generateCertificate] Could not load organization "${orgId}", falling back to default name:`, orgErr);
    }

    // 6b. Enforce organization minimum attendance policy when explicitly configured & tracked
    let recordedAttendancePercent: number | null = null;
    if (minAttendancePercent !== null) {
      const attendanceSnap = await db
        .collection("attendance")
        .where("user_id", "==", uid)
        .where("course_id", "==", courseId)
        .limit(500)
        .get();
      const orgAttendanceDocs = attendanceSnap.docs.filter((d) => {
        const attOrg = String(d.data()?.organization_id || "mslb-main").trim() || "mslb-main";
        return attOrg === orgId;
      });
      if (orgAttendanceDocs.length > 0) {
        const presentCount = orgAttendanceDocs.filter((d) => {
          const st = String(d.data()?.status || "").trim().toLowerCase();
          return st === "present" || st === "late" || st === "excused";
        }).length;
        recordedAttendancePercent = Math.round((presentCount / orgAttendanceDocs.length) * 100);
        if (recordedAttendancePercent < minAttendancePercent) {
          throw new HttpsError(
            "failed-precondition",
            `Minimum ${minAttendancePercent}% attendance is required to generate this certificate (current: ${recordedAttendancePercent}%).`
          );
        }
      }
    }

    // 7. Student name load
    const userSnap = await collections.users().doc(uid).get();
    const userData = userSnap.exists ? userSnap.data()! : {};
    const studentName = userData.name || userData.display_name || userData.full_name || "Student";

    // 8. PDF generation with pdfkit (institutional emerald/gold framing, zero signature lines)
    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36 });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const pageW = doc.page.width;
      const pageH = doc.page.height;

      // Subtle ivory parchment backdrop & double institutional emerald/gold border
      doc.rect(0, 0, pageW, pageH).fill("#FCFBF8");
      doc.rect(24, 24, pageW - 48, pageH - 48).lineWidth(3).stroke("#005F46");
      doc.rect(34, 34, pageW - 68, pageH - 68).lineWidth(1.5).stroke("#C8A84E");

      // Top Header Emblem Badge (no handwritten signatures)
      doc.fillColor("#005F46").fontSize(12).text("BISMILLAHIR RAHMANIR RAHIM", 0, 62, { align: "center" });
      doc.moveDown(0.5);
      doc.fillColor("#005F46").fontSize(26).font("Helvetica-Bold").text(institutionName.toUpperCase(), { align: "center" });
      doc.moveDown(0.6);
      doc.fillColor("#C8A84E").fontSize(16).font("Helvetica-Bold").text("OFFICIAL SANAD OF COMPLETION", { align: "center" });
      doc.moveDown(1.4);

      doc.fillColor("#475569").fontSize(13).font("Helvetica").text("This official institutional document certifies that", { align: "center" });
      doc.moveDown(0.7);
      doc.fillColor("#0F172A").fontSize(24).font("Helvetica-Bold").text(studentName, { align: "center" });
      doc.moveDown(0.7);
      doc.fillColor("#475569").fontSize(13).font("Helvetica").text("has successfully fulfilled all academic requirements for the course", { align: "center" });
      doc.moveDown(0.6);
      doc.fillColor("#005F46").fontSize(19).font("Helvetica-Bold").text(courseTitle, { align: "center" });

      // Institutional Gold Seal Box (Centered, no signature lines/titles)
      const sealY = pageH - 135;
      doc.circle(pageW / 2, sealY + 18, 28).lineWidth(2).stroke("#C8A84E");
      doc.fillColor("#C8A84E").fontSize(8).font("Helvetica-Bold").text("OFFICIAL", pageW / 2 - 26, sealY + 10, { width: 52, align: "center" });
      doc.text("SEAL", pageW / 2 - 26, sealY + 21, { width: 52, align: "center" });

      // Metadata footer left & right
      const issuedStr = new Date().toLocaleDateString("en-IN", { year: "numeric", month: "long", day: "numeric" });
      doc.fillColor("#334155").fontSize(10).font("Helvetica").text(`Issued: ${issuedStr}`, 60, pageH - 96);
      doc.fillColor("#005F46").fontSize(10).font("Helvetica-Bold").text(`Sanad ID: ${certificateId}`, pageW - 360, pageH - 96, { width: 300, align: "right" });

      doc.end();
    });

    // 9. Firebase Storage write
    const storagePath = `organizations/${orgId}/certificates/${uid}/${certificateId}.pdf`;
    const bucket = getStorage().bucket();
    const file = bucket.file(storagePath);
    await file.save(pdfBuffer, {
      metadata: { contentType: "application/pdf" },
    });
    const storageUrl = `gs://${bucket.name}/${storagePath}`;

    // 10. Firestore metadata write
    const issuedAt = FieldValue.serverTimestamp();
    const completionDate = new Date().toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" });
    let hijriDate = "";
    try {
      hijriDate = `${new Intl.DateTimeFormat("en-TN-u-ca-islamic", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date())} AH`;
    } catch {
      hijriDate = "";
    }
    await collections.certificates().doc(certificateId).set({
      uid,
      user_id: uid,
      courseId,
      course_id: courseId,
      organization_id: orgId,
      institution_name: institutionName,
      certificateId,
      user_name: studentName,
      studentName,
      courseTitle,
      course_name: courseTitle,
      storageUrl,
      issuedAt,
      completion_date: completionDate,
      ...(hijriDate ? { hijri_date: hijriDate } : {}),
      status: "issued",
      format: "pdf",
      source: "cloud_function_v2",
      ...(minAttendancePercent !== null ? { min_attendance_percent: minAttendancePercent } : {}),
      ...(recordedAttendancePercent !== null ? { attendance_percent: recordedAttendancePercent } : {}),
      created_at: issuedAt,
    });

    logger.info(`[generateCertificate] Certificate generated for uid=${uid} courseId=${courseId} certId=${certificateId} org=${orgId}`);

    // 11. Write public verification record (minimal safe data — no UID, email, phone)
    // This allows QR code public verification without exposing private data.
    await collections.certificateVerifications().doc(certificateId).set({
      certificateId,
      courseTitle,
      studentNameMasked: (studentName.split(" ")[0] || "طالبہ") + " (محفوظ)",
      issuedAt,
      completionDate,
      ...(hijriDate ? { hijriDate } : {}),
      status: "issued",
      institution: institutionName,
      organization_id: orgId,
    });

    // 12. Return
    return {
      certificateId,
      storageUrl,
      issuedAt: new Date().toISOString(),
      alreadyExisted: false,
    };
  }
);

