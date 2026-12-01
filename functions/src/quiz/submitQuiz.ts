import { https, logger } from "firebase-functions/v2";
import { onCall } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config/admin";
import { requireAuthenticatedUser } from "../auth/verifyAuth";
import { assertTenantMember } from "../shared/tenantAuth";
import { invalidArgumentError } from "../shared/errors";
import { collections } from "../shared/firestore";
import {
  buildNeutralExplanation,
  formatHijriDate,
  maskStudentName,
  querySafeQuizDocs,
} from "./quizHelpers";

interface SubmitQuizRequest {
  category: string;
  answers: Record<string, string>; // { [questionDocId]: selectedOptionValue }
  nonce: string;                   // dedup / attempt ID from client
  startedAtMs?: number;            // for timing analysis (not trusted for security)
  course_id?: string;              // course ID if submitted within a course
  student_name?: string;           // optional legacy payload field (server reads users/{uid} instead)
  organization_id?: string;        // target organization for multi-tenant isolation
}

interface CertificateSummary {
  certificateId: string;
  serialId: string;
  userId: string;
  studentName: string;
  quizCategory: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  issueDateGregorian: string;
  issueDateHijri: string;
  gradeLabel: string;
  createdAtMs: number;
  institutionName: string;
  institutionArabic: string;
}

interface SubmitQuizResponse {
  score: number;
  total: number;
  percentage: number;
  passed: boolean;
  resultId: string;
  certificateId?: string;
  certificateSaved?: boolean;
  certificateError?: string;
  certificateData?: CertificateSummary;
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
    const targetOrg = String(request.data?.organization_id || user.organization_id || 'mslb-main').trim();
    await assertTenantMember(
      user.uid,
      user.email,
      targetOrg,
      ['student', 'teacher', 'assistant_teacher', 'moderator', 'admin', 'super_admin']
    );

