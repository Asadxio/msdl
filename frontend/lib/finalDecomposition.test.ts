import fs from 'fs';
import path from 'path';

describe('Final High-Value Source Decomposition Contracts', () => {
  const readFrontend = (relPath: string) =>
    fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

  describe('TeacherDashboard.tsx -> TeacherQuizAssessmentsSection.tsx', () => {
    const parentSrc = readFrontend('components/teacher/TeacherDashboard.tsx');
    const extractedSrc = readFrontend('components/teacher/TeacherQuizAssessmentsSection.tsx');

    it('wires TeacherQuizAssessmentsSection into TeacherDashboard and re-exports TeacherQuizResult', () => {
      expect(parentSrc).toContain("from '@/components/teacher/TeacherQuizAssessmentsSection'");
      expect(parentSrc).toContain('export type { TeacherQuizResult };');
      expect(parentSrc).toContain('<TeacherQuizAssessmentsSection');
      expect(parentSrc).toContain('setSelectedQuizResult(qr);');
      expect(parentSrc).toContain("setTeacherNoteInput(qr.teacher_notes || qr.feedback || '');");
      expect(parentSrc).not.toContain('quizResultCard:');
      expect(parentSrc).not.toContain('viewQuizDetailBtn:');
    });

    it('preserves quiz result states, teacher feedback preview, empty state, and TalkBack labels', () => {
      expect(extractedSrc).toContain('export interface TeacherQuizAssessmentsSectionProps');
      expect(extractedSrc).toContain('Recent Quiz Assessments');
      expect(extractedSrc).toContain("qr.passed ? 'Passed' : 'Needs Rev.'");
      expect(extractedSrc).toContain("qr.teacher_notes ? 'View / Edit Feedback' : 'Add Teacher Feedback'");
      expect(extractedSrc).toContain('No Quiz Results Found');
      expect(extractedSrc).toContain('accessibilityRole="button"');
      expect(extractedSrc).toContain('accessibilityLabel=');
    });
  });

  describe('course/[id].tsx -> CourseFormModals.tsx', () => {
    const parentSrc = readFrontend('app/course/[id].tsx');
    const extractedSrc = readFrontend('components/course/CourseFormModals.tsx');

    it('wires CourseFormModals into course/[id].tsx while preserving handlers and WebView/LiveClass modals', () => {
      expect(parentSrc).toContain('from "@/components/course/CourseFormModals"');
      expect(parentSrc).toContain('<CourseFormModals');
      expect(parentSrc).toContain('onSubmitAssignment={submitAssignmentHandler}');
      expect(parentSrc).toContain('onReviewSubmission={reviewSubmissionHandler}');
      expect(parentSrc).toContain('onSaveAudioLesson={saveAudioLesson}');
      expect(parentSrc).toContain('resetAudioLessonForm();');
      expect(parentSrc).toContain('<WebView');
      expect(parentSrc).not.toContain('modalBackdrop:');
      expect(parentSrc).not.toContain('modalActionRow:');
    });

    it('preserves all 3 modal forms, busy states, and accessibility labels in CourseFormModals', () => {
      expect(extractedSrc).toContain('export interface CourseFormModalsProps');
      expect(extractedSrc).toContain('Submit Assignment');
      expect(extractedSrc).toContain('Review Submission');
      expect(extractedSrc).toContain("editingAudioLesson ? 'Edit Audio Lesson' : 'Upload Audio Lesson'");
      expect(extractedSrc).toContain('accessibilityState={{ disabled: submittingAssignment, busy: submittingAssignment }}');
      expect(extractedSrc).toContain('accessibilityState={{ disabled: reviewing, busy: reviewing }}');
      expect(extractedSrc).toContain('accessibilityState={{ disabled: audioUploading, busy: audioUploading }}');
    });
  });

  describe('payment.tsx -> BankAccountDetailsCard.tsx', () => {
    const parentSrc = readFrontend('app/payment.tsx');
    const extractedSrc = readFrontend('components/payment/BankAccountDetailsCard.tsx');

    it('wires BankAccountDetailsCard into payment.tsx while preserving inline SVG QR, Razorpay WebView, and copy handlers', () => {
      expect(parentSrc).toContain('from "@/components/payment/BankAccountDetailsCard"');
      expect(parentSrc).toContain('<BankAccountDetailsCard');
      expect(parentSrc).toContain('Image as RNImage');
      expect(parentSrc).toContain('generateQrSvgDataUri');
      expect(parentSrc).toContain('onCopyAccountNumber={async () => {');
      expect(parentSrc).toContain('onCopyIfsc={async () => {');
      expect(parentSrc).toContain('createRazorpayOrder');
      expect(parentSrc).toContain('verifyRazorpayPayment');
      expect(parentSrc).toContain('Direct Bank Transfer (NEFT / IMPS)');
      expect(parentSrc).not.toContain('bankAccountCard:');
      expect(parentSrc).not.toContain('feeInstructionsBox:');
    });

    it('preserves NEFT/IMPS fields, selectable account/IFSC numbers, fee instructions, and TalkBack labels', () => {
      expect(extractedSrc).toContain('export interface BankAccountDetailsCardProps');
      expect(extractedSrc).toContain('Official Madrasa Bank Account (NEFT / IMPS)');
      expect(extractedSrc).toContain('Beneficiary Name:');
      expect(extractedSrc).toContain('Account Number:');
      expect(extractedSrc).toContain('IFSC Code:');
      expect(extractedSrc).toContain("copiedBankAcc ? 'Bank account number copied' : 'Copy bank account number'");
      expect(extractedSrc).toContain("copiedIfsc ? 'IFSC code copied' : 'Copy IFSC code'");
      expect(extractedSrc).toContain('feeInstructions');
    });
  });
});
