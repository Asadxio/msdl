import fs from 'fs';
import path from 'path';

describe('Top-4 Mega-Screen Decomposition Contracts', () => {
  const readFrontend = (relPath: string) =>
    fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

  it('wires AboutTestimonialsList cleanly into about.tsx and preserves edit/delete/filter callbacks', () => {
    const parentSrc = readFrontend('app/(tabs)/about.tsx');
    const extractedSrc = readFrontend('components/profile/AboutTestimonialsList.tsx');
    expect(parentSrc).toContain("from '@/components/profile/AboutTestimonialsList'");
    expect(parentSrc).toContain('<AboutTestimonialsList');
    expect(parentSrc).toContain('onStartEdit={startEditingFeedback}');
    expect(parentSrc).toContain('onSaveEdit={saveFeedbackEdit}');
    expect(parentSrc).toContain('onDelete={deleteFeedback}');
    expect(parentSrc).not.toContain('luxuryTestimonialCard:');
    expect(parentSrc).not.toContain('testimonialHeaderRow:');
    expect(extractedSrc).toContain('export interface AboutTestimonialsListProps');
    expect(extractedSrc).toContain('Community Testimonials');
    expect(extractedSrc).toContain('accessibilityRole="tab"');
    expect(extractedSrc).toContain('accessibilityLabel="Save Feedback Edit"');
  });

  it('wires LiveClassVoiceGuideBanner cleanly into live-class/[id].tsx without touching Purdah controls', () => {
    const parentSrc = readFrontend('app/live-class/[id].tsx');
    const extractedSrc = readFrontend('components/classroom/LiveClassVoiceGuideBanner.tsx');
    expect(parentSrc).toContain("from '@/components/classroom/LiveClassVoiceGuideBanner'");
    expect(parentSrc).toContain('<LiveClassVoiceGuideBanner');
    expect(parentSrc).toContain('onShowDiagnostics={handleShowVoiceDiagnostics}');
    expect(parentSrc).toContain('onToggleEchoTest={handleToggleEchoTest}');
    expect(parentSrc).toContain('<TeacherPrivacyToolbar');
    expect(parentSrc).not.toContain('voiceGuideBanner:');
    expect(extractedSrc).toContain('export interface LiveClassVoiceGuideBannerProps');
    expect(extractedSrc).toContain('Live Audio • لائیو آواز');
    expect(extractedSrc).toContain("isEchoTesting ? 'Stop Test' : 'Mic Test'");
  });

  it('wires SwipeableMessageRow cleanly into chat/[id].tsx and moves PanResponder/Haptics out of parent', () => {
    const parentSrc = readFrontend('app/chat/[id].tsx');
    const extractedSrc = readFrontend('components/chat/SwipeableMessageRow.tsx');
    expect(parentSrc).toContain("from '@/components/chat/SwipeableMessageRow'");
    expect(parentSrc).not.toContain('PanResponder');
    expect(parentSrc).not.toContain("from 'expo-haptics'");
    expect(parentSrc).not.toContain('swipeableContainer:');
    expect(extractedSrc).toContain('export interface SwipeableMessageRowProps');
    expect(extractedSrc).toContain('PanResponder.create');
    expect(extractedSrc).toContain('Haptics.impactAsync');
    expect(extractedSrc).toContain('accessibilityHint="Long press to react, reply, or delete"');
  });

  it('wires AcademicsCourseFormFields cleanly into manage-academics.tsx and keeps saveCourse in parent', () => {
    const parentSrc = readFrontend('app/admin/manage-academics.tsx');
    const extractedSrc = readFrontend('components/admin/AcademicsCourseFormFields.tsx');
    expect(parentSrc).toContain("from '@/components/admin/AcademicsCourseFormFields'");
    expect(parentSrc).toContain('<AcademicsCourseFormFields');
    expect(parentSrc).toContain('onAddSubject={addSubjectToDraft}');
    expect(parentSrc).toContain('onRemoveSubject={removeSubjectFromDraft}');
    expect(parentSrc).not.toContain('teacherPickerChip:');
    expect(parentSrc).not.toContain('statusToggleBtn:');
    expect(extractedSrc).toContain('export interface AcademicsCourseFormFieldsProps');
    expect(extractedSrc).toContain('Lead Teacher / Ustaadhah');
    expect(extractedSrc).toContain('Admission Fee (₹):');
    expect(extractedSrc).toContain('Course Fee (₹, 0 = Free):');
    expect(extractedSrc).toContain('Academic Subjects & Faculty (Optional)');
    expect(extractedSrc).toContain('Initial Syllabus & Lesson Shortcut (Recommended)');
  });
});