    // Validate
    if (!category || typeof category !== 'string' || category.trim().length === 0) {
      throw invalidArgumentError('category is required.');
    }
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
      throw invalidArgumentError('answers must be an object.');
    }
    if (Object.keys(answers).length > 60) {
      throw invalidArgumentError('Too many answers.');
    }
    if (!nonce || typeof nonce !== 'string' || nonce.length > 200) {
      throw invalidArgumentError('nonce is required.');
    }

    const cleanCategory = category.trim();

    // Resolve Organization profile for multi-tenant isolation & branding
    let orgSlug = 'MSLB';
    let orgName = 'Madrasatu-s-Salikat Lil Banat';
    let orgArabic = 'مدرسۃ السالکات للبنات';
    try {
      const orgDoc = await db.collection('organizations').doc(targetOrg).get();
      if (orgDoc.exists) {
        const orgData = orgDoc.data() || {};
        orgName = String(orgData.name || orgName);
        if (orgData.slug) orgSlug = String(orgData.slug).toUpperCase();
        if (orgData.name_arabic) orgArabic = String(orgData.name_arabic);
      }
    } catch (orgErr) {
      logger.warn(`[submitQuiz] Failed to load org details for targetOrg=${targetOrg}`, orgErr);
    }

    // Deduplication check
    const dedupeKey = `quiz:${user.uid}:${cleanCategory}:${nonce}`;
    const dedupeRef = collections.operationDedupe().doc(dedupeKey);
    const existing = await dedupeRef.get();
    if (existing.exists) {
      const existingData = existing.data()!;
      return {
        score: existingData.score ?? 0,
        total: existingData.total ?? 0,
        percentage: existingData.percentage ?? 0,
        passed: existingData.passed ?? false,
        resultId: existingData.resultId ?? '',
        certificateId: existingData.certificateId,
        certificateSaved: existingData.certificateSaved,
        certificateError: existingData.certificateError,
        certificateData: existingData.certificateData,
        duplicate: true,
        breakdown: existingData.breakdown ?? [],
      };
    }

    // Read verified student name from users/{uid} (never trust client-submitted student_name)
    let studentName = String(user.email || 'Student').trim() || 'Student';
    try {
      const userSnap = await collections.users().doc(user.uid).get();
      if (userSnap.exists) {
        const uData = userSnap.data() || {};
        const profileName = String(uData.name || uData.full_name || '').trim();
        if (profileName) {
          studentName = profileName;
        }
      }
    } catch (userErr) {
      logger.warn(`[submitQuiz] Failed to read users/${user.uid} for student name`, userErr);
    }

    // Load exact same question set as getQuizQuestions (same limit(60) & filters)
    const validDocs = await querySafeQuizDocs(db, {
      category: cleanCategory,
      targetOrg,
    });

    if (validDocs.length === 0) {
      throw invalidArgumentError(`No quiz found for category: ${cleanCategory}`);
    }

    // Build answer key & explanation map: { docId -> { correctAnswer, explanation } }
    const answerKeyMap: Record<string, { correctAnswer: string; explanation: string }> = {};
    validDocs.forEach((doc) => {
      const data = doc.data();
      const correctAnswer = String(data.correctAnswer ?? data.correct_answer ?? '');
      const rawExplanation = String(data.explanation ?? data.wazahat ?? data.notes ?? data.daleel ?? '').trim();
      const explanation = rawExplanation || buildNeutralExplanation(correctAnswer);
      answerKeyMap[doc.id] = { correctAnswer, explanation };
    });

    // Server-derived question count — never trust client for total
    const total = validDocs.length;

    // Timing check
    if (startedAtMs && typeof startedAtMs === 'number') {
      const elapsedMs = Date.now() - startedAtMs;
      const minExpectedMs = total * 3000;
      if (elapsedMs < minExpectedMs) {
        logger.warn(`[submitQuiz] Suspicious timing uid=${user.uid} elapsed=${elapsedMs}ms expected>=${minExpectedMs}ms`);
        await collections.securityEvents().add({
          event: 'quiz_suspicious_timing',
          uid: user.uid,
          category: cleanCategory,
          elapsedMs,
          minExpectedMs,
          createdAtMs: Date.now(),
        }).catch(() => {});
      }
    }

    // Server-side grading — grade submitted answers only for docs in the queried quiz set
    let score = 0;
    const breakdown: {
      id: string;
      wasCorrect: boolean;
      correctAnswer: string;
      explanation: string;
    }[] = [];

    for (const [docId, submittedAnswer] of Object.entries(answers)) {
      const info = answerKeyMap[docId];
      if (!info) continue;
      const wasCorrect = Boolean(info.correctAnswer && submittedAnswer === info.correctAnswer);
      if (wasCorrect) {
        score++;
      }
      breakdown.push({
        id: docId,
        wasCorrect,
        correctAnswer: info.correctAnswer,
        explanation: info.explanation,
      });
    }

    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
    const passThreshold = 50;
    const passed = percentage >= passThreshold;

    // Write quiz_results via Admin SDK before attempting certificate write
    const resultDocData: Record<string, any> = {
      uid: user.uid,
      user_id: user.uid,
      organization_id: targetOrg,
      institution_name: orgName,
      category: cleanCategory,
      student_name: studentName,
      score,
      total_questions: total,
      total,
      percentage,
      passed,
      nonce,
      submittedAtMs: Date.now(),
      submittedAt: FieldValue.serverTimestamp(),
      created_at: FieldValue.serverTimestamp(),
    };

    if (request.data?.course_id) {
      resultDocData.course_id = String(request.data.course_id).trim();
    }

    const resultRef = collections.quizResults().add(resultDocData);

    // Reserve dedupe entry right away
    await dedupeRef.set({
      uid: user.uid,
      organization_id: targetOrg,
      category: cleanCategory,
      nonce,
      score,
      total,
      percentage,
      passed,
      createdAtMs: Date.now(),
      breakdown,
    });

    const resultDoc = await resultRef;
    const resultId = resultDoc.id;

    logger.info(`[submitQuiz] Result written resultId=${resultId} uid=${user.uid} org=${targetOrg} score=${score}/${total}`);

    // Persist verified certificate + public verification record if score >= 60%.
    // Certificate failure MUST NOT fail the saved quiz result, and MUST be reported to client.
    let certificateId: string | undefined = undefined;
    let certificateSaved: boolean | undefined = undefined;
    let certificateError: string | undefined = undefined;
    let certificateData: CertificateSummary | undefined = undefined;

    if (percentage >= 60) {
      const now = new Date();
      const generatedCertId = `cert_quiz_${user.uid}_${cleanCategory.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}`;
      const serialCat = cleanCategory.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'GEN';
      const serialUser = user.uid.slice(-3).toUpperCase();
      const serialSalt = Math.random().toString(36).slice(2, 6).toUpperCase();
      const serialId = `${orgSlug}-QZ-${now.getFullYear()}-${serialCat}-${serialUser}${serialSalt}`;

      const gradeLabel = percentage >= 90
        ? 'Distinction (Mumtaz - ممتاز)'
        : percentage >= 80
        ? 'Excellent (Jayyid Jiddan - جيد جدا)'
        : percentage >= 70
        ? 'Very Good (Jayyid - جيد)'
        : 'Pass (Maqbool - مقبول)';

      const completionDate = now.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      const hijriDate = formatHijriDate(now);
      const issuedAtMs = now.getTime();

      try {
        await collections.certificates().doc(generatedCertId).set({
          certificate_id: generatedCertId,
          serial_id: serialId,
          user_id: user.uid,
          user_name: studentName,
          course_name: `Quiz: ${cleanCategory}`,
          type: 'quiz_assessment',
          quiz_category: cleanCategory,
          score,
          total_questions: total,
          percentage,
          grade_label: gradeLabel,
          organization_id: targetOrg,
          institution_name: orgName,
          institution_arabic: orgArabic,
          completion_date: completionDate,
          hijri_date: hijriDate,
          created_at: FieldValue.serverTimestamp(),
        });

        await collections.certificateVerifications().doc(generatedCertId).set({
          certificateId: generatedCertId,
          serialId,
          courseTitle: `Quiz: ${cleanCategory}`,
          studentNameMasked: maskStudentName(studentName),
          gradeLabel,
          completionDate,
          hijriDate,
          issuedAt: FieldValue.serverTimestamp(),
          status: 'issued',
          institution: orgName,
          organization_id: targetOrg,
        });

        certificateId = generatedCertId;
        certificateSaved = true;
        certificateData = {
          certificateId: generatedCertId,
          serialId,
          userId: user.uid,
          studentName,
          quizCategory: cleanCategory,
          score,
          totalQuestions: total,
          percentage,
          issueDateGregorian: completionDate,
          issueDateHijri: hijriDate,
          gradeLabel,
          createdAtMs: issuedAtMs,
          institutionName: orgName,
          institutionArabic: orgArabic,
        };
      } catch (certErr: any) {
        logger.warn(`[submitQuiz] Certificate creation failed (quiz result preserved):`, certErr);
        certificateSaved = false;
        certificateId = undefined;
        certificateError = 'Quiz score saved, but certificate generation failed. Please check Certificates later or contact support.';
      }
    }

    await dedupeRef.set(
      {
        resultId,
        ...(certificateId !== undefined ? { certificateId } : {}),
        ...(certificateSaved !== undefined ? { certificateSaved } : {}),
        ...(certificateError !== undefined ? { certificateError } : {}),
        ...(certificateData !== undefined ? { certificateData } : {}),
      },
      { merge: true }
    ).catch((dedupeErr: any) => {
      logger.warn(`[submitQuiz] Non-fatal dedupe metadata update error:`, dedupeErr);
    });

    return {
      score,
      total,
      percentage,
      passed,
      resultId,
      certificateId,
      certificateSaved,
      certificateError,
      certificateData,
      breakdown,
    };
  }
);
