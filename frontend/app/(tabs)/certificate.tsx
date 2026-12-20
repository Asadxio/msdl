import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { View, Text, StyleSheet, StatusBar, TouchableOpacity, ActivityIndicator, Share, ScrollView, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { collection, getDocs, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import { ScalePressable, ScreenRefreshControl } from '@/components/ui';
import { StickerPeelBadge } from '@/components/ui/StickerPeelBadge';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { auth, db } from '@/lib/firebase';
import { getCertificate } from '@/lib/certificateFunctions';
import { useAuth } from '@/context/AuthContext';
import { useData, type Course } from '@/context/DataContext';
import { useRouter } from 'expo-router';
import { IslamicCertificateModal } from '@/components/IslamicCertificateModal';
import { AnnualResultSheetModal, type AnnualResultData } from '@/components/AnnualResultSheetModal';
import { useActiveOrganization, DEFAULT_ORGANIZATION_NAME, getOrgDisplayBranding } from '@/lib/tenantContext';
import { getCurrentHijriYearLabel } from '@/lib/studentLabels';
import type { QuizCertificateData } from '@/lib/quizCertificate';
import { generateCertificateSvg, shareCertificateImageFile, shareCertificateToWhatsApp } from '@/lib/certificateImageGenerator';
import { deduplicateAttendanceRecords } from '@/lib/attendanceDeduplication';
import { OffscreenPngRasterizer, type PngRasterJob } from '@/components/OffscreenPngRasterizer';

type Certificate = {
  id: string;
  certificate_id?: string;
  user_name: string;
  course_name: string;
  completion_date: string;
  hijri_date?: string;
  quiz_category?: string;
  score?: number;
  total_questions?: number;
  percentage?: number;
  grade_label?: string;
  type?: string;
};
type AttendanceRow = { status?: string };

export default function CertificateScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, profile } = useAuth();
  const { courses } = useData();
  const { activeOrg } = useActiveOrganization();
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [certs, setCerts] = useState<Certificate[]>([]);
  const [previewCert, setPreviewCert] = useState<QuizCertificateData | null>(null);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [resultModalVisible, setResultModalVisible] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [quizAttempts, setQuizAttempts] = useState(0);
  const [quizSubjectResults, setQuizSubjectResults] = useState<AnnualResultData['subjects']>([]);
  const [attendancePct, setAttendancePct] = useState(0);
  const [pngJob, setPngJob] = useState<(PngRasterJob & { cert: QuizCertificateData }) | null>(null);

  const annualResultData: AnnualResultData = useMemo(() => {
    const studentName = profile?.name || user?.displayName || 'Talibah';
    const rollNumber = (profile as any)?.roll_no || (user?.uid ? 'MS-' + user.uid.slice(0, 6).toUpperCase() : 'MS-STUDENT');
    const selectedCourse = courses.find((c) => c.id === selectedCourseId);
    const progName = selectedCourse ? selectedCourse.name : (courses[0]?.name || 'Islamic Studies');
    const nowYear = new Date().getFullYear();

    const totalMarks = quizSubjectResults.reduce((sum, s) => sum + s.totalMarks, 0);
    const obtainedMarks = quizSubjectResults.reduce((sum, s) => sum + s.obtainedMarks, 0);
    const overallPct = totalMarks > 0 ? Math.round((obtainedMarks / totalMarks) * 100) : 0;

    const overallGrade = quizSubjectResults.length === 0
      ? 'Pending'
      : overallPct >= 90
      ? 'A+ (Mumtaz)'
      : overallPct >= 80
      ? 'A (Jayyid Jiddan)'
      : overallPct >= 70
      ? 'B (Jayyid)'
      : overallPct >= 60
      ? 'C (Maqbool)'
      : 'Needs Improvement';

    const overallGradeUrdu = quizSubjectResults.length === 0
      ? 'زیر التوا'
      : overallPct >= 90
      ? 'ممتاز'
      : overallPct >= 80
      ? 'جید جدا'
      : overallPct >= 70
      ? 'جید'
      : overallPct >= 60
      ? 'مقبول'
      : 'مزید محنت';

    const resultStatus: AnnualResultData['resultStatus'] = quizSubjectResults.length === 0
      ? 'Pending'
      : overallPct >= 85
      ? 'Distinction'
      : overallPct >= 60
      ? 'Passed'
      : 'Needs Improvement';

    const branding = getOrgDisplayBranding(activeOrg);
    return {
      studentName,
      rollNumber,
      academicYear: `${nowYear - 1} - ${nowYear}`,
      hijriYear: getCurrentHijriYearLabel(),
      programName: progName,
      institutionName: branding.name,
      institutionNameArabic: branding.nameArabic,
      attendancePercent: attendancePct,
      examDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
      overallGrade,
      overallGradeUrdu,
      resultStatus,
      subjects: quizSubjectResults,
    };
  }, [profile, user, courses, selectedCourseId, activeOrg, attendancePct, quizSubjectResults]);

  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);
    const ready = { quiz: false, attendance: false, certs: false };
    const finishLoading = () => {
      if (ready.quiz && ready.attendance && ready.certs) setLoading(false);
    };
    const currentOrg = activeOrg?.id || 'mslb-main';
    const quizUnsub = onSnapshot(query(collection(db, 'quiz_results'), where('user_id', '==', user.uid), limit(300)), (snap) => {
      const orgAttempts = snap.docs.filter((d) => {
        const dOrg = d.data().organization_id || 'mslb-main';
        return dOrg === currentOrg || profile?.role === 'super_admin';
      });
      setQuizAttempts(orgAttempts.length);
      const bestByCategory = new Map<string, { score: number; total: number; pct: number }>();
      orgAttempts.forEach((docSnap) => {
        const d = docSnap.data();
        const cat = String(d.category || 'Islamic Assessment').trim();
        const sc = Number(d.score || 0);
        const tot = Number(d.total_questions || d.total || 0);
        const pct = tot > 0 ? Math.round((sc / tot) * 100) : Number(d.percentage || 0);
        const prev = bestByCategory.get(cat);
        if (!prev || pct > prev.pct) {
          bestByCategory.set(cat, { score: sc, total: tot || 100, pct });
        }
      });
      setQuizSubjectResults(
        Array.from(bestByCategory.entries()).map(([cat, stats], i) => ({
          code: `QZ-${i + 1}`,
          name: cat,
          nameUrdu: cat,
          totalMarks: stats.total,
          obtainedMarks: stats.score,
          grade: stats.pct >= 90 ? 'A+' : stats.pct >= 80 ? 'A' : stats.pct >= 70 ? 'B' : stats.pct >= 60 ? 'C' : 'F',
        }))
      );
      ready.quiz = true;
      finishLoading();
    }, () => {
      ready.quiz = true;
      finishLoading();
    });
    const attendanceUnsub = onSnapshot(query(collection(db, 'attendance'), where('user_id', '==', user.uid), limit(500)), (snap) => {
      const rawRows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((d) => {
          const dOrg = d.organization_id || 'mslb-main';
          return dOrg === currentOrg || profile?.role === 'super_admin';
        });
      const deduped = deduplicateAttendanceRecords(rawRows);
      const present = deduped.filter((d) => d.status === 'present').length;
      setAttendancePct(deduped.length ? Math.round((present / deduped.length) * 100) : 0);
      ready.attendance = true;
      finishLoading();
    }, () => {
      ready.attendance = true;
      finishLoading();
    });
    const certUnsub = onSnapshot(query(collection(db, 'certificates'), where('user_id', '==', user.uid), orderBy('created_at', 'desc'), limit(200)), (snap) => {
      const arr: Certificate[] = [];
      snap.forEach((d) => {
        const data = d.data() as Partial<Certificate> & { organization_id?: string };
        const docOrg = data.organization_id || 'mslb-main';
        if (docOrg !== currentOrg && profile?.role !== 'super_admin') {
          return;
        }
        arr.push({
          id: d.id,
          certificate_id: String(data.certificate_id || d.id),
          user_name: String(data.user_name || ''),
          course_name: String(data.course_name || ''),
          completion_date: String(data.completion_date || ''),
          hijri_date: String(data.hijri_date || ''),
          quiz_category: String(data.quiz_category || ''),
          score: Number(data.score || 0),
          total_questions: Number(data.total_questions || 0),
          percentage: Number(data.percentage || 0),
          grade_label: String(data.grade_label || ''),
          type: String(data.type || 'course_completion'),
        });
      });
      setCerts(arr);
      ready.certs = true;
      finishLoading();
    }, () => {
      ready.certs = true;
      finishLoading();
    });
    return () => {
      quizUnsub();
      attendanceUnsub();
      certUnsub();
    };
  }, [user?.uid, activeOrg?.id, profile?.role]);

  const handleRefresh = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const currentOrg = activeOrg?.id || 'mslb-main';

      const quizSnap = await getDocs(query(collection(db, 'quiz_results'), where('user_id', '==', user.uid), limit(300)));
      const orgAttempts = quizSnap.docs.filter((d) => {
        const dOrg = d.data().organization_id || 'mslb-main';
        return dOrg === currentOrg || profile?.role === 'super_admin';
      });
      setQuizAttempts(orgAttempts.length);

      const attSnap = await getDocs(query(collection(db, 'attendance'), where('user_id', '==', user.uid), limit(500)));
      const rawRows = attSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((d) => {
          const dOrg = d.organization_id || 'mslb-main';
          return dOrg === currentOrg || profile?.role === 'super_admin';
        });
      const deduped = deduplicateAttendanceRecords(rawRows);
      const present = deduped.filter((d) => d.status === 'present').length;
      setAttendancePct(deduped.length ? Math.round((present / deduped.length) * 100) : 0);

      const certSnap = await getDocs(query(collection(db, 'certificates'), where('user_id', '==', user.uid), orderBy('created_at', 'desc'), limit(200)));
      const arr: Certificate[] = [];
      certSnap.forEach((d) => {
        const data = d.data() as Partial<Certificate> & { organization_id?: string };
        const docOrg = data.organization_id || 'mslb-main';
        if (docOrg !== currentOrg && profile?.role !== 'super_admin') return;
        arr.push({
          id: d.id,
          certificate_id: String(data.certificate_id || d.id),
          user_name: String(data.user_name || ''),
          course_name: String(data.course_name || ''),
          completion_date: String(data.completion_date || ''),
          hijri_date: String(data.hijri_date || ''),
          quiz_category: String(data.quiz_category || ''),
          score: Number(data.score || 0),
          total_questions: Number(data.total_questions || 0),
          percentage: Number(data.percentage || 0),
          grade_label: String(data.grade_label || ''),
          type: String(data.type || 'course_completion'),
        });
      });
      setCerts(arr);
    } catch (err) {
      console.warn('[CertificateScreen] pull to refresh error:', err);
      throw err;
    }
  }, [user?.uid, activeOrg?.id, profile?.role]);

  const { refreshing, onRefresh } = usePullToRefresh(handleRefresh);

  const eligible = useMemo(() => quizAttempts > 0 && attendancePct >= 75, [quizAttempts, attendancePct]);

  const buildCertData = (cert: Certificate): QuizCertificateData => {
    const branding = getOrgDisplayBranding(activeOrg);
    return {
      certificateId: cert.certificate_id || cert.id,
      userId: user?.uid || '',
      studentName: cert.user_name || profile?.name || 'Student',
      quizCategory: cert.quiz_category || cert.course_name || 'Islamic Knowledge',
      score: cert.score ?? 0,
      totalQuestions: cert.total_questions ?? 0,
      percentage: cert.percentage ?? 0,
      issueDateGregorian: cert.completion_date || new Date().toLocaleDateString('en-GB'),
      issueDateHijri: cert.hijri_date || getCurrentHijriYearLabel(),
      gradeLabel: cert.grade_label || (cert.type === 'course_completion' ? 'Verified Course Completion' : 'Verified Assessment'),
      institutionName: branding.name,
      institutionArabic: branding.nameArabic,
      institutionSeal: branding.seal,
      createdAtMs: Date.now(),
    };
  };

  const handleOpenCertPreview = (cert: Certificate) => {
    setPreviewCert(buildCertData(cert));
    setPreviewVisible(true);
  };

  // 11.1 — Direct WhatsApp Share from certificate card
  const handleDirectWhatsApp = async (cert: Certificate) => {
    try {
      const data = buildCertData(cert);
      await shareCertificateToWhatsApp(data);
    } catch {
      Alert.alert('Error', 'Could not share to WhatsApp right now.');
    }
  };

  // 11.2 — Direct PNG Image Export from certificate card via Offscreen Canvas Rasterizer
  const handleDirectImageExport = async (cert: Certificate) => {
    try {
      const data = buildCertData(cert);
      const svg = generateCertificateSvg(data, 'emerald');
      setPngJob({
        id: `${data.certificateId}_card_${Date.now()}`,
        svg,
        width: 1200,
        height: 1575,
        cert: data,
      });
    } catch {
      Alert.alert('Error', 'Could not export certificate PNG right now.');
    }
  };

  const generateCertificate = async () => {
    if (!user?.uid || !profile?.name || !selectedCourseId) return;
    if (!eligible || generating) return;
    const course = courses.find((c: Course) => c.id === selectedCourseId);
    if (!course) return;
    try {
      setGenerating(true);
      // Stage E: switched from FastAPI fetch to Firebase callable
      // FastAPI route /certificates/generate remains active for rollback
      const certData = await getCertificate(selectedCourseId);
      
      const branding = getOrgDisplayBranding(activeOrg);
      const newlyCreatedCert: QuizCertificateData = {
        certificateId: certData.certificateId,
        userId: user?.uid || '',
        studentName: profile.name,
        quizCategory: course.name,
        score: 0,
        totalQuestions: 0,
        percentage: 0,
        issueDateGregorian: new Date().toLocaleDateString('en-GB'),
        issueDateHijri: getCurrentHijriYearLabel(),
        gradeLabel: 'Verified Course Completion',
        institutionName: branding.name,
        institutionArabic: branding.nameArabic,
        institutionSeal: branding.seal,
        createdAtMs: Date.now(),
      };

      Alert.alert(
        'Sanad Awarded! 🎓✨',
        `مبارک ہو! آپ کی سند کامیابی کے ساتھ جاری کر دی گئی ہے۔ آپ اسے کس طرح شیئر کرنا چاہیں گے؟`,
        [
          {
            text: 'Preview & Theme',
            onPress: () => {
              setPreviewCert(newlyCreatedCert);
              setPreviewVisible(true);
            },
          },
          {
            text: 'WhatsApp Share',
            onPress: () => {
              void shareCertificateToWhatsApp(newlyCreatedCert);
            },
          },
          {
            text: 'Export Image',
            onPress: () => {
              void shareCertificateImageFile(newlyCreatedCert);
            },
          },
        ]
      );
    } catch {
      Alert.alert('Failed', 'Could not generate certificate right now.');
    } finally {
      setGenerating(false);
    }
  };

  const handleShareExistingCert = (cert: Certificate) => {
    handleOpenCertPreview(cert);
  };

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      <StatusBar barStyle="dark-content" />
      
      {/* ─── Hero Header ─── */}
      <View style={[styles.heroHeader, { paddingTop: insets.top + 16 }]}>
        <View style={styles.heroContent}>
          <View style={styles.heroIconBadge}>
            <Ionicons name="ribbon" size={28} color="#D97706" />
          </View>
          <View style={styles.heroTextContainer}>
            <Text style={styles.heroTitle}>Certificates</Text>
            <Text style={styles.heroSubtitle}>Generate and share official completion certificates for your courses</Text>
          </View>
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading academic status...</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}
          showsVerticalScrollIndicator={false}
          refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          
          {/* ─── Annual Result Sheet (کارکردگی رپورٹ) Banner ─── */}
          <TouchableOpacity
            style={styles.annualResultBanner}
            onPress={() => setResultModalVisible(true)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="View Official Annual Result Sheet"
          >
            <View style={styles.annualResultIconWrap}>
              <Ionicons name="document-text" size={24} color="#D4AF37" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.annualResultHeaderRow}>
                <Text style={styles.annualResultBadge}>OFFICIAL TRANSCRIPT</Text>
                <Text style={styles.annualResultUrdu}>سالانہ تعلیمی رپورٹ</Text>
              </View>
              <Text style={styles.annualResultTitle}>Annual Result Sheet (کارکردگی رپورٹ)</Text>
              <Text style={styles.annualResultSub}>
                View comprehensive marksheet with subject marks, percentage, seal & 1-tap WhatsApp sharing.
              </Text>
            </View>
            <View style={styles.annualResultChevron}>
              <Ionicons name="chevron-forward" size={20} color="#D4AF37" />
            </View>
          </TouchableOpacity>

          {/* ─── Statistics Dashboard ─── */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>📊  ACADEMIC ELIGIBILITY</Text>
            <View style={styles.statsGrid}>
              
              {/* Quiz Attempts Stat Box */}
              <View style={styles.statBox}>
                <View style={styles.statHeaderRow}>
                  <View style={[styles.statIconBadge, { backgroundColor: '#EEF2FF' }]}>
                    <Ionicons name="help-circle" size={22} color="#4F46E5" />
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: quizAttempts > 0 ? '#ECFDF5' : '#FEF3C7' }]}>
                    <Text style={[styles.statusBadgeText, { color: quizAttempts > 0 ? '#047857' : '#B45309' }]}>
                      {quizAttempts > 0 ? '✓ Done' : 'Required'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.statValue}>{quizAttempts}</Text>
                <Text style={styles.statLabel}>Quiz Attempts</Text>
              </View>

              {/* Attendance % Stat Box */}
              <View style={styles.statBox}>
                <View style={styles.statHeaderRow}>
                  <View style={[styles.statIconBadge, { backgroundColor: '#ECFDF5' }]}>
                    <Ionicons name="calendar" size={22} color="#10B981" />
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: attendancePct >= 75 ? '#ECFDF5' : '#FEF3C7' }]}>
                    <Text style={[styles.statusBadgeText, { color: attendancePct >= 75 ? '#047857' : '#B45309' }]}>
                      {attendancePct >= 75 ? '✓ On Track' : '>= 75% Needed'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.statValue}>{attendancePct}%</Text>
                <Text style={styles.statLabel}>Attendance</Text>
              </View>

              {/* Overall Eligibility Banner */}
              <View style={[styles.statBoxFull, { borderColor: eligible ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.2)' }]}>
                <StickerPeelBadge
                  completed={eligible}
                  size={44}
                  accessibilityLabel="Certificate eligibility achievement seal"
                >
                  <View style={[styles.statIconBadge, { backgroundColor: eligible ? '#ECFDF5' : '#FEE2E2' }]}>
                    <Ionicons name={eligible ? "checkmark-circle" : "alert-circle"} size={24} color={eligible ? "#10B981" : "#EF4444"} />
                  </View>
                </StickerPeelBadge>
                <View style={styles.statFullContent}>
                  <Text style={styles.statValueText}>{eligible ? 'Qualified for Certificates' : 'Eligibility Incomplete'}</Text>
                  <Text style={styles.statSubText}>
                    {eligible ? 'You have met all academic criteria to generate course certificates.' : 'Complete at least 1 quiz and achieve 75% attendance to qualify.'}
                  </Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: eligible ? '#ECFDF5' : '#FEE2E2' }]}>
                  <Text style={[styles.statusBadgeText, { color: eligible ? '#047857' : '#B91C1C' }]}>
                    {eligible ? 'ELIGIBLE' : 'LOCKED'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* ─── Course Selector ─── */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>📚  SELECT COURSE</Text>
            <View style={styles.card}>
              {courses.length === 0 ? (
                <Text style={styles.empty}>No courses available right now.</Text>
              ) : (
                <View style={styles.courseList}>
                  {courses.map((course: Course) => {
                    const isSelected = selectedCourseId === course.id;
                    return (
                      <ScalePressable
                        key={course.id}
                        style={[styles.courseChip, isSelected && styles.courseChipActive]}
                        onPress={() => setSelectedCourseId(course.id)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: isSelected }}
                        accessibilityLabel={course.name}
                      >
                        <View style={[styles.courseIconBadge, { backgroundColor: isSelected ? '#D1FAE5' : '#F1F5F9' }]}>
                          <Ionicons name="book" size={20} color={isSelected ? '#047857' : '#64748B'} />
                        </View>
                        <Text style={[styles.courseChipText, isSelected && styles.courseChipTextActive]} numberOfLines={2}>
                          {course.name}
                        </Text>
                        <View style={[styles.radioCircle, isSelected && styles.radioCircleActive]}>
                          {isSelected && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                        </View>
                      </ScalePressable>
                    );
                  })}
                </View>
              )}

              {/* Generate & Share CTA */}
              <TouchableOpacity
                style={[styles.btn, (!eligible || !selectedCourseId || generating) && styles.btnDisabled]}
                disabled={!eligible || !selectedCourseId || generating}
                onPress={generateCertificate}
                accessibilityRole="button"
                accessibilityLabel="Generate and Share Certificate"
              >
                {generating ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name={!eligible ? "lock-closed-outline" : "ribbon-outline"} size={22} color={(!eligible || !selectedCourseId) ? "#94A3B8" : "#FFFFFF"} />
                )}
                <Text style={[styles.btnText, (!eligible || !selectedCourseId) && styles.btnTextDisabled]}>
                  {generating ? 'Generating Certificate...' : 'Generate & Share Certificate'}
                </Text>
              </TouchableOpacity>
              
              {(!eligible || !selectedCourseId) && (
                <Text style={styles.ctaHelperText}>
                  {!eligible ? '⚠️ Meet eligibility requirements above to unlock certificate generation.' : '💡 Please select a course above to generate your official certificate.'}
                </Text>
              )}

              {/* Verify Any Sanad CTA */}
              <TouchableOpacity
                style={styles.verifySanadBtn}
                onPress={() => router.push('/verify-sanad' as any)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Verify any Sanad certificate online"
              >
                <Ionicons name="shield-checkmark-outline" size={18} color="#005F46" />
                <Text style={styles.verifySanadBtnText}>🔍 Verify Any Sanad Online</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ─── My Certificates ─── */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>🏆  MY CERTIFICATES</Text>
            {certs.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={[styles.emptyIconBadge, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="ribbon-outline" size={36} color="#D97706" />
                </View>
                <Text style={styles.emptyTitle}>No Certificates Awarded Yet</Text>
                <Text style={styles.emptyDesc}>
                  Your official completion certificates will appear here once you finish a course and meet the academic eligibility criteria.
                </Text>
                <View style={styles.emptyGuidanceBox}>
                  <Ionicons name="bulb-outline" size={18} color="#D97706" style={{ marginRight: 8 }} />
                  <Text style={styles.emptyGuidanceText}>
                    Complete at least 1 course quiz and maintain 75% attendance to unlock your certificate.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.certList}>
                {certs.map((cert) => (
                  <TouchableOpacity
                    key={cert.id}
                    style={styles.certCard}
                    onPress={() => handleOpenCertPreview(cert)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`View certificate for ${cert.course_name}`}
                  >
                    <View style={[styles.certIconBadge, { backgroundColor: '#FEF3C7' }]}>
                      <Ionicons name="trophy" size={24} color="#D97706" />
                    </View>
                    <View style={styles.certContent}>
                      <Text style={styles.certCourseName} numberOfLines={2}>{cert.course_name}</Text>
                      <Text style={styles.certUserName} numberOfLines={1}>Awarded to: {cert.user_name || profile?.name || 'Student'}</Text>
                      <View style={styles.certDateRow}>
                        <Ionicons name="calendar-outline" size={12} color={COLORS.textMuted} style={{ marginRight: 4 }} />
                        <Text style={styles.certDateText}>{cert.completion_date || 'Completed'}</Text>
                      </View>
                    </View>
                    <View style={styles.certActionsCol}>
                      {/* 11.1: Direct WhatsApp Share */}
                      <TouchableOpacity
                        style={styles.certWhatsAppBtn}
                        onPress={() => handleDirectWhatsApp(cert)}
                        accessibilityRole="button"
                        accessibilityLabel={`Share certificate for ${cert.course_name} on WhatsApp`}
                      >
                        <Ionicons name="logo-whatsapp" size={18} color="#25D366" />
                      </TouchableOpacity>

                      {/* 11.2: Direct Image Export */}
                      <TouchableOpacity
                        style={styles.certImageExportBtn}
                        onPress={() => handleDirectImageExport(cert)}
                        accessibilityRole="button"
                        accessibilityLabel={`Export certificate image for ${cert.course_name}`}
                      >
                        <Ionicons name="image-outline" size={18} color="#D97706" />
                      </TouchableOpacity>

                      {/* View & Preview Modal */}
                      <TouchableOpacity
                        style={styles.certShareBtn}
                        onPress={() => handleOpenCertPreview(cert)}
                        accessibilityRole="button"
                        accessibilityLabel={`View and customize certificate for ${cert.course_name}`}
                      >
                        <Ionicons name="eye-outline" size={18} color="#0FA958" />
                      </TouchableOpacity>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

        </ScrollView>
      )}

      <IslamicCertificateModal
        visible={previewVisible}
        certificate={previewCert}
        onClose={() => setPreviewVisible(false)}
      />
      <AnnualResultSheetModal
        visible={resultModalVisible}
        onClose={() => setResultModalVisible(false)}
        resultData={annualResultData}
      />
      <OffscreenPngRasterizer
        job={pngJob}
        onSuccess={async (dataUrl) => {
          const target = pngJob?.cert;
          setPngJob(null);
          if (target) await shareCertificateImageFile(target, 'emerald', dataUrl);
        }}
        onError={async () => {
          const target = pngJob?.cert;
          setPngJob(null);
          if (target) await shareCertificateImageFile(target, 'emerald');
        }}
      />
    </View>
  );
}

const CARD_RADIUS = 20;
const CARD_BORDER = 'rgba(15, 23, 42, 0.06)';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  loadingText: { marginTop: 12, fontSize: 14, color: '#64748B', fontWeight: '500' },

  /* Hero Header */
  annualResultBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFDF5',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1.5,
    borderColor: '#D4AF37',
    marginBottom: SPACING.md,
    gap: 12,
    ...SHADOWS.card,
  },
  annualResultIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  annualResultHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  annualResultBadge: {
    fontSize: 9,
    fontWeight: '800',
    color: '#92400E',
    letterSpacing: 0.4,
  },
  annualResultUrdu: {
    fontSize: 11,
    fontWeight: '700',
    color: '#065F46',
  },
  annualResultTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E293B',
  },
  annualResultSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 15,
  },
  annualResultChevron: {
    paddingLeft: 4,
  },
  heroHeader: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: CARD_BORDER,
    ...SHADOWS.card,
    shadowOpacity: 0.04,
  },
  heroContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroIconBadge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  heroTextContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  heroSubtitle: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
  },

  /* Body & Sections */
  body: { paddingHorizontal: 16, paddingTop: 20, gap: 24 },
  sectionBlock: { gap: 12 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    marginLeft: 4,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },

  /* Stats Dashboard */
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  statBox: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 16,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    ...SHADOWS.card,
    shadowOpacity: 0.05,
    minHeight: 112,
    justifyContent: 'space-between',
  },
  statHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  statIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  statBoxFull: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 16,
    borderWidth: 1.5,
    ...SHADOWS.card,
    shadowOpacity: 0.05,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statFullContent: {
    flex: 1,
    justifyContent: 'center',
  },
  statValueText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  statSubText: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
  },

  /* Standard Card */
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 20,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    ...SHADOWS.card,
    shadowOpacity: 0.05,
    gap: 16,
  },
  courseList: {
    gap: 12,
  },
  courseChip: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    minHeight: 56,
  },
  courseChipActive: {
    borderColor: '#10B981',
    backgroundColor: '#ECFDF5',
  },
  courseIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  courseChipText: {
    flex: 1,
    color: '#334155',
    fontSize: 15,
    fontWeight: '600',
  },
  courseChipTextActive: {
    color: '#065F46',
    fontWeight: '700',
  },
  radioCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  radioCircleActive: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },

  /* Button */
  btn: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    minHeight: 56,
    width: '100%',
    ...SHADOWS.card,
    shadowOpacity: 0.1,
  },
  btnDisabled: {
    backgroundColor: '#E2E8F0',
    shadowOpacity: 0,
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  btnTextDisabled: {
    color: '#94A3B8',
  },
  ctaHelperText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },

  /* My Certificates List */
  certList: {
    gap: 12,
  },
  certCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 16,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    ...SHADOWS.card,
    shadowOpacity: 0.05,
    minHeight: 80,
  },
  certIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  certContent: {
    flex: 1,
    justifyContent: 'center',
  },
  certCourseName: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  certUserName: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 4,
  },
  certDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  certDateText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '400',
  },
  certActionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 8,
  },
  certWhatsAppBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  certImageExportBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  certShareBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Empty State */
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 24,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    ...SHADOWS.card,
    shadowOpacity: 0.05,
    alignItems: 'center',
    textAlign: 'center',
  },
  emptyIconBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  emptyDesc: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
    maxWidth: 320,
  },
  emptyGuidanceBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    width: '100%',
  },
  emptyGuidanceText: {
    flex: 1,
    fontSize: 12,
    color: '#92400E',
    fontWeight: '600',
    lineHeight: 18,
  },
  empty: {
    color: COLORS.textMuted,
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 12,
  },
  verifySanadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8F5EE',
    borderWidth: 1.5,
    borderColor: '#005F46',
    borderRadius: RADIUS.lg,
    paddingVertical: 12,
    gap: 8,
    marginTop: 10,
  },
  verifySanadBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#005F46',
  },
});
