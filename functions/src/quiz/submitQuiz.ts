import { https, logger } from "firebase-functions/v2";
import { onCall } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { assertTenantMember } from "../shared/tenantAuth";
import { invalidArgumentError } from "../shared/errors";
import { collections } from "../shared/firestore";

interface SubmitQuizRequest {
  category: string;
  answers: Record<string, string>; // { [questionDocId]: selectedOptionValue }
  nonce: string;                   // dedup / attempt ID from client
  startedAtMs?: number;            // for timing analysis (not trusted for security)
  course_id?: string;              // course ID if submitted within a course
  student_name?: string;           // student name for academic visibility
  organization_id?: string;        // target organization for multi-tenant isolation
}

interface SubmitQuizResponse {
  score: number;
  total: number;
  percentage: number;
  passed: boolean;
  resultId: string;
  certificateId?: string;
  certificateData?: {
    certificateId: string;
    studentName: string;
    quizCategory: string;
    score: number;
    totalQuestions: number;
    percentage: number;
    issueDateGregorian: string;
    issueDateHijri: string;
    gradeLabel: string;
    institutionName: string;
    institutionArabic: string;
  };
  duplicate?: boolean;
  breakdown?: {
    id: string;
    wasCorrect: boolean;
    correctAnswer?: string;
    explanation?: string;
  }[];
}

export const submitQuiz = onCall(
  { region: "us-central1" },
  async (request: https.CallableRequest<SubmitQuizRequest>): Promise<SubmitQuizResponse> => {
    const user = await requireAuthenticatedUser(request);
    const { category, answers, nonce, startedAtMs } = request.data ?? {};
    const targetOrg = String(request.data?.organization_id || user.organization_id || "mslb-main").trim();
    await assertTenantMember(
      user.uid,
      user.email,
      targetOrg,
      ["student", "teacher", "assistant_teacher", "moderator", "admin", "super_admin"]
    );

    // Validate
    if (!category || typeof category !== "string" || category.trim().length === 0) {
      throw invalidArgumentError("category is required.");
    }
    if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
      throw invalidArgumentError("answers must be an object.");
    }
    if (Object.keys(answers).length > 60) {
      throw invalidArgumentError("Too many answers.");
    }
    if (!nonce || typeof nonce !== "string" || nonce.length > 200) {
      throw invalidArgumentError("nonce is required.");
    }

    // Resolve Organization profile for multi-tenant isolation & branding
    const isDefaultOrg = targetOrg === "mslb-main";
    let orgSlug = isDefaultOrg
      ? "MSLB"
      : (targetOrg.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase() || "SUFFAH");
    let orgName = isDefaultOrg ? "Madrasatu-s-Salikat Lil Banat" : "Digital Madrasa";
    let orgArabic = isDefaultOrg ? "مدرسۃ السالکات للبنات" : "";
    // Default 60% preserved for backward compatibility unless org explicitly configures passing_score_percent
    const QUIZ_PASS_THRESHOLD_PERCENT = 60;
    let passingScorePercent = QUIZ_PASS_THRESHOLD_PERCENT;
    try {
      const orgDoc = await db.collection("organizations").doc(targetOrg).get();
      if (orgDoc.exists) {
        const orgData = orgDoc.data() || {};
        orgName = String(orgData.name || orgName);
        if (orgData.slug) orgSlug = String(orgData.slug).toUpperCase();
        if (orgData.name_arabic) orgArabic = String(orgData.name_arabic);
        if (
          typeof orgData.passing_score_percent === "number" &&
          Number.isFinite(orgData.passing_score_percent) &&
          orgData.passing_score_percent >= 0 &&
          orgData.passing_score_percent <= 100
        ) {
          passingScorePercent = Math.round(orgData.passing_score_percent);
        }
      }
    } catch (orgErr) {
      logger.warn(`[submitQuiz] Failed to load org details for targetOrg=${targetOrg}`, orgErr);
    }

    // Deduplication check (sanitize category so '/' cannot break Firestore doc path)
    const safeCategoryKey = encodeURIComponent(category.trim()).replace(/[^a-zA-Z0-9._-]/g, "_");
    const safeNonceKey = encodeURIComponent(String(nonce)).replace(/[^a-zA-Z0-9._-]/g, "_");
    const dedupeKey = `quiz:${user.uid}:${safeCategoryKey}:${safeNonceKey}`;
    const dedupeRef = collections.operationDedupe().doc(dedupeKey);
    const existing = await dedupeRef.get();
    if (existing.exists) {
      const existingData = existing.data()!;
      return {
        score: existingData.score ?? 0,
        total: existingData.total ?? 0,
        percentage: existingData.percentage ?? 0,
        passed: existingData.passed ?? false,
        resultId: existingData.resultId ?? "",
        certificateId: existingData.certificateId || undefined,
        duplicate: true,
        breakdown: existingData.breakdown ?? [],
      };
    }

    // Load quiz questions WITH correct answers server-side (Admin SDK reads only needed fields)
    let quizQuery: FirebaseFirestore.Query = db.collection("quizzes")
      .where("category", "==", category.trim());
    if (targetOrg !== "mslb-main") {
      quizQuery = quizQuery.where("organization_id", "==", targetOrg);
    }
    const snapshot = await quizQuery
      .select("correctAnswer", "correct_answer", "explanation", "wazahat", "notes", "daleel", "organization_id")
      .limit(500)
      .get();

    const validDocs = snapshot.docs.filter((doc) => {
      if (targetOrg === "mslb-main") {
        const docOrg = doc.data().organization_id;
        return !docOrg || docOrg === "mslb-main";
      }
      return true;
    });

    if (validDocs.length === 0) {
      throw invalidArgumentError(`No quiz found for category: ${category}`);
    }

    // Build answer key & explanation map: { docId -> { correctAnswer, explanation } }
    const answerKeyMap: Record<string, { correctAnswer: string; explanation: string }> = {};
    validDocs.forEach((doc: FirebaseFirestore.QueryDocumentSnapshot) => {
      const data = doc.data();
      // Support both field names used in production data
      const correctAnswer = String(data.correctAnswer ?? data.correct_answer ?? "");
      const rawExplanation = String(data.explanation ?? data.wazahat ?? data.notes ?? data.daleel ?? "").trim();
      const fallbackExplanation = correctAnswer
        ? `اس سوال کا صحیح جواب اسلامی کتب اور فقہی احکام کے مطابق "${correctAnswer}" ہے۔`
        : "اس سوال کا صحیح جواب اسلامی فقہ کی روشنی میں درج ہے۔";
      const explanation = rawExplanation || fallbackExplanation;
      answerKeyMap[doc.id] = { correctAnswer, explanation };
    });

    const submittedIds = Object.keys(answers || {});
    // Match getQuizQuestions.ts (limit 60): only grade against the pool actually served when category has > 60 questions.
    // Prevent gaming via tiny answer sets by requiring at least the served batch size (capped at 60).
    const servedBatchCap = Math.min(validDocs.length, 60);
    const total = validDocs.length > 60
      ? Math.max(servedBatchCap, Math.min(validDocs.length, submittedIds.length))
      : validDocs.length;

    // Timing check (from quizSecurity.py logic)
    if (startedAtMs && typeof startedAtMs === "number") {
      const elapsedMs = Date.now() - startedAtMs;
      const minExpectedMs = total * 3000; // 3 seconds minimum per question
      if (elapsedMs < minExpectedMs) {
        logger.warn(`[submitQuiz] Suspicious timing uid=${user.uid} elapsed=${elapsedMs}ms expected>=${minExpectedMs}ms`);
        // Log but do not reject — legitimate fast users should not be penalized
        await collections.securityEvents().add({
          event: "quiz_suspicious_timing",
          uid: user.uid,
          category,
          elapsedMs,
          minExpectedMs,
          createdAtMs: Date.now(),
        }).catch(() => {}); // Non-fatal
      }
    }

    // Server-side grading — compare submitted answers to server answer key
    let score = 0;
    const breakdown: {
      id: string;
      wasCorrect: boolean;
      correctAnswer: string;
      explanation: string;
    }[] = [];
    
    for (const [docId, submittedAnswer] of Object.entries(answers)) {
      const info = answerKeyMap[docId];
      const correctAnswer = info?.correctAnswer || "";
      const explanation = info?.explanation || "";
      const wasCorrect = (correctAnswer && submittedAnswer === correctAnswer) || false;
      if (wasCorrect) {
        score++;
      }
      breakdown.push({
        id: docId,
        wasCorrect,
        correctAnswer,
        explanation,
      });
    }

    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
    // Enforce campus-configured passing_score_percent (defaults to 60% when unset)
    const passed = percentage >= passingScorePercent;

    // Write result via Admin SDK
    const resultDocData: Record<string, any> = {
      uid: user.uid,
      user_id: user.uid, // backward compat with existing quiz_results schema
      organization_id: targetOrg,
      institution_name: orgName,
      category: category.trim(),
      score,
      total_questions: total,
      total,
      percentage,
      pass_threshold_percent: passingScorePercent,
      passed,
      nonce,
      submittedAtMs: Date.now(),
      submittedAt: FieldValue.serverTimestamp(),
      created_at: FieldValue.serverTimestamp(), // backward compat
    };

    // Authoritative student name from Firestore profile (never trust client-supplied spoofable name)
    let authoritativeStudentName = user.email || "Student";
    try {
      const studentSnap = await collections.users().doc(user.uid).get();
      const docName = studentSnap.exists ? String(studentSnap.data()?.name || "").trim() : "";
      if (docName) authoritativeStudentName = docName;
    } catch (nameErr) {
      logger.warn(`[submitQuiz] Failed to load authoritative profile name for uid=${user.uid}`, nameErr);
    }

    if (request.data?.course_id) {
      resultDocData.course_id = String(request.data.course_id).trim();
    }
    resultDocData.student_name = authoritativeStudentName;

    const resultDoc = await collections.quizResults().add(resultDocData);
    const resultId = resultDoc.id;

    logger.info(`[submitQuiz] Result written resultId=${resultId} uid=${user.uid} org=${targetOrg} score=${score}/${total}`);

    // If student meets the organization passing threshold, persist verified certificate & public verification doc
    let certificateId: string | undefined = undefined;
    let certificateData: SubmitQuizResponse["certificateData"] = undefined;
    if (percentage >= passingScorePercent) {
      certificateId = `cert_quiz_${user.uid}_${category.replace(/[^a-zA-Z0-9]/g, "_")}_${Date.now()}`;
      const serialCat = category.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase() || "GEN";
      const serialUser = user.uid.slice(-3).toUpperCase();
      const serialSalt = Math.random().toString(36).slice(2, 6).toUpperCase();
      const serialId = `${orgSlug}-QZ-${new Date().getFullYear()}-${serialCat}-${serialUser}${serialSalt}`;

      const studentName = authoritativeStudentName;
      const gradeLabel = percentage >= 90
        ? "Distinction (Mumtaz - ممتاز)"
        : percentage >= 80
        ? "Excellent (Jayyid Jiddan - جيد جدا)"
        : percentage >= 70
        ? "Very Good (Jayyid - جيد)"
        : "Pass (Maqbool - مقبول)";
      const completionDate = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      const currentHijriYear = (() => {
        try {
          const y = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { year: "numeric" })
            .formatToParts(new Date())
            .find((p) => p.type === "year")?.value;
          if (y && /^\d{4}$/.test(y)) return `${y} AH`;
        } catch {
          // Fall back to Gregorian-to-Hijri numeric estimate if Intl Islamic calendar is unavailable
        }
        return `${Math.round(((new Date().getFullYear() - 622) * 33) / 32)} AH`;
      })();
      const issuedAt = FieldValue.serverTimestamp();
      certificateData = {
        certificateId,
        studentName,
        quizCategory: category,
        score,
        totalQuestions: total,
        percentage,
        issueDateGregorian: completionDate,
        issueDateHijri: currentHijriYear,
        gradeLabel,
        institutionName: orgName,
        institutionArabic: orgArabic,
      };

      await Promise.all([
        collections.certificates().doc(certificateId).set({
          certificate_id: certificateId,
          serial_id: serialId,
          user_id: user.uid,
          user_name: studentName,
          course_name: `Quiz: ${category}`,
          type: "quiz_assessment",
          quiz_category: category,
          score,
          total_questions: total,
          percentage,
          grade_label: gradeLabel,
          organization_id: targetOrg,
          institution_name: orgName,
          institution_arabic: orgArabic,
          completion_date: completionDate,
          hijri_date: currentHijriYear,
          created_at: issuedAt,
        }),
        collections.certificateVerifications().doc(certificateId).set({
          certificateId,
          courseTitle: `Quiz: ${category}`,
          studentNameMasked: (studentName.split(" ")[0] || "طالبہ") + " (محفوظ)",
          issuedAt,
          completionDate,
          hijriDate: currentHijriYear,
          gradeLabel,
          scorePercentage: percentage,
          status: "issued",
          institution: orgName,
          organization_id: targetOrg,
        }),
      ]).catch((certErr: any) => {
        logger.warn("[submitQuiz] Certificate creation warning:", certErr);
      });
    }

    await dedupeRef.set({
      uid: user.uid,
      organization_id: targetOrg,
      category,
      nonce,
      score,
      total,
      percentage,
      passed,
      resultId,
      certificateId: certificateId || null,
      createdAtMs: Date.now(),
      breakdown,
    });

    // Return graded result with breakdown and explanations for revision mode
    return { score, total, percentage, passed, resultId, certificateId, certificateData, breakdown };
  }
);
