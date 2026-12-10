/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-unused-vars */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  StyleSheet,
  ScrollView,
  StatusBar,
  TouchableOpacity,
  TextInput,
  Alert,
  Linking,
  Share,
  Animated,
  Platform,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { androidStatusBarBg } from '@/lib/statusBar';
import { useRouter } from 'expo-router';
import { getInstitutionalDateString } from '@/lib/attendanceId';
import { deduplicateAttendanceRecords } from '@/lib/attendanceDeduplication';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  limit,
} from 'firebase/firestore';
import { COLORS, SPACING, RADIUS, SHADOWS } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { isFounderEmail } from '@/lib/founderPolicy';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID, DEFAULT_ORGANIZATION_NAME, getOrgDisplayBranding } from '@/lib/tenantContext';
import { getRenameProfileTitle } from '@/lib/studentLabels';
// Canonical fallback: Madrasatu-s-Salikat Lil Banat
// Unified destinations: /payment (Pay Fees) & /settings (Settings)
export const CANONICAL_INSTITUTION_NAME = 'Madrasatu-s-Salikat Lil Banat';
import { useData } from '@/context/DataContext';
import { db, functions } from '@/lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { WHATSAPP_HELP_URL, MADRASA_WEBSITE_URL, PLAY_STORE_WEB_URL, isValidHttpsUrl, normalizeWhatsAppUrl, prepareExternalUrl } from '@/lib/links';

// ─── Consolidated Central Design System ───
const THEME = COLORS;

type AppSettings = {
  fees_amount: number;
  razorpay_link: string;
  whatsapp_channel: string;
  whatsapp_contact: string;
  instagram: string;
  youtube_link: string;
  telegram_link: string;
  donation_content: string;
  about_madrasa: string;
};

type FeedbackItem = {
  id: string;
  user_name: string;
  message: string;
  rating?: number;
  user_id?: string;
  organization_id?: string;
  tag?: string;
  verified?: boolean;
  created_at?: any;
  updated_at?: any;
};

type PaymentItem = {
  id: string;
  user_id: string;
  user_name: string;
  amount: number;
  state?: 'pending' | 'approved' | 'rejected' | 'verified' | 'submitted' | 'processing' | 'succeeded' | 'failed' | 'cancelled' | 'refunded' | 'disputed' | 'expired';
  status?: 'pending' | 'approved' | 'rejected' | 'verified' | 'submitted' | 'processing' | 'succeeded' | 'failed' | 'cancelled' | 'refunded' | 'disputed' | 'expired';
  provider?: 'razorpay';
  type?: 'fees' | 'sadqa' | 'zakat' | 'fitra' | 'langar';
};

function paymentState(payment: Pick<PaymentItem, 'state' | 'status'>): string {
  return payment.state ?? payment.status ?? 'pending';
}

const DEFAULT_ABOUT_CONTENT = `Dedicated to nurturing authentic Islamic knowledge, noble character, and academic excellence through structured Quranic education, Tajweed, Hadith, Fiqh, and spiritual development.

Our mission is to create confident, knowledgeable, and practicing Muslim women who embody Islamic values while contributing positively to society.

Through structured courses, experienced teachers, live classes, digital learning resources, and continuous guidance, we strive to provide a safe and inspiring environment for lifelong learning.

May Allah ﷻ accept this effort and make it a means of beneficial knowledge for generations to come.`;

const DEFAULT_SETTINGS: AppSettings = {
  fees_amount: 0,
  razorpay_link: '',
  whatsapp_channel: '',
  whatsapp_contact: '',
  instagram: '',
  youtube_link: '',
  telegram_link: '',
  donation_content: 'Your sadaqah, zakat, fitrah and charity support help students access Islamic education with dignity and consistency.',
  about_madrasa: '',
};

const ISLAMIC_INSPIRATIONS = [
  { type: "Quran Verse", arabic: "رَّبِّ زِدْنِي عِلْمًا", translation: "My Lord, increase me in knowledge.", source: "Surah Taha 20:114" },
  { type: "Hadith", arabic: "خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ", translation: "The best of you are those who learn the Quran and teach it.", source: "Sahih Bukhari" },
  { type: "Masnoon Dua", arabic: "اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا", translation: "O Allah, I ask You for beneficial knowledge, acceptable provision, and righteous deeds.", source: "Sunan Ibn Majah" },
  { type: "Islamic Quote", arabic: "الْعِلْمُ نُورٌ يَقْذِفُهُ اللَّهُ فِي قَلْبِ مَنْ يَشَاءُ", translation: "Knowledge is a light that Allah casts into the heart of whom He wills.", source: "Imam Malik (RA)" },
  { type: "Masnoon Dua", arabic: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ", translation: "Our Lord, give us in this world [that which is] good and in the Hereafter [that which is] good and protect us from the punishment of the Fire.", source: "Surah Al-Baqarah 2:201" }
];

function SectionCard({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  return (
    <Animated.View style={[styles.sectionCard, { opacity: fadeAnim }]}>
      <View style={styles.sectionCardHeader}>
        <View style={styles.sectionCardIconBox}>
          <Ionicons name={icon as any} size={18} color={THEME.primary} />
        </View>
        <Text style={styles.sectionCardTitle}>{title}</Text>
      </View>
      <View style={styles.goldAccent} />
      {children}
    </Animated.View>
  );
}

type AboutMadrasaSectionProps = {
  aboutMadrasa: string;
  madrasaName: string;
  madrasaWebsite?: string;
  activeOrgId?: string;
  isAdmin: boolean;
  onSaved: (aboutMadrasa: string) => void;
};

const AboutMadrasaSection = React.memo(function AboutMadrasaSection({
  aboutMadrasa,
  madrasaName,
  madrasaWebsite,
  activeOrgId,
  isAdmin,
  onSaved,
}: AboutMadrasaSectionProps) {
  const [aboutDraft, setAboutDraft] = useState(aboutMadrasa);
  const [aboutError, setAboutError] = useState('');
  const [savingAbout, setSavingAbout] = useState(false);
  const [focused, setFocused] = useState(false);
  const [serverChangedWhileEditing, setServerChangedWhileEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const editingRef = useRef(false);
  const latestServerAboutRef = useRef(aboutMadrasa);

  useEffect(() => {
    const serverValueChanged = aboutMadrasa !== latestServerAboutRef.current;
    if (serverValueChanged) {
      latestServerAboutRef.current = aboutMadrasa;
    }

    if (editingRef.current) {
      if (serverValueChanged) {
        setServerChangedWhileEditing(true);
      }
      return;
    }

    setAboutDraft(aboutMadrasa);
    setServerChangedWhileEditing(false);
  }, [aboutMadrasa]);

  const saveAboutMadrasa = async () => {
    if (!isAdmin || savingAbout) return;
    const cleanedAbout = aboutDraft.trim();
    if (serverChangedWhileEditing && cleanedAbout !== latestServerAboutRef.current.trim()) {
      const message = 'About content changed on the server while you were editing. Review the latest displayed value before saving again.';
      setAboutError(message);
      Alert.alert('Refresh Required', message);
      return;
    }
    setAboutError('');
    setSavingAbout(true);
    const targetOrgId = activeOrgId || DEFAULT_ORGANIZATION_ID;
    try {
      try {
        const updateCall = httpsCallable(functions, 'updateOrganizationSettings');
        await updateCall({
          organization_id: targetOrgId,
          about_madrasa: cleanedAbout,
        });
      } catch (fnErr) {
        console.warn('[About] updateOrganizationSettings failed, direct write fallback:', fnErr);
        await setDoc(doc(db, 'organizations', targetOrgId), {
          about_madrasa: cleanedAbout,
          updated_at: serverTimestamp(),
        }, { merge: true });
      }

      if (targetOrgId === DEFAULT_ORGANIZATION_ID) {
        const settingsRef = doc(db, 'app_settings', 'platform');
        await setDoc(settingsRef, {
          profile: { about_madrasa: cleanedAbout },
          updated_at: serverTimestamp(),
        }, { merge: true });
      }

      latestServerAboutRef.current = cleanedAbout;
      setServerChangedWhileEditing(false);
      onSaved(cleanedAbout);
      setAboutDraft(cleanedAbout);
      Alert.alert('Saved', 'About Our Madrasa updated successfully.');
    } catch (error: any) {
      console.error('[About] saveAboutMadrasa ERROR', error);
      const message = error?.message || 'Could not save About Our Madrasa content. Please check your connection and try again.';
      setAboutError(message);
      Alert.alert('Save failed', message);
    } finally {
      setSavingAbout(false);
    }
  };

  const hasContent = Boolean(aboutMadrasa && aboutMadrasa.trim().length > 0);
  const websiteUrl = madrasaWebsite?.trim() || (activeOrgId === DEFAULT_ORGANIZATION_ID ? MADRASA_WEBSITE_URL : '');

  return (
    <SectionCard title="About Our Madrasa" icon="leaf-outline">
      <View style={{ marginBottom: 8 }}>
        {hasContent ? (
          <>
            <Text style={[styles.bodyText, { lineHeight: 22 }]} numberOfLines={expanded ? undefined : 4}>
              {aboutMadrasa}
            </Text>
            <TouchableOpacity
              onPress={() => setExpanded(!expanded)}
              style={styles.readMoreBtn}
              accessibilityRole="button"
              accessibilityLabel={expanded ? "Read Less" : "Read More"}
            >
              <Text style={styles.readMoreText}>{expanded ? "Read Less ▲" : "Read More ▼"}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <View style={{ paddingVertical: SPACING.sm }}>
            <Text style={[styles.bodyText, { lineHeight: 20, color: THEME.textMuted, fontStyle: 'italic' }]}>
              {isAdmin
                ? "No madrasa introduction added yet. As an administrator, you can write and publish your madrasa's details and mission below."
                : `Welcome to ${madrasaName || 'our madrasa'}. Official overview and introduction will be shared here soon by the madrasa administration.`}
            </Text>
          </View>
        )}

        {websiteUrl ? (
          <TouchableOpacity
            style={styles.websiteLinkButton}
            onPress={() => Linking.openURL(websiteUrl)}
            accessibilityRole="button"
            accessibilityLabel="Visit Official Madrasa Website"
          >
            <Ionicons name="globe-outline" size={16} color={THEME.primary} />
            <Text style={styles.websiteLinkButtonText}>Visit Official Website</Text>
            <Ionicons name="open-outline" size={14} color={THEME.primary} />
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.premiumDivider} />
      {isAdmin ? (
        <>
          <Text style={[styles.inputLabel, { marginTop: SPACING.md }]}>Editable About Content</Text>
          <TextInput
            style={[styles.input, styles.aboutTextArea, focused && styles.inputFocused]}
            value={aboutDraft}
            onChangeText={setAboutDraft}
            multiline
            placeholder="Write the complete About Our Madrasa content..."
            placeholderTextColor={THEME.textMuted}
            onFocus={() => {
              editingRef.current = true;
              setFocused(true);
            }}
            onBlur={() => {
              editingRef.current = false;
              setFocused(false);
            }}
          />
          {serverChangedWhileEditing ? <Text style={styles.inputWarning}>Latest server content changed while you are editing. Review before saving.</Text> : null}
          {aboutError ? <Text style={styles.inputError}>{aboutError}</Text> : null}
          <TouchableOpacity style={styles.secondaryBtn} onPress={saveAboutMadrasa} disabled={savingAbout} accessibilityRole="button" accessibilityLabel="Save About Content">
            <Text style={styles.secondaryBtnText}>{savingAbout ? 'Saving About...' : 'Save About'}</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </SectionCard>
  );
});

export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth >= 768;
  const gridColumns = isTablet ? 4 : 2;
  const GRID_GAP = 10;
  // scrollContent has padding: 16 (16 on left, 16 on right = 32dp total horizontal offset)
  const availableContentWidth = Math.max(0, windowWidth - 32);
  const gridCardWidth = Math.floor((availableContentWidth - ((gridColumns - 1) * GRID_GAP)) / gridColumns);

  const { user, profile, signOut, updateProfileName } = useAuth();
  const { lessonProgress, courses, books } = useData();
  const router = useRouter();
  const { activeOrg, activeOrgId, loading: orgLoading } = useActiveOrganization();
  const effectiveOrgId = activeOrg?.id || activeOrgId || DEFAULT_ORGANIZATION_ID;
  const isDefaultOrg = !orgLoading && Boolean(activeOrg?.id) && effectiveOrgId === DEFAULT_ORGANIZATION_ID;
  const isSuperAdmin = profile?.role === 'super_admin' || isFounderEmail(profile?.email || user?.email);
  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin' || isSuperAdmin;
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'assistant_teacher';

  const [editNameModalVisible, setEditNameModalVisible] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState('');
  const [isNameInputFocused, setIsNameInputFocused] = useState(false);

  const lastUpdateMs = useMemo(() => {
    if (!profile?.name_updated_at) return null;
    if (profile.name_updated_at?.toMillis) return profile.name_updated_at.toMillis();
    if (profile.name_updated_at?.seconds) return profile.name_updated_at.seconds * 1000;
    if (typeof profile.name_updated_at === 'number') return profile.name_updated_at;
    if (profile.name_updated_at instanceof Date) return profile.name_updated_at.getTime();
    return null;
  }, [profile?.name_updated_at]);

  const COOLDOWN_DAYS = 30;
  const COOLDOWN_MS = COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  const isCooldownActive = useMemo(() => {
    if (!lastUpdateMs) return false;
    return (Date.now() - lastUpdateMs) < COOLDOWN_MS;
  }, [lastUpdateMs, COOLDOWN_MS]);

  const daysRemaining = useMemo(() => {
    if (!lastUpdateMs || !isCooldownActive) return 0;
    return Math.ceil((lastUpdateMs + COOLDOWN_MS - Date.now()) / (24 * 60 * 60 * 1000));
  }, [lastUpdateMs, isCooldownActive, COOLDOWN_MS]);

  const nextAllowedDateStr = useMemo(() => {
    if (!lastUpdateMs) return '';
    const d = new Date(lastUpdateMs + COOLDOWN_MS);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }, [lastUpdateMs, COOLDOWN_MS]);

  const handleOpenEditNameModal = useCallback(() => {
    setNameDraft(profile?.name || '');
    setNameError('');
    setEditNameModalVisible(true);
  }, [profile?.name]);

  const handleSaveName = async () => {
    if (savingName || isCooldownActive) return;
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setNameError('Please enter your full name.');
      return;
    }
    if (trimmed.length < 3 || trimmed.length > 40) {
      setNameError('Name must be between 3 and 40 characters.');
      return;
    }
    const validCharRegex = /^[\p{L}\s'-]+$/u;
    if (!validCharRegex.test(trimmed)) {
      setNameError('Name can only contain letters, spaces, and hyphens.');
      return;
    }
    const restrictedKeywords = ['admin', 'super admin', 'super_admin', 'moderator', 'principal', 'ustaadha', 'ustadha', 'founder', 'system', 'staff'];
    const lowerName = trimmed.toLowerCase();
    if (restrictedKeywords.some((kw) => lowerName.includes(kw))) {
      setNameError('Name cannot contain official titles like "Admin", "Moderator", "Ustaadha", or "Founder".');
      return;
    }
    if (trimmed === profile?.name) {
      setNameError('Please enter a new name different from your current one.');
      return;
    }
    setNameError('');
    setSavingName(true);
    try {
      const res = await updateProfileName(trimmed);
      if (res.success) {
        setEditNameModalVisible(false);
        Alert.alert(
          'Alhamdulillah! ✨',
          'Your profile name has been updated successfully. Next name edit will be unlocked after 30 days.'
        );
      } else {
        setNameError(res.error || 'Failed to update name.');
      }
    } catch (err: any) {
      const msg = err?.message || 'Unexpected error occurred.';
      setNameError(msg);
    } finally {
      setSavingName(false);
    }
  };

  const [inspirationIdx, setInspirationIdx] = useState(0);
  const lessonsCompletedCount = useMemo(() => Object.values(lessonProgress || {}).filter((p: any) => p?.completed).length, [lessonProgress]);
  const quizzesCompletedCount = useMemo(() => Object.values(lessonProgress || {}).filter((p: any) => p?.quizCompleted).length, [lessonProgress]);
  const totalCoursesCount = useMemo(() => Array.isArray(courses) ? courses.length : 0, [courses]);
  const totalBooksCount = useMemo(() => Array.isArray(books) ? books.length : 0, [books]);

  const [teacherLiveCount, setTeacherLiveCount] = useState(0);
  const [teacherSubmissionsCount, setTeacherSubmissionsCount] = useState(0);
  const [teacherAttendanceCount, setTeacherAttendanceCount] = useState(0);

  const myAssignedCoursesCount = useMemo(() => {
    if (!courses) return 0;
    if (!profile?.name) return courses.length;
    const teacherNameNorm = profile.name.trim().toLowerCase();
    const assigned = courses.filter(
      (c) =>
        (c.teacher_name && c.teacher_name.toLowerCase().includes(teacherNameNorm)) ||
        (user?.uid && (c as any).teacher_id === user.uid)
    );
    return assigned.length > 0 ? assigned.length : courses.length;
  }, [courses, profile?.name, user?.uid]);

  useEffect(() => {
    if (!isTeacher || !user?.uid || orgLoading) return;
    const targetOrg = (effectiveOrgId || DEFAULT_ORGANIZATION_ID).trim();

    const qLive = query(collection(db, 'live_classes'), where('teacher_id', '==', user.uid), limit(50));
    const unsubLive = onSnapshot(qLive, (snap) => {
      const count = snap.docs.filter((d) => {
        const data = d.data() as any;
        const docOrg = (data.organization_id || DEFAULT_ORGANIZATION_ID).trim();
        return docOrg === targetOrg && (data.status === 'live' || data.status === 'scheduled');
      }).length;
      setTeacherLiveCount(count);
    }, () => {});

    const qSub = isDefaultOrg
      ? query(collection(db, 'submissions'), where('status', '==', 'submitted'), limit(20))
      : query(collection(db, 'submissions'), where('organization_id', '==', targetOrg), where('status', '==', 'submitted'), limit(20));
    const unsubSub = onSnapshot(qSub, (snap) => setTeacherSubmissionsCount(snap.size), () => {});

    const todayStr = getInstitutionalDateString(new Date());
    const qAtt = isDefaultOrg
      ? query(collection(db, 'attendance'), where('date', '==', todayStr), limit(100))
      : query(collection(db, 'attendance'), where('organization_id', '==', targetOrg), where('date', '==', todayStr), limit(100));
    const unsubAtt = onSnapshot(qAtt, (snap) => {
      const raw = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      const deduped = deduplicateAttendanceRecords(raw);
      setTeacherAttendanceCount(deduped.length);
    }, () => {});

    return () => {
      unsubLive();
      unsubSub();
      unsubAtt();
    };
  }, [isTeacher, user?.uid, orgLoading, isDefaultOrg, effectiveOrgId]);

  const rotateInspiration = useCallback(() => {
    setInspirationIdx((prev) => (prev + 1) % ISLAMIC_INSPIRATIONS.length);
  }, []);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [fbMessage, setFbMessage] = useState('');
  const [fbRating, setFbRating] = useState('5');
  const [selectedAspect, setSelectedAspect] = useState<string>('Live Classes');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [testimonialTab, setTestimonialTab] = useState<'all' | 'highest' | 'verified'>('all');
  const [myPayments, setMyPayments] = useState<PaymentItem[]>([]);
  const [donationAmount, setDonationAmount] = useState('');
  const [editingFeedbackId, setEditingFeedbackId] = useState<string | null>(null);
  const [editingFeedbackMsg, setEditingFeedbackMsg] = useState('');
  const [editingFeedbackRating, setEditingFeedbackRating] = useState<number>(5);
  const [editingFeedbackTag, setEditingFeedbackTag] = useState('');
  const [savingFeedbackEdit, setSavingFeedbackEdit] = useState(false);
  const [exportingCollection, setExportingCollection] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState('');
  const [donationError, setDonationError] = useState('');
  const [feedbackError, setFeedbackError] = useState('');
  const [socialError, setSocialError] = useState('');
  const [focusedInput, setFocusedInput] = useState<string | null>(null);
  
  const testimonials = useMemo(() => {
    const liveItems = feedback.map((f) => ({
      id: f.id,
      user_name: f.user_name || 'Student',
      user_id: f.user_id,
      rating: f.rating || 5,
      message: f.message,
      tag: f.tag || 'Islamic Learning',
      verified: f.verified ?? true,
      timeAgo: f.created_at
        ? (f.created_at.toDate ? f.created_at.toDate().toLocaleDateString() : new Date(f.created_at).toLocaleDateString())
        : 'Recent',
    }));

    const combined = liveItems;

    if (testimonialTab === 'highest') {
      return combined.filter((t) => (t.rating || 5) >= 5);
    }
    if (testimonialTab === 'verified') {
      return combined.filter((t) => t.verified);
    }
    return combined.slice(0, 20);
  }, [feedback, testimonialTab, activeOrgId]);

  const avgRating = useMemo(() => {
    if (!testimonials.length) return '5.0';
    const sum = testimonials.reduce((acc, f) => acc + (Number(f.rating) || 5), 0);
    return (sum / testimonials.length).toFixed(1);
  }, [testimonials]);

  const positivePercent = useMemo(() => {
    if (!testimonials.length) return '100%';
    const count = testimonials.filter((f) => (Number(f.rating) || 5) >= 4).length;
    return `${Math.round((count / testimonials.length) * 100)}%`;
  }, [testimonials]);

  const mySubmittedFeedback = useMemo(() => feedback.filter(f => f.user_id === user?.uid), [feedback, user?.uid]);

  const earnedBadges = useMemo(() => {
    const list = [];
    if (user?.metadata?.creationTime) list.push({ id: 'active', title: 'Active Member', desc: `Joined ${activeOrg?.name || 'Madrasa'}`, icon: 'ribbon-outline', color: '#10B981' });
    if (lessonsCompletedCount >= 1) list.push({ id: 'first_lesson', title: 'First Lesson', desc: 'Completed your first Islamic lesson', icon: 'book-outline', color: '#4F46E5' });
    if (lessonsCompletedCount >= 5) list.push({ id: 'dedicated', title: 'Dedicated Learner', desc: 'Completed 5+ Islamic lessons', icon: 'flame-outline', color: '#D97706' });
    if (quizzesCompletedCount >= 1) list.push({ id: 'first_quiz', title: 'First Quiz', desc: 'Attempted your first knowledge assessment', icon: 'help-circle-outline', color: '#8B5CF6' });
    if (quizzesCompletedCount >= 5) list.push({ id: 'quiz_master', title: 'Quiz Master', desc: 'Completed 5+ quizzes', icon: 'trophy-outline', color: THEME.gold });
    return list;
  }, [user, lessonsCompletedCount, quizzesCompletedCount]);

  const handleAboutSaved = useCallback((aboutMadrasa: string) => {
    setSettings((prev) => ({ ...prev, about_madrasa: aboutMadrasa }));
  }, []);

  const serialize = (value: any): any => {
    if (value?.toDate && typeof value.toDate === 'function') {
      try {
        return value.toDate().toISOString();
      } catch {
        return value;
      }
    }
    if (Array.isArray(value)) return value.map((v) => serialize(v));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, serialize(v)]));
    }
    return value;
  };

  const exportCollection = async (collectionName: 'users' | 'courses' | 'payments' | 'feedback') => {
    if (!isAdmin) return;
    setExportingCollection(collectionName);
    try {
      const targetOrg = effectiveOrgId || DEFAULT_ORGANIZATION_ID;
      const canExportAll = isDefaultOrg && profile?.role === 'super_admin';
      const q = canExportAll
        ? query(collection(db, collectionName), limit(1000))
        : query(collection(db, collectionName), where('organization_id', '==', targetOrg), limit(1000));
      const snap = await getDocs(q);
      const data = snap.docs.map((d) => ({ id: d.id, ...serialize(d.data()) }));
      await Share.share({
        message: JSON.stringify(
          {
            exported_at: new Date().toISOString(),
            collection: collectionName,
            count: data.length,
            data,
          },
          null,
          2,
        ),
      });
    } catch (err: any) {
      Alert.alert('Export Failed', err?.message || `Could not export ${collectionName}.`);
    } finally {
      setExportingCollection(null);
    }
  };

  useEffect(() => {
    if (!isDefaultOrg) return;
    const settingsRef = doc(db, 'app_settings', 'platform');
    const unsubscribe = onSnapshot(
      settingsRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as any;
        const ytTgLegacy = String(data.youtube_telegram || '').trim();
        const profileSettings = data.profile && typeof data.profile === 'object' ? data.profile : {};
        const canonicalAbout = typeof profileSettings.about_madrasa === 'string'
          ? profileSettings.about_madrasa
          : '';

        setSettings((prev) => ({
          ...prev,
          fees_amount: Number(data.fees_amount || 0),
          razorpay_link: data.razorpay_link || '',
          whatsapp_channel: data.whatsapp_channel || '',
          whatsapp_contact: data.whatsapp_contact || '',
          instagram: data.instagram || '',
          youtube_link: data.youtube_link || ytTgLegacy || '',
          telegram_link: data.telegram_link || '',
          donation_content: data.donation_content || prev.donation_content,
          about_madrasa: prev.about_madrasa || canonicalAbout,
        }));
      },
      (error) => {
        console.error('[About] loadSettings onSnapshot ERROR', error);
      },
    );
    return unsubscribe;
  }, [isDefaultOrg]);

  useEffect(() => {
    if (!activeOrg) return;
    const orgAny = activeOrg as any;
    setSettings((prev) => ({
      ...prev,
      fees_amount: isDefaultOrg ? prev.fees_amount : Number(orgAny.standard_fee ?? orgAny.monthly_fee ?? 0),
      razorpay_link: isDefaultOrg ? prev.razorpay_link : '',
      whatsapp_channel: isDefaultOrg ? (activeOrg.whatsapp_channel ?? prev.whatsapp_channel) : (activeOrg.whatsapp_channel ?? ''),
      whatsapp_contact: isDefaultOrg ? (activeOrg.whatsapp_contact ?? prev.whatsapp_contact) : (activeOrg.whatsapp_contact ?? ''),
      instagram: isDefaultOrg ? (activeOrg.instagram ?? prev.instagram) : (activeOrg.instagram ?? ''),
      youtube_link: isDefaultOrg ? (activeOrg.youtube_link ?? prev.youtube_link) : (activeOrg.youtube_link ?? ''),
      telegram_link: isDefaultOrg ? (activeOrg.telegram_link ?? prev.telegram_link) : (activeOrg.telegram_link ?? ''),
      donation_content: isDefaultOrg ? (orgAny.donation_content ?? prev.donation_content) : String(orgAny.donation_content ?? ''),
      about_madrasa: isDefaultOrg ? (activeOrg.about_madrasa ?? prev.about_madrasa) : (activeOrg.about_madrasa ?? ''),
    }));
  }, [activeOrg, isDefaultOrg]);

  useEffect(() => {
    const targetOrgId = activeOrgId || DEFAULT_ORGANIZATION_ID;
    const q = query(
      collection(db, 'feedback'),
      where('organization_id', '==', targetOrgId),
      orderBy('created_at', 'desc'),
      limit(50)
    );

    let fallbackUnsub: (() => void) | null = null;
    const unsub = onSnapshot(
      q,
      (snap) => {
        const arr: FeedbackItem[] = [];
        snap.forEach((d) => arr.push({ id: d.id, ...(d.data() as any) }));
        setFeedback(arr);
      },
      (err) => {
        console.warn('[About] feedback onSnapshot with orderBy failed, fallback query without orderBy:', err);
        const fallbackQ = query(
          collection(db, 'feedback'),
          where('organization_id', '==', targetOrgId),
          limit(50)
        );
        fallbackUnsub = onSnapshot(fallbackQ, (fallbackSnap) => {
          const arr: FeedbackItem[] = [];
          fallbackSnap.forEach((d) => arr.push({ id: d.id, ...(d.data() as any) }));
          arr.sort((a, b) => {
            const timeA = a.created_at?.toMillis ? a.created_at.toMillis() : new Date(a.created_at || 0).getTime();
            const timeB = b.created_at?.toMillis ? b.created_at.toMillis() : new Date(b.created_at || 0).getTime();
            return timeB - timeA;
          });
          setFeedback(arr);
        });
      }
    );

    return () => {
      unsub();
      if (fallbackUnsub) fallbackUnsub();
    };
  }, [activeOrgId]);

  useEffect(() => {
    if (!user) return;
    const targetOrg = effectiveOrgId || DEFAULT_ORGANIZATION_ID;
    const q = isDefaultOrg
      ? query(
          collection(db, 'payments'),
          where('user_id', '==', user.uid),
          orderBy('created_at', 'desc'),
          limit(50)
        )
      : query(
          collection(db, 'payments'),
          where('user_id', '==', user.uid),
          where('organization_id', '==', targetOrg),
          orderBy('created_at', 'desc'),
          limit(50)
        );
    const unsub = onSnapshot(q, (snap) => {
      const arr: PaymentItem[] = [];
      snap.forEach((d) => {
        const data = d.data() as any;
        if ((data.organization_id || DEFAULT_ORGANIZATION_ID) !== targetOrg) return;
        arr.push({ id: d.id, ...data });
      });
      setMyPayments(arr);
    });
    return unsub;
  }, [user, user?.uid, effectiveOrgId, isDefaultOrg]);

  const saveSettings = async () => {
    if (!isAdmin) return;
    const settingsPayload = {
      fees_amount: settings.fees_amount,
      ...(isDefaultOrg ? { razorpay_link: settings.razorpay_link } : {}),
      whatsapp_channel: settings.whatsapp_channel,
      whatsapp_contact: settings.whatsapp_contact,
      instagram: settings.instagram,
      youtube_link: settings.youtube_link,
      telegram_link: settings.telegram_link,
      donation_content: settings.donation_content,
    };
    try {
      if (isDefaultOrg) {
        await setDoc(doc(db, 'app_settings', 'platform'), {
          ...settingsPayload,
          updated_at: serverTimestamp(),
        }, { merge: true });
      }
      await setDoc(doc(db, 'organizations', effectiveOrgId), {
        standard_fee: settings.fees_amount,
        monthly_fee: settings.fees_amount,
        whatsapp_channel: settings.whatsapp_channel,
        whatsapp_contact: settings.whatsapp_contact,
        instagram: settings.instagram,
        youtube_link: settings.youtube_link,
        telegram_link: settings.telegram_link,
        donation_content: settings.donation_content,
        updated_at: serverTimestamp(),
      }, { merge: true });
      Alert.alert('Saved', 'Settings updated successfully.');
    } catch (error: any) {
      console.error('[About] saveSettings ERROR', error);
      Alert.alert('Save failed', error?.message || 'Could not save settings.');
    }
  };

  const saveSocialSettings = async () => {
    if (!isAdmin) return;
    if (!settings.whatsapp_channel.trim() && !settings.whatsapp_contact.trim() && !settings.instagram.trim() && !settings.youtube_link.trim() && !settings.telegram_link.trim()) {
      setSocialError('Add at least one social/contact link before saving.');
      return;
    }
    setSocialError('');
    const targetOrgId = activeOrgId || DEFAULT_ORGANIZATION_ID;
    const socialPayload = {
      whatsapp_channel: settings.whatsapp_channel.trim(),
      whatsapp_contact: settings.whatsapp_contact.trim(),
      instagram: settings.instagram.trim(),
      youtube_link: settings.youtube_link.trim(),
      telegram_link: settings.telegram_link.trim(),
    };

    try {
      try {
        const updateCall = httpsCallable(functions, 'updateOrganizationSettings');
        await updateCall({
          organization_id: targetOrgId,
          ...socialPayload,
        });
      } catch (fnErr) {
        console.warn('[About] updateOrganizationSettings failed, direct write fallback:', fnErr);
        await setDoc(doc(db, 'organizations', targetOrgId), {
          ...socialPayload,
          updated_at: serverTimestamp(),
        }, { merge: true });
      }

      if (targetOrgId === DEFAULT_ORGANIZATION_ID) {
        await setDoc(doc(db, 'app_settings', 'platform'), {
          ...socialPayload,
          updated_at: serverTimestamp(),
        }, { merge: true });
      }

      Alert.alert('Saved', 'Official Social & Support links for your madrasa updated successfully.');
    } catch (error: any) {
      console.error('[About] saveSocialSettings ERROR', error);
      Alert.alert('Save failed', error?.message || 'Could not save settings.');
    }
  };

  const submitFeedback = async () => {
    if (!user || !profile) return;
    if (!fbMessage.trim()) {
      setFeedbackError('Feedback message is required.');
      Alert.alert('Missing', 'Please write your feedback message.');
      return;
    }
    setFeedbackError('');
    setSubmittingFeedback(true);
    const targetOrgId = activeOrgId || DEFAULT_ORGANIZATION_ID;
    try {
      const parsed = Number(fbRating || 5);
      await addDoc(collection(db, 'feedback'), {
        user_id: user.uid,
        user_name: profile.name || user.displayName || 'Student',
        message: fbMessage.trim(),
        rating: Number.isFinite(parsed) && parsed > 0 ? Math.min(5, Math.max(1, parsed)) : 5,
        tag: selectedAspect || 'General Experience',
        organization_id: targetOrgId,
        created_at: serverTimestamp(),
      });
      setFbMessage('');
      setFbRating('5');
      Alert.alert('جزاك الله خيرا / Thank You! ✨', 'Your valuable feedback has been submitted successfully.');
    } catch (error: any) {
      console.log('[About] submitFeedback ERROR', error);
      Alert.alert('Error', error?.message || 'Could not submit feedback right now.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const startEditingFeedback = (item: any) => {
    setEditingFeedbackId(item.id);
    setEditingFeedbackMsg(item.message);
    setEditingFeedbackRating(Number(item.rating) || 5);
    setEditingFeedbackTag(item.tag || 'Islamic Learning');
  };

  const saveFeedbackEdit = async () => {
    if (!editingFeedbackId) return;
    if (!editingFeedbackMsg.trim()) {
      Alert.alert('Required', 'Feedback message cannot be empty.');
      return;
    }
    setSavingFeedbackEdit(true);
    try {
      await updateDoc(doc(db, 'feedback', editingFeedbackId), {
        message: editingFeedbackMsg.trim(),
        rating: editingFeedbackRating,
        tag: editingFeedbackTag.trim() || 'Islamic Learning',
        updated_at: serverTimestamp(),
      });
      setEditingFeedbackId(null);
      setEditingFeedbackMsg('');
      Alert.alert('Saved', 'Feedback updated successfully.');
    } catch (error: any) {
      console.log('[About] saveFeedbackEdit ERROR', error);
      Alert.alert('Error', error?.message || 'Could not save feedback edit.');
    } finally {
      setSavingFeedbackEdit(false);
    }
  };

  const deleteFeedback = async (id: string) => {
    Alert.alert(
      'Delete Feedback',
      'Are you sure you want to delete this student feedback / testimonial?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteDoc(doc(db, 'feedback', id));
              setFeedback((prev) => prev.filter((item) => item.id !== id));
              Alert.alert('Deleted', 'Feedback has been deleted successfully.');
            } catch (error: any) {
              console.log('[About] deleteFeedback ERROR', error);
              Alert.alert('Error', error?.message || 'Could not delete feedback.');
            }
          },
        },
      ]
    );
  };

  const openHelp = async () => {
    const rawTarget = settings.whatsapp_contact || activeOrg?.whatsapp_contact || activeOrg?.phone || (isDefaultOrg ? WHATSAPP_HELP_URL : '');
    const url = normalizeWhatsAppUrl(rawTarget);
    if (!url) {
      Alert.alert(
        'Madrasa Support',
        activeOrg?.email
          ? `WhatsApp support is not added yet. Please contact your madrasa at ${activeOrg.email}.`
          : 'Your madrasa has not added a WhatsApp support number yet.'
      );
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      if (isDefaultOrg) {
        try {
          await Linking.openURL(WHATSAPP_HELP_URL);
          return;
        } catch {}
      }
      Alert.alert('Unavailable', 'Could not open WhatsApp right now.');
    }
  };

  const openSocialLink = async (url: string, label: string) => {
    try {
      if (!url?.trim()) {
        Alert.alert('Not set', `${label} link is not configured yet.`);
        return;
      }
      const clean = url.trim();
      const canOpen = await Linking.canOpenURL(clean);
      if (!canOpen) {
        Alert.alert('Unavailable', `Could not open ${label} right now.`);
        return;
      }
      await Linking.openURL(clean);
    } catch {
      Alert.alert('Unavailable', `Could not open ${label} right now.`);
    }
  };

  const shareApp = async () => {
    const portalUrl = activeOrg?.website || MADRASA_WEBSITE_URL;
    await Share.share({
      message:
        `Join ${getOrgDisplayBranding(activeOrg, activeOrgId).name} on the official Suffah Digital Madrasa app for live classes, Quran, courses & Sanad certificates:\n` +
        `📲 Google Play: ${PLAY_STORE_WEB_URL}\n` +
        `🌐 Website: ${portalUrl}`,
    });
  };

  const getLatestPaymentSettings = async () => {
    if (!isDefaultOrg) {
      const orgAny = activeOrg as any;
      return {
        fees_amount: Number(orgAny?.standard_fee ?? orgAny?.monthly_fee ?? settings.fees_amount ?? 0),
      };
    }
    const platformSnap = await getDoc(doc(db, 'app_settings', 'platform'));
    const globalSnap = await getDoc(doc(db, 'app_settings', 'global'));
    const data = {
      ...(platformSnap.exists() ? (platformSnap.data() as any) : {}),
      ...(globalSnap.exists() ? (globalSnap.data() as any) : {}),
    };
    return {
      fees_amount: Number(data.fees_amount ?? settings.fees_amount ?? 0),
    };
  };

  const donate = async (_donationType: 'sadqa' | 'zakat' | 'fitra' | 'langar') => {
    router.push('/payment?domain=donation');
  };

  const savePaymentSettings = async () => {
    if (!isAdmin) return;
    const feeAmount = Number(settings.fees_amount || 0);
    if (!Number.isFinite(feeAmount) || feeAmount < 0) {
      setPaymentError('Fees amount must be 0 or greater.');
      Alert.alert('Invalid Fees', 'Fees amount must be 0 or greater.');
      return;
    }
    setPaymentError('');
    await saveSettings();
  };

  const scrollRef = useRef<ScrollView>(null);

  const safePush = (path: string) => {
    try {
      if (!path) return;
      router.push(path as any);
    } catch {
      // no-op
    }
  };

  const handleSignOutConfirm = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out of your account on this device?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut();
            } finally {
              router.replace('/auth/login');
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={androidStatusBarBg(THEME.background)} />
      
      {/* ─── Hero Header Bar ─── */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerRow}>
          <View style={styles.headerTitleBox}>
            <Text style={styles.headerTitle}>
              {isAdmin ? 'Institutional Administration' : isTeacher ? 'Faculty Services & Profile' : 'Student Services & Profile'}
            </Text>
            <Text style={styles.headerSubtitle}>{activeOrg?.name ? `${activeOrg.name} • Portal` : 'Suffah • Digital Madrasa Portal'}</Text>
          </View>
          <TouchableOpacity
            style={styles.headerSettingBtn}
            onPress={() => safePush('/settings')}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Open Settings"
          >
            <Ionicons name="settings-outline" size={20} color={THEME.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        testID="about-scroll"
      >
        {profile && (
          <>
            {/* ─── 1. Profile / Identity Card ─── */}
            <View style={styles.premiumProfileCard} testID="user-profile-card">
              <View style={styles.profileHeaderRow}>
                <View style={styles.premiumAvatarContainer}>
                  <Text style={styles.premiumAvatarText}>
                    {(profile.name || user?.displayName || 'U').charAt(0).toUpperCase()}
                  </Text>
                  <View style={styles.avatarRing} />
                </View>
                <View style={styles.profileMainInfo}>
                  <View style={styles.nameAndEditRow}>
                    <Text style={styles.premiumName} numberOfLines={1}>
                      {profile.name || user?.displayName || (isAdmin ? 'Executive Admin' : isTeacher ? 'Faculty Member' : 'Student')}
                    </Text>
                    {profile.role === 'student' ? (
                      <TouchableOpacity
                        onPress={handleOpenEditNameModal}
                        style={styles.editNameIconBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Edit Profile Name"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="pencil-outline" size={15} color={THEME.primary} />
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        onPress={() => {
                          Alert.alert(
                            'Institutional Identity',
                            'Faculty and Administration names are official credentials linked to course certifications and schedules. To modify staff records, please contact the administrator.'
                          );
                        }}
                        style={styles.editNameIconBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Staff Identity Info"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="information-circle-outline" size={15} color={THEME.textMuted} />
                      </TouchableOpacity>
                    )}
                  </View>
                  <Text style={styles.studentIdText}>
                    {isAdmin ? 'SYS ID' : isTeacher ? 'FACULTY ID' : 'STUDENT ID'}: #{isAdmin ? 'SYS-ADM-' : isTeacher ? 'TCH-' : 'MST-'}{(user?.uid || profile?.uid || '000000').slice(0, 6).toUpperCase()}
                  </Text>
                </View>
              </View>

              <View style={styles.premiumBadgesContainer}>
                <View style={[styles.premiumRoleBadge, (isAdmin || isTeacher) && styles.execAdminRoleBadge]}>
                  <Ionicons
                    name={isAdmin ? 'shield-checkmark' : isTeacher ? 'school' : 'person'}
                    size={14}
                    color={isAdmin || isTeacher ? '#FFFFFF' : THEME.gold}
                  />
                  <Text style={[styles.premiumRoleBadgeText, (isAdmin || isTeacher) && styles.execAdminRoleBadgeText]}>
                    {profile.role === 'super_admin' ? 'SUPER ADMIN' : profile.role === 'admin' ? 'ADMINISTRATOR' : isTeacher ? 'FACULTY / USTAADHA' : (profile.role || 'student').toUpperCase()}
                  </Text>
                </View>

                {(profile.status === 'approved' || profile.role === 'admin' || isTeacher) && (
                  <View style={styles.verifiedBadge}>
                    <Ionicons name="checkmark-circle" size={14} color={THEME.success} />
                    <Text style={styles.verifiedBadgeText}>Verified</Text>
                  </View>
                )}

                <View style={[
                  styles.premiumStatusBadge,
                  profile.status === 'pending' && styles.premiumStatusPending,
                  (profile.status === 'deactivated' || profile.status === 'rejected' || profile.status === 'suspended') && styles.premiumStatusInactive,
                ]}>
                  <View style={[
                    styles.premiumStatusDot,
                    profile.status === 'pending' && styles.premiumStatusDotPending,
                    (profile.status === 'deactivated' || profile.status === 'rejected' || profile.status === 'suspended') && styles.premiumStatusDotInactive,
                  ]} />
                  <Text style={[
                    styles.premiumStatusText,
                    profile.status === 'pending' && styles.premiumStatusTextPending,
                    (profile.status === 'deactivated' || profile.status === 'rejected' || profile.status === 'suspended') && styles.premiumStatusTextInactive,
                  ]}>
                    {profile.status === 'approved' ? 'Active' : profile.status === 'pending' ? 'Pending' : profile.status === 'deactivated' ? 'Deactivated' : profile.status === 'rejected' ? 'Rejected' : profile.status === 'suspended' ? 'Suspended' : 'Active'}
                  </Text>
                </View>
              </View>

              <View style={styles.premiumDivider} />

              <View style={styles.premiumInfoGrid}>
                <View style={styles.premiumInfoRow}>
                  <Ionicons name="mail-outline" size={18} color={THEME.primary} style={styles.premiumInfoIcon} />
                  <Text style={styles.premiumInfoText} numberOfLines={1}>{profile.email || user?.email || 'No Email Registered'}</Text>
                </View>
                {!!user?.phoneNumber && (
                  <View style={styles.premiumInfoRow}>
                    <Ionicons name="call-outline" size={18} color={THEME.primary} style={styles.premiumInfoIcon} />
                    <Text style={styles.premiumInfoText}>{user.phoneNumber}</Text>
                  </View>
                )}
                {!!user?.metadata?.creationTime && (
                  <View style={styles.premiumInfoRow}>
                    <Ionicons name="calendar-outline" size={18} color={THEME.primary} style={styles.premiumInfoIcon} />
                    <Text style={styles.premiumInfoText}>
                      Enrolled: {new Date(user.metadata.creationTime).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                    </Text>
                  </View>
                )}
                {!!user?.metadata?.lastSignInTime && (
                  <View style={styles.premiumInfoRow}>
                    <Ionicons name="time-outline" size={18} color={THEME.primary} style={styles.premiumInfoIcon} />
                    <Text style={styles.premiumInfoText}>
                      Last Active: {new Date(user.metadata.lastSignInTime).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </Text>
                  </View>
                )}
                {isAdmin && (
                  <View style={styles.execSummaryBox}>
                    <Text style={styles.execSummaryTitle}>🔐 Active Executive Authorization</Text>
                    <Text style={styles.execSummaryText}>
                      Full Administrative Access: LMS Coursework, User Database, Live Class Broadcasting, Payments & Security.
                    </Text>
                  </View>
                )}
                {isTeacher && (
                  <View style={[styles.execSummaryBox, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}>
                    <Text style={[styles.execSummaryTitle, { color: THEME.primary }]}>📚 Faculty Instructional Authorization</Text>
                    <Text style={[styles.execSummaryText, { color: THEME.textMain }]}>
                      Authorized for Course Syllabus, Live Streaming, Daily Attendance Logging, and Student Assessments.
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {isAdmin ? (
              /* ─── Admin Overview ─── */
              <View style={styles.statsSectionContainer}>
                <Text style={styles.sectionSubtitleText}>🛡️ Executive Control Overview</Text>
                <View style={styles.execPermissionsCard}>
                  <View style={styles.execPermHeader}>
                    <Ionicons name="key" size={18} color={THEME.primary} />
                    <Text style={styles.execPermTitle}>Platform Permissions</Text>
                  </View>
                  <Text style={styles.execPermDesc}>
                    Authenticated with executive root privileges across the {activeOrg?.name || 'campus'} educational infrastructure.
                  </Text>
                  <View style={styles.execPermGrid}>
                    <View style={styles.execPermChip}><Ionicons name="people" size={13} color="#1565C0" /><Text style={styles.execPermChipText}>User Control</Text></View>
                    <View style={styles.execPermChip}><Ionicons name="school" size={13} color="#2E7D32" /><Text style={styles.execPermChipText}>Academics</Text></View>
                    <View style={styles.execPermChip}><Ionicons name="videocam" size={13} color="#E65100" /><Text style={styles.execPermChipText}>Live Streams</Text></View>
                    <View style={styles.execPermChip}><Ionicons name="analytics" size={13} color="#6A1B9A" /><Text style={styles.execPermChipText}>Financials</Text></View>
                  </View>
                </View>

                <Text style={[styles.sectionSubtitleText, { marginTop: SPACING.md }]}>⚡ Executive Command Shortcuts</Text>
                <View style={styles.statsGrid}>
                  <TouchableOpacity style={[styles.statCardItem, { width: gridCardWidth }]} onPress={() => safePush('/(tabs)')} accessibilityRole="button" accessibilityLabel="Admin Dashboard Home">
                    <View style={[styles.statIconBox, { backgroundColor: '#EEF2FF' }]}>
                      <Ionicons name="speedometer-outline" size={20} color="#4F46E5" />
                    </View>
                    <Text style={styles.statCardValue}>Control Hub</Text>
                    <Text style={styles.statCardLabel}>Full Dashboard</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.statCardItem, { width: gridCardWidth }]} onPress={() => safePush('/admin/organization-settings')} accessibilityRole="button" accessibilityLabel="Madrasa Settings">
                    <View style={[styles.statIconBox, { backgroundColor: '#ECFDF5' }]}>
                      <Ionicons name="business-outline" size={20} color="#10B981" />
                    </View>
                    <Text style={styles.statCardValue}>Settings</Text>
                    <Text style={styles.statCardLabel}>Bank, UPI & Profile</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.statCardItem, { width: gridCardWidth }]} onPress={() => safePush('/admin/send-push')} accessibilityRole="button" accessibilityLabel="Broadcast">
                    <View style={[styles.statIconBox, { backgroundColor: '#FEF3C7' }]}>
                      <Ionicons name="megaphone-outline" size={20} color="#D97706" />
                    </View>
                    <Text style={styles.statCardValue}>Broadcast</Text>
                    <Text style={styles.statCardLabel}>Push Notifications</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.statCardItem, { width: gridCardWidth }]} onPress={() => safePush('/fatawa/manage')} accessibilityRole="button" accessibilityLabel="Dar-ul-Iftaa">
                    <View style={[styles.statIconBox, { backgroundColor: '#F5F3FF' }]}>
                      <Ionicons name="ribbon-outline" size={20} color="#7C3AED" />
                    </View>
                    <Text style={styles.statCardValue}>Fatawa</Text>
                    <Text style={styles.statCardLabel}>Dar-ul-Iftaa Q&A</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : isTeacher ? (
              <>
                {/* ─── 2A. Teacher Teaching Overview (Clickable Live Data) ─── */}
                <View style={styles.statsSectionContainer}>
                  <Text style={styles.sectionSubtitleText}>📖 Teaching Workspace Overview</Text>
                  <View style={styles.statsGrid}>
                    <TouchableOpacity
                      style={[styles.statCardItem, { width: gridCardWidth }]}
                      onPress={() => safePush('/(tabs)/courses')}
                      accessibilityRole="button"
                      accessibilityLabel="My Courses"
                    >
                      <View style={[styles.statIconBox, { backgroundColor: '#ECFDF5' }]}>
                        <Ionicons name="book" size={20} color={THEME.primary} />
                      </View>
                      <Text style={styles.statCardValue}>{myAssignedCoursesCount}</Text>
                      <Text style={styles.statCardLabel}>My Courses</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.statCardItem, { width: gridCardWidth }]}
                      onPress={() => safePush('/live-class')}
                      accessibilityRole="button"
                      accessibilityLabel="Live Classes"
                    >
                      <View style={[styles.statIconBox, { backgroundColor: '#FEF3C7' }]}>
                        <Ionicons name="videocam" size={20} color="#D97706" />
                      </View>
                      <Text style={styles.statCardValue}>{teacherLiveCount}</Text>
                      <Text style={styles.statCardLabel}>Live Classes</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.statCardItem, { width: gridCardWidth }]}
                      onPress={() => safePush('/attendance')}
                      accessibilityRole="button"
                      accessibilityLabel="Attendance Log"
                    >
                      <View style={[styles.statIconBox, { backgroundColor: '#EFF6FF' }]}>
                        <Ionicons name="people" size={20} color="#2563EB" />
                      </View>
                      <Text style={styles.statCardValue}>{teacherAttendanceCount}</Text>
                      <Text style={styles.statCardLabel}>Today's Attendance</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.statCardItem, { width: gridCardWidth }]}
                      onPress={() => safePush('/(tabs)/quiz')}
                      accessibilityRole="button"
                      accessibilityLabel="Submissions"
                    >
                      <View style={[styles.statIconBox, { backgroundColor: '#FDF2F8' }]}>
                        <Ionicons name="clipboard" size={20} color="#DB2777" />
                      </View>
                      <Text style={styles.statCardValue}>{teacherSubmissionsCount}</Text>
                      <Text style={styles.statCardLabel}>Submissions</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* ─── 2B. Personal Academic Performance & Stats (Preserved) ─── */}
                <View style={styles.statsSectionContainer}>
                  <Text style={styles.sectionSubtitleText}>📊 Institutional Curriculum Stats</Text>
                  <View style={styles.statsGrid}>
                    <View style={[styles.statCardItem, { width: gridCardWidth }]}>
                      <View style={[styles.statIconBox, { backgroundColor: '#EEF2FF' }]}>
                        <Ionicons name="school-outline" size={20} color="#4F46E5" />
                      </View>
                      <Text style={styles.statCardValue}>{totalCoursesCount}</Text>
                      <Text style={styles.statCardLabel}>Total Courses</Text>
                    </View>
                    <View style={[styles.statCardItem, { width: gridCardWidth }]}>
                      <View style={[styles.statIconBox, { backgroundColor: '#ECFDF5' }]}>
                        <Ionicons name="checkmark-circle-outline" size={20} color="#10B981" />
                      </View>
                      <Text style={styles.statCardValue}>{lessonsCompletedCount}</Text>
                      <Text style={styles.statCardLabel}>Lessons Done</Text>
                    </View>
                    <View style={[styles.statCardItem, { width: gridCardWidth }]}>
                      <View style={[styles.statIconBox, { backgroundColor: '#FEF3C7' }]}>
                        <Ionicons name="help-circle-outline" size={20} color="#D97706" />
                      </View>
                      <Text style={styles.statCardValue}>{quizzesCompletedCount}</Text>
                      <Text style={styles.statCardLabel}>Quizzes Passed</Text>
                    </View>
                    <View style={[styles.statCardItem, { width: gridCardWidth }]}>
                      <View style={[styles.statIconBox, { backgroundColor: '#F5F3FF' }]}>
                        <Ionicons name="library-outline" size={20} color="#7C3AED" />
                      </View>
                      <Text style={styles.statCardValue}>{totalBooksCount}</Text>
                      <Text style={styles.statCardLabel}>Library Books</Text>
                    </View>
                  </View>
                </View>

                {/* ─── 3. Earned Achievements (Preserved) ─── */}
                <View style={styles.statsSectionContainer}>
                  <Text style={styles.sectionSubtitleText}>🏆 Faculty Honors & Badges</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.badgesScroll}>
                    <View style={styles.badgeCard}>
                      <View style={[styles.badgeIconBox, { backgroundColor: '#10B98118' }]}>
                        <Ionicons name="school" size={22} color="#10B981" />
                      </View>
                      <Text style={styles.badgeTitle} numberOfLines={1}>Faculty Member</Text>
                      <Text style={styles.badgeDesc} numberOfLines={2}>Verified Islamic educator at {activeOrg?.name || 'Madrasa'}</Text>
                    </View>
                    {earnedBadges.map((b) => (
                      <View key={b.id} style={styles.badgeCard}>
                        <View style={[styles.badgeIconBox, { backgroundColor: b.color + '18' }]}>
                          <Ionicons name={b.icon as any} size={22} color={b.color} />
                        </View>
                        <Text style={styles.badgeTitle} numberOfLines={1}>{b.title}</Text>
                        <Text style={styles.badgeDesc} numberOfLines={2}>{b.desc}</Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </>
            ) : (
              <>
                {/* ─── 2. Academic Performance & Stats (2x2 Balanced Grid) ─── */}
                <View style={styles.statsSectionContainer}>
                  <Text style={styles.sectionSubtitleText}>📊 Academic Performance</Text>
                  <View style={styles.statsGrid}>
                    <View style={[styles.statCardItem, { width: gridCardWidth }]}>
                      <View style={[styles.statIconBox, { backgroundColor: '#EEF2FF' }]}>
                        <Ionicons name="book" size={20} color="#4F46E5" />
                      </View>
                      <Text style={styles.statCardValue}>{totalCoursesCount}</Text>
                      <Text style={styles.statCardLabel}>Courses</Text>
                    </View>
                    <View style={[styles.statCardItem, { width: gridCardWidth }]}>
                      <View style={[styles.statIconBox, { backgroundColor: '#ECFDF5' }]}>
                        <Ionicons name="checkmark-circle" size={20} color="#10B981" />
                      </View>
                      <Text style={styles.statCardValue}>{lessonsCompletedCount}</Text>
                      <Text style={styles.statCardLabel}>Lessons Done</Text>
                    </View>
                    <View style={[styles.statCardItem, { width: gridCardWidth }]}>
                      <View style={[styles.statIconBox, { backgroundColor: '#FEF3C7' }]}>
                        <Ionicons name="help-circle" size={20} color="#D97706" />
                      </View>
                      <Text style={styles.statCardValue}>{quizzesCompletedCount}</Text>
                      <Text style={styles.statCardLabel}>Quizzes Passed</Text>
                    </View>
                    <View style={[styles.statCardItem, { width: gridCardWidth }]}>
                      <View style={[styles.statIconBox, { backgroundColor: '#F5F3FF' }]}>
                        <Ionicons name="library" size={20} color="#7C3AED" />
                      </View>
                      <Text style={styles.statCardValue}>{totalBooksCount}</Text>
                      <Text style={styles.statCardLabel}>Library Books</Text>
                    </View>
                  </View>
                </View>

                {/* ─── 3. Earned Achievements ─── */}
                <View style={styles.statsSectionContainer}>
                  <Text style={styles.sectionSubtitleText}>🏆 Earned Badges</Text>
                  {earnedBadges.length === 0 ? (
                    <View style={styles.emptyBadgesCard}>
                      <Ionicons name="trophy-outline" size={28} color={THEME.textMuted} />
                      <Text style={styles.emptyBadgesTitle}>Start Learning to Earn Badges!</Text>
                      <Text style={styles.emptyBadgesDesc}>Complete lessons and quiz assessments to unlock Islamic student honors.</Text>
                    </View>
                  ) : (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.badgesScroll}>
                      {earnedBadges.map((b) => (
                        <View key={b.id} style={styles.badgeCard}>
                          <View style={[styles.badgeIconBox, { backgroundColor: b.color + '18' }]}>
                            <Ionicons name={b.icon as any} size={22} color={b.color} />
                          </View>
                          <Text style={styles.badgeTitle} numberOfLines={1}>{b.title}</Text>
                          <Text style={styles.badgeDesc} numberOfLines={2}>{b.desc}</Text>
                        </View>
                      ))}
                    </ScrollView>
                  )}
                </View>
              </>
            )}

            {/* ─── 4. Quick Actions (Categorized 2-Column Responsive Grid) ─── */}
            <View style={styles.quickActionsContainer}>
              <Text style={styles.quickActionsTitle}>⚡ Quick Actions</Text>

              <Text style={styles.quickActionCategoryTitle}>{isTeacher ? 'Teaching & Academics' : 'Academic Services'}</Text>
              <View style={styles.quickActionsGrid}>
                {isTeacher ? (
                  <>
                    <TouchableOpacity
                      style={[styles.quickActionCard, { width: gridCardWidth }]}
                      onPress={() => safePush('/sabaq-diary')}
                      accessibilityRole="button"
                      accessibilityLabel="Sabaq Diary, Daily evaluations"
                    >
                      <View style={[styles.quickActionIconWrapper, { backgroundColor: '#ECFDF5' }]}>
                        <Ionicons name="journal-outline" size={20} color="#047857" />
                      </View>
                      <View style={styles.quickActionContent}>
                        <Text style={styles.quickActionText} numberOfLines={2}>Sabaq & Manzil</Text>
                        <Text style={styles.quickActionSubText} numberOfLines={2}>Daily Evaluation</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.quickActionCard, { width: gridCardWidth }]}
                      onPress={() => safePush('/fatawa/manage')}
                      accessibilityRole="button"
                      accessibilityLabel="Dar-ul-Iftaa Scholar Q&A"
                    >
                      <View style={[styles.quickActionIconWrapper, { backgroundColor: '#FEF3C7' }]}>
                        <Ionicons name="ribbon-outline" size={20} color="#D97706" />
                      </View>
                      <View style={styles.quickActionContent}>
                        <Text style={styles.quickActionText} numberOfLines={2}>Dar-ul-Iftaa</Text>
                        <Text style={styles.quickActionSubText} numberOfLines={2}>Answer Questions</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.quickActionCard, { width: gridCardWidth }]}
                      onPress={() => safePush('/(tabs)/library')}
                      accessibilityRole="button"
                      accessibilityLabel="Library, Islamic Books"
                    >
                      <View style={[styles.quickActionIconWrapper, { backgroundColor: '#EEF2FF' }]}>
                        <Ionicons name="library-outline" size={20} color="#4F46E5" />
                      </View>
                      <View style={styles.quickActionContent}>
                        <Text style={styles.quickActionText} numberOfLines={2}>Islamic Library</Text>
                        <Text style={styles.quickActionSubText} numberOfLines={2}>Reference Texts</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.quickActionCard, { width: gridCardWidth }]}
                      onPress={() => safePush('/(tabs)/chats')}
                      accessibilityRole="button"
                      accessibilityLabel="Faculty Chat, Direct Messages"
                    >
                      <View style={[styles.quickActionIconWrapper, { backgroundColor: '#FAF5FF' }]}>
                        <Ionicons name="chatbubbles-outline" size={20} color="#9333EA" />
                      </View>
                      <View style={styles.quickActionContent}>
                        <Text style={styles.quickActionText} numberOfLines={2}>Faculty Chat</Text>
                        <Text style={styles.quickActionSubText} numberOfLines={2}>1-on-1 Messages</Text>
                      </View>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <TouchableOpacity
                      style={[styles.quickActionCard, { width: gridCardWidth }]}
                      onPress={() => safePush('/(tabs)/courses')}
                      accessibilityRole="button"
                      accessibilityLabel="My Courses, Continue learning"
                    >
                      <View style={[styles.quickActionIconWrapper, { backgroundColor: '#ECFDF5' }]}>
                        <Ionicons name="book-outline" size={20} color={THEME.primary} />
                      </View>
                      <View style={styles.quickActionContent}>
                        <Text style={styles.quickActionText} numberOfLines={2}>My Courses</Text>
                        <Text style={styles.quickActionSubText} numberOfLines={2}>Study materials</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.quickActionCard, { width: gridCardWidth }]}
                      onPress={() => safePush('/(tabs)/library')}
                      accessibilityRole="button"
                      accessibilityLabel="Library, Islamic Books"
                    >
                      <View style={[styles.quickActionIconWrapper, { backgroundColor: '#EEF2FF' }]}>
                        <Ionicons name="library-outline" size={20} color="#4F46E5" />
                      </View>
                      <View style={styles.quickActionContent}>
                        <Text style={styles.quickActionText} numberOfLines={2}>Library</Text>
                        <Text style={styles.quickActionSubText} numberOfLines={2}>Islamic Books</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.quickActionCard, { width: gridCardWidth }]}
                      onPress={() => safePush('/(tabs)/quiz')}
                      accessibilityRole="button"
                      accessibilityLabel="Quiz History, View Results"
                    >
                      <View style={[styles.quickActionIconWrapper, { backgroundColor: '#F5F3FF' }]}>
                        <Ionicons name="help-circle-outline" size={20} color="#7C3AED" />
                      </View>
                      <View style={styles.quickActionContent}>
                        <Text style={styles.quickActionText} numberOfLines={2}>Quiz & Certificates</Text>
                        <Text style={styles.quickActionSubText} numberOfLines={2}>Test & Results</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.quickActionCard, { width: gridCardWidth }]}
                      onPress={() => safePush('/(tabs)/certificate')}
                      accessibilityRole="button"
                      accessibilityLabel="Annual Result Sheet, Marksheet & Transcripts"
                    >
                      <View style={[styles.quickActionIconWrapper, { backgroundColor: '#FEF3C7' }]}>
                        <Ionicons name="ribbon-outline" size={20} color="#D97706" />
                      </View>
                      <View style={styles.quickActionContent}>
                        <Text style={styles.quickActionText} numberOfLines={2}>Annual Results</Text>
                        <Text style={styles.quickActionSubText} numberOfLines={2}>کارکردگی رپورٹ</Text>
                      </View>
                    </TouchableOpacity>
                  </>
                )}
              </View>

              <Text style={styles.quickActionCategoryTitle}>Faith & Tools</Text>
              <View style={styles.quickActionsGrid}>
                <TouchableOpacity
                  style={[styles.quickActionCard, { width: gridCardWidth }]}
                  onPress={() => safePush('/prayer-times')}
                  accessibilityRole="button"
                  accessibilityLabel="Prayer Times, Today's Salah"
                >
                  <View style={[styles.quickActionIconWrapper, { backgroundColor: '#E0F2FE' }]}>
                    <Ionicons name="time-outline" size={20} color="#0284C7" />
                  </View>
                  <View style={styles.quickActionContent}>
                    <Text style={styles.quickActionText} numberOfLines={2}>Prayer Times</Text>
                    <Text style={styles.quickActionSubText} numberOfLines={2}>Salah Schedule</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.quickActionCard, { width: gridCardWidth }]}
                  onPress={() => safePush('/qibla')}
                  accessibilityRole="button"
                  accessibilityLabel="Qibla, Kaaba Direction"
                >
                  <View style={[styles.quickActionIconWrapper, { backgroundColor: '#FEF3C7' }]}>
                    <Ionicons name="compass-outline" size={20} color="#D97706" />
                  </View>
                  <View style={styles.quickActionContent}>
                    <Text style={styles.quickActionText} numberOfLines={2}>Qibla Finder</Text>
                    <Text style={styles.quickActionSubText} numberOfLines={2}>Kaaba Direction</Text>
                  </View>
                </TouchableOpacity>
              </View>

              <Text style={styles.quickActionCategoryTitle}>{isTeacher ? 'Communication & Account' : 'Account & Services'}</Text>
              <View style={styles.quickActionsGrid}>
                <TouchableOpacity
                  style={[styles.quickActionCard, { width: gridCardWidth }]}
                  onPress={() => safePush('/(tabs)/notifications')}
                  accessibilityRole="button"
                  accessibilityLabel="Notifications, Recent updates"
                >
                  <View style={[styles.quickActionIconWrapper, { backgroundColor: '#EEF2FF' }]}>
                    <Ionicons name="notifications-outline" size={20} color="#4F46E5" />
                  </View>
                  <View style={styles.quickActionContent}>
                    <Text style={styles.quickActionText} numberOfLines={2}>Notifications</Text>
                    <Text style={styles.quickActionSubText} numberOfLines={2}>Announcements</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.quickActionCard, styles.logoutQuickActionCard, { width: gridCardWidth }]}
                  onPress={handleSignOutConfirm}
                  accessibilityRole="button"
                  accessibilityLabel="Logout, Sign out"
                >
                  <View style={[styles.quickActionIconWrapper, { backgroundColor: '#FEE2E2' }]}>
                    <Ionicons name="log-out-outline" size={20} color={THEME.error} />
                  </View>
                  <View style={styles.quickActionContent}>
                    <Text style={[styles.quickActionText, { color: THEME.error }]} numberOfLines={2}>Sign Out</Text>
                    <Text style={[styles.quickActionSubText, { color: THEME.error + 'AA' }]} numberOfLines={2}>End session</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}

        {/* ─── 5. Admin Controls (Role Protected) ─── */}
        {isAdmin && (
          <View style={styles.adminCard} testID="admin-controls">
            <View style={styles.adminTitleRow}>
              <Ionicons name="shield-checkmark" size={18} color={THEME.primary} />
              <Text style={styles.adminTitle}>Administrative Tools</Text>
            </View>
            
            <TouchableOpacity style={styles.adminItem} onPress={() => safePush('/admin/users')} testID="manage-users-btn">
              <Ionicons name="people-outline" size={20} color={THEME.primary} />
              <Text style={styles.adminItemText}>Manage Users Roster</Text>
              <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.adminItem} onPress={() => safePush('/admin/add-book')} testID="admin-add-book-link">
              <Ionicons name="book-outline" size={20} color={THEME.primary} />
              <Text style={styles.adminItemText}>Add Library Book</Text>
              <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.adminItem} onPress={() => safePush('/admin/manage-academics')} testID="manage-academics-btn">
              <Ionicons name="school-outline" size={20} color={THEME.primary} />
              <Text style={styles.adminItemText}>Manage Teachers & Courses</Text>
              <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.adminItem} onPress={() => safePush('/admin/payments')} testID="manage-payments-btn">
              <Ionicons name="card-outline" size={20} color={THEME.primary} />
              <Text style={styles.adminItemText}>Manage Payments & Audits</Text>
              <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
            </TouchableOpacity>
            
            {isSuperAdmin && (
              <>
                <TouchableOpacity style={styles.adminItem} onPress={() => safePush('/admin/privacy-requests')} testID="privacy-requests-btn">
                  <Ionicons name="shield-checkmark-outline" size={20} color={THEME.primary} />
                  <Text style={styles.adminItemText}>Privacy & Deletion Requests</Text>
                  <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
                </TouchableOpacity>
                
                <TouchableOpacity style={styles.adminItem} onPress={() => safePush('/admin/analytics')}>
                  <Ionicons name="stats-chart-outline" size={20} color={THEME.primary} />
                  <Text style={styles.adminItemText}>Analytics & Health Dashboard</Text>
                  <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
                </TouchableOpacity>
              </>
            )}
            
            <TouchableOpacity style={styles.adminItem} onPress={() => safePush('/admin/send-push')} testID="send-push-btn">
              <Ionicons name="notifications-outline" size={20} color={THEME.primary} />
              <Text style={styles.adminItemText}>Send Push Notifications</Text>
              <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
            </TouchableOpacity>
            
            {isSuperAdmin && (
              <>
                <TouchableOpacity style={styles.adminItem} onPress={() => safePush('/admin/moderation')} testID="moderation-btn">
                  <Ionicons name="flag-outline" size={20} color={THEME.primary} />
                  <Text style={styles.adminItemText}>Community Moderation Queue</Text>
                  <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
                </TouchableOpacity>
                
                <TouchableOpacity style={styles.adminItem} onPress={() => safePush('/admin/security')} testID="security-btn">
                  <Ionicons name="shield-outline" size={20} color={THEME.primary} />
                  <Text style={styles.adminItemText}>Security Diagnostics</Text>
                  <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
                </TouchableOpacity>

                <View style={styles.exportBlock}>
                  <Text style={styles.subTitle}>Database Data Export</Text>
                  <Text style={styles.bodyText}>
                    Export clean JSON backups of Firestore collections directly:
                  </Text>
                  <View style={styles.exportRow}>
                    {(['users', 'courses', 'payments', 'feedback'] as const).map((name) => (
                      <TouchableOpacity
                        key={name}
                        style={[styles.secondaryBtn, styles.exportBtn]}
                        onPress={() => exportCollection(name)}
                        disabled={!!exportingCollection}
                        accessibilityRole="button"
                        accessibilityLabel={`Export ${name} collection`}
                      >
                        {exportingCollection === name ? (
                          <ActivityIndicator size="small" color={THEME.primary} />
                        ) : (
                          <Text style={styles.secondaryBtnText}>Export {name}</Text>
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </>
            )}
          </View>
        )}

        {/* ─── 7. Feedback & Community Testimonials ─── */}
        <SectionCard title="Student Feedback & Experiences" icon="chatbox-ellipses-outline">
          {/* Top Rating Scorecard Summary */}
          <View style={styles.testimonialScorecard}>
            <View style={styles.scorecardMainCol}>
              <Text style={styles.scorecardBigNum}>{avgRating}</Text>
              <View style={styles.scorecardStarsRow}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Ionicons
                    key={s}
                    name={s <= Math.round(Number(avgRating)) ? 'star' : 'star-outline'}
                    size={16}
                    color="#F59E0B"
                  />
                ))}
              </View>
              <Text style={styles.scorecardTotalText}>
                {testimonials.length > 0 ? `Based on ${testimonials.length} reviews` : 'Overall Student Rating'}
              </Text>
            </View>

            <View style={styles.scorecardDivider} />

            <View style={styles.scorecardStatsCol}>
              <View style={styles.scoreStatRow}>
                <Ionicons name="ribbon-outline" size={15} color="#059669" />
                <Text style={styles.scoreStatText}>{positivePercent} Positive Feedback</Text>
              </View>
              <View style={styles.scoreStatRow}>
                <Ionicons name="checkmark-circle-outline" size={15} color="#005F46" />
                <Text style={styles.scoreStatText}>Verified Student Reviews</Text>
              </View>
              <View style={styles.scoreStatRow}>
                <Ionicons name="shield-checkmark-outline" size={15} color="#D97706" />
                <Text style={styles.scoreStatText}>Verified Campus Community</Text>
              </View>
            </View>
          </View>

          {/* Form to Share Experience */}
          {mySubmittedFeedback.length > 0 ? (
            <View style={styles.mySubmittedFeedbackCard}>
              <View style={styles.submittedHeader}>
                <View style={styles.submittedBadge}>
                  <Ionicons name="checkmark-circle" size={16} color="#059669" />
                  <Text style={styles.submittedBadgeText}>Your Experience Submitted</Text>
                </View>
                <Text style={styles.submittedDate}>
                  {mySubmittedFeedback[0].created_at ? new Date(mySubmittedFeedback[0].created_at).toLocaleDateString() : 'Recent'}
                </Text>
              </View>
              <Text style={styles.submittedMsgText}>"{mySubmittedFeedback[0].message}"</Text>
              <View style={styles.submittedFooterRow}>
                <View style={styles.starRowCompact}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Ionicons
                      key={s}
                      name={s <= (mySubmittedFeedback[0].rating || 5) ? 'star' : 'star-outline'}
                      size={14}
                      color="#F59E0B"
                    />
                  ))}
                  <Text style={styles.ratingNumText}>({mySubmittedFeedback[0].rating || 5}/5)</Text>
                </View>
                <Text style={styles.submittedNote}>جزاك الله خيرا — Active Submission</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 14, marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                <TouchableOpacity
                  onPress={() => startEditingFeedback(mySubmittedFeedback[0])}
                  accessibilityRole="button"
                  accessibilityLabel="Edit My Feedback"
                >
                  <Text style={styles.actionLink}>Edit My Feedback</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => deleteFeedback(mySubmittedFeedback[0].id)}
                  accessibilityRole="button"
                  accessibilityLabel="Delete My Feedback"
                >
                  <Text style={[styles.actionLink, { color: THEME.error }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.feedbackFormCard}>
              <Text style={styles.feedbackFormHeading}>Share Your Feedback & Experience</Text>
              <Text style={styles.feedbackFormSub}>How has your Islamic learning journey been with {activeOrg?.name || 'the Madrasa'}?</Text>

              {/* Interactive Star Rating Selector */}
              <Text style={styles.inputLabel}>Your Overall Rating:</Text>
              <View style={styles.interactiveStarBar}>
                {[1, 2, 3, 4, 5].map((starNum) => {
                  const isSelected = Number(fbRating) >= starNum;
                  return (
                    <TouchableOpacity
                      key={starNum}
                      style={styles.interactiveStarBtn}
                      onPress={() => setFbRating(String(starNum))}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`${starNum} Stars`}
                    >
                      <Ionicons
                        name={isSelected ? 'star' : 'star-outline'}
                        size={28}
                        color={isSelected ? '#F59E0B' : '#CBD5E1'}
                      />
                    </TouchableOpacity>
                  );
                })}
                <Text style={styles.starLabelText}>
                  {fbRating === '5' && '⭐⭐⭐⭐⭐ Outstanding'}
                  {fbRating === '4' && '⭐⭐⭐⭐ Very Good'}
                  {fbRating === '3' && '⭐⭐⭐ Good'}
                  {fbRating === '2' && '⭐⭐ Fair'}
                  {fbRating === '1' && '⭐ Needs Improvement'}
                </Text>
              </View>

              {/* Aspect Highlights Pill Selection */}
              <Text style={[styles.inputLabel, { marginTop: 10 }]}>What do you appreciate the most?</Text>
              <View style={styles.aspectPillsRow}>
                {[
                  'Live Audio Classes',
                  'Tajweed & Makharij',
                  'Ustaadha Guidance',
                  'Daily Masail & Fatawa',
                  'Quiz & Sanad',
                  'Library & PDF Notes',
                ].map((aspect) => {
                  const isSel = selectedAspect === aspect;
                  return (
                    <TouchableOpacity
                      key={aspect}
                      style={[styles.aspectPill, isSel && styles.aspectPillActive]}
                      onPress={() => setSelectedAspect(aspect)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.aspectPillText, isSel && styles.aspectPillTextActive]}>{aspect}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Message Input */}
              <Text style={[styles.inputLabel, { marginTop: 10 }]}>Your Comments / Review Message:</Text>
              <TextInput
                style={[styles.input, styles.textArea, focusedInput === 'feedback_message' && styles.inputFocused]}
                placeholder="Write your experience, teacher appreciation or suggestions..."
                placeholderTextColor={THEME.textMuted}
                value={fbMessage}
                onChangeText={setFbMessage}
                multiline
                onFocus={() => setFocusedInput('feedback_message')}
                onBlur={() => setFocusedInput(null)}
              />

              {feedbackError ? <Text style={styles.inputError}>{feedbackError}</Text> : null}

              <TouchableOpacity
                style={[styles.primaryBtn, submittingFeedback && { opacity: 0.7 }]}
                onPress={submitFeedback}
                testID="submit-feedback-btn"
                disabled={submittingFeedback}
                accessibilityRole="button"
                accessibilityLabel="Submit Feedback"
              >
                {submittingFeedback ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="paper-plane" size={16} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Submit Student Review</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* Testimonial Filter Tabs */}
          <View style={styles.testimonialHeaderRow}>
            <Text style={styles.subTitle}>Community Testimonials</Text>
            <View style={styles.testimonialFilterChips}>
              <TouchableOpacity
                style={[styles.filterChip, testimonialTab === 'all' && styles.filterChipActive]}
                onPress={() => setTestimonialTab('all')}
              >
                <Text style={[styles.filterChipText, testimonialTab === 'all' && styles.filterChipTextActive]}>
                  All ({testimonials.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterChip, testimonialTab === 'highest' && styles.filterChipActive]}
                onPress={() => setTestimonialTab('highest')}
              >
                <Text style={[styles.filterChipText, testimonialTab === 'highest' && styles.filterChipTextActive]}>
                  ★ 5-Star
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Testimonials Cards List */}
          {testimonials.length === 0 ? (
            <View style={{ paddingVertical: SPACING.lg, alignItems: 'center', backgroundColor: '#F8FAFC', borderRadius: RADIUS.md, marginVertical: SPACING.sm }}>
              <Ionicons name="chatbubbles-outline" size={32} color={THEME.textMuted} style={{ marginBottom: 6 }} />
              <Text style={[styles.bodyText, { textAlign: 'center', color: THEME.textMuted }]}>
                {isAdmin
                  ? `No student testimonials yet for ${activeOrg?.name || 'this madrasa'}. When students submit feedback, it will appear here. You can also write or manage testimonials above.`
                  : `No testimonials yet for ${activeOrg?.name || 'this madrasa'}. Be the first student to share your learning experience above!`}
              </Text>
            </View>
          ) : null}

          {testimonials.map((item) => (
            <View key={item.id} style={styles.luxuryTestimonialCard}>
              <View style={styles.luxuryCardHeader}>
                <View style={styles.avatarCircle}>
                  <Text style={styles.avatarInitial}>
                    {(item.user_name || 'T').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.luxuryName} numberOfLines={1}>{item.user_name}</Text>
                    {item.verified && (
                      <Ionicons name="checkmark-circle" size={14} color="#059669" />
                    )}
                  </View>
                  <View style={styles.starRowCompact}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Ionicons
                        key={s}
                        name={s <= (item.rating || 5) ? 'star' : 'star-outline'}
                        size={12}
                        color="#F59E0B"
                      />
                    ))}
                    <Text style={styles.testimonialDateText}>• {item.timeAgo || 'Recent'}</Text>
                  </View>
                </View>
                {item.tag && (
                  <View style={styles.tagBadge}>
                    <Text style={styles.tagBadgeText}>{item.tag}</Text>
                  </View>
                )}
              </View>

              {editingFeedbackId === item.id ? (
                <View style={{ marginTop: 8 }}>
                  <Text style={[styles.inputLabel, { marginTop: 4 }]}>Edit Rating:</Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <TouchableOpacity
                        key={s}
                        style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
                        onPress={() => setEditingFeedbackRating(s)}
                        accessibilityRole="button"
                        accessibilityLabel={`${s} Stars`}
                      >
                        <Ionicons
                          name={s <= editingFeedbackRating ? 'star' : 'star-outline'}
                          size={22}
                          color="#F59E0B"
                        />
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.inputLabel}>Aspect / Category:</Text>
                  <TextInput
                    style={[styles.input, { marginBottom: 8 }]}
                    value={editingFeedbackTag}
                    onChangeText={setEditingFeedbackTag}
                    placeholder="e.g. Live Classes, Tajweed, Quran"
                    placeholderTextColor={THEME.textMuted}
                  />

                  <Text style={styles.inputLabel}>Feedback Message:</Text>
                  <TextInput
                    style={[styles.input, styles.textArea, focusedInput === 'edit_feedback' && styles.inputFocused]}
                    value={editingFeedbackMsg}
                    onChangeText={setEditingFeedbackMsg}
                    multiline
                    onFocus={() => setFocusedInput('edit_feedback')}
                    onBlur={() => setFocusedInput(null)}
                  />
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { flex: 1 }]}
                      onPress={saveFeedbackEdit}
                      disabled={savingFeedbackEdit}
                      accessibilityRole="button"
                      accessibilityLabel="Save Feedback Edit"
                    >
                      <Text style={styles.secondaryBtnText}>{savingFeedbackEdit ? 'Saving...' : 'Save'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { flex: 1, backgroundColor: '#F1F5F9' }]}
                      onPress={() => setEditingFeedbackId(null)}
                      accessibilityRole="button"
                      accessibilityLabel="Cancel Editing Feedback"
                    >
                      <Text style={[styles.secondaryBtnText, { color: '#64748B' }]}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <Text style={styles.luxuryMessageText}>"{item.message}"</Text>
              )}

              {(isAdmin || (user?.uid && (item as any).user_id === user.uid)) && editingFeedbackId !== item.id && (
                <View style={styles.feedbackActions}>
                  <TouchableOpacity
                    onPress={() => startEditingFeedback(item)}
                    accessibilityRole="button"
                    accessibilityLabel="Edit Feedback"
                  >
                    <Text style={styles.actionLink}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => deleteFeedback(item.id)}
                    accessibilityRole="button"
                    accessibilityLabel="Delete Feedback"
                  >
                    <Text style={[styles.actionLink, { color: THEME.error }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))}
        </SectionCard>

        {/* ─── 8. About Madrasa Section ─── */}
        <AboutMadrasaSection
          aboutMadrasa={activeOrg?.about_madrasa ?? settings.about_madrasa ?? ''}
          madrasaName={getOrgDisplayBranding(activeOrg, activeOrgId).name}
          madrasaWebsite={activeOrg?.website}
          activeOrgId={activeOrgId}
          isAdmin={isAdmin}
          onSaved={handleAboutSaved}
        />

        {/* ─── 9. Account Security & Privacy ─── */}
        <SectionCard title="Account Security & Privacy" icon="shield-checkmark-outline">
          <View style={styles.securityList}>
            <TouchableOpacity
              style={styles.securityRow}
              onPress={() => safePush('/settings')}
              accessibilityRole="button"
              accessibilityLabel="Account Settings and Security"
            >
              <View style={styles.securityIconBox}><Ionicons name="key-outline" size={18} color={THEME.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.securityRowTitle}>Account Settings & Security</Text>
                <Text style={styles.securityRowSub}>Manage PIN, app lock, and cache</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            <TouchableOpacity
              style={styles.securityRow}
              onPress={() => safePush('/privacy')}
              accessibilityRole="button"
              accessibilityLabel="Privacy Policy"
            >
              <View style={styles.securityIconBox}><Ionicons name="document-lock-outline" size={18} color={THEME.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.securityRowTitle}>Privacy Policy</Text>
                <Text style={styles.securityRowSub}>Review data protection policies</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            <TouchableOpacity
              style={styles.securityRow}
              onPress={() => safePush('/data-privacy')}
              accessibilityRole="button"
              accessibilityLabel="Data and Privacy Controls"
            >
              <View style={styles.securityIconBox}><Ionicons name="trash-bin-outline" size={18} color={THEME.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.securityRowTitle}>Data & Privacy Controls</Text>
                <Text style={styles.securityRowSub}>Manage data export or request deletion</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            <TouchableOpacity
              style={[styles.securityRow, { paddingVertical: 12 }]}
              onPress={handleSignOutConfirm}
              accessibilityRole="button"
              accessibilityLabel="Sign Out of Session"
            >
              <View style={[styles.securityIconBox, { backgroundColor: THEME.errorBg }]}>
                <Ionicons name="log-out-outline" size={18} color={THEME.error} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.securityRowTitle, { color: THEME.error }]}>Sign Out of Session</Text>
                <Text style={styles.securityRowSub}>Safely log out of your account on this phone</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={THEME.textMuted} />
            </TouchableOpacity>
          </View>
        </SectionCard>

        {/* ─── 10. Social & Official Channels ─── */}
        <SectionCard title="Official Social & Support" icon="globe-outline">
          {isAdmin ? (
            <>
              <Text style={styles.inputLabel}>WhatsApp Channel Link</Text>
              <TextInput
                style={[styles.input, focusedInput === 'social_channel' && styles.inputFocused]}
                placeholder="WhatsApp Channel Link"
                placeholderTextColor={THEME.textMuted}
                value={settings.whatsapp_channel}
                onChangeText={(v) => setSettings((p) => ({ ...p, whatsapp_channel: v }))}
                keyboardType="url"
                onFocus={() => setFocusedInput('social_channel')}
                onBlur={() => setFocusedInput(null)}
              />
              <Text style={[styles.inputLabel, { marginTop: 8 }]}>WhatsApp Contact</Text>
              <TextInput
                style={[styles.input, focusedInput === 'social_contact' && styles.inputFocused]}
                placeholder="WhatsApp Contact URL or Phone"
                placeholderTextColor={THEME.textMuted}
                value={settings.whatsapp_contact}
                onChangeText={(v) => setSettings((p) => ({ ...p, whatsapp_contact: v }))}
                keyboardType="url"
                onFocus={() => setFocusedInput('social_contact')}
                onBlur={() => setFocusedInput(null)}
              />
              <Text style={[styles.inputLabel, { marginTop: 8 }]}>Instagram Link</Text>
              <TextInput
                style={[styles.input, focusedInput === 'social_instagram' && styles.inputFocused]}
                placeholder="Instagram Link"
                placeholderTextColor={THEME.textMuted}
                value={settings.instagram}
                onChangeText={(v) => setSettings((p) => ({ ...p, instagram: v }))}
                keyboardType="url"
                onFocus={() => setFocusedInput('social_instagram')}
                onBlur={() => setFocusedInput(null)}
              />
              <Text style={[styles.inputLabel, { marginTop: 8 }]}>YouTube Link</Text>
              <TextInput
                style={[styles.input, focusedInput === 'social_youtube' && styles.inputFocused]}
                placeholder="YouTube Link"
                placeholderTextColor={THEME.textMuted}
                value={settings.youtube_link}
                onChangeText={(v) => setSettings((p) => ({ ...p, youtube_link: v }))}
                keyboardType="url"
                onFocus={() => setFocusedInput('social_youtube')}
                onBlur={() => setFocusedInput(null)}
              />
              <Text style={[styles.inputLabel, { marginTop: 8 }]}>Telegram Link</Text>
              <TextInput
                style={[styles.input, focusedInput === 'social_telegram' && styles.inputFocused]}
                placeholder="Telegram Link"
                placeholderTextColor={THEME.textMuted}
                value={settings.telegram_link}
                onChangeText={(v) => setSettings((p) => ({ ...p, telegram_link: v }))}
                keyboardType="url"
                onFocus={() => setFocusedInput('social_telegram')}
                onBlur={() => setFocusedInput(null)}
              />
              {socialError ? <Text style={styles.inputError}>{socialError}</Text> : null}
              <TouchableOpacity style={styles.secondaryBtn} onPress={saveSocialSettings} accessibilityRole="button" accessibilityLabel="Save Social Links">
                <Text style={styles.secondaryBtnText}>Save Social Links</Text>
              </TouchableOpacity>
            </>
          ) : (
            <View style={{ marginTop: 4, gap: 10 }}>
              {Boolean(settings.whatsapp_channel) && (
                <TouchableOpacity
                  style={styles.premiumSocialBtn}
                  onPress={() => { void openSocialLink(normalizeWhatsAppUrl(settings.whatsapp_channel) || settings.whatsapp_channel, 'WhatsApp Channel'); }}
                  accessibilityRole="button"
                  accessibilityLabel="Open WhatsApp Channel"
                >
                  <View style={[styles.socialIconContainer, { backgroundColor: '#ECFDF5' }]}>
                    <Ionicons name="logo-whatsapp" size={18} color="#10B981" />
                  </View>
                  <Text style={styles.premiumSocialBtnText}>WhatsApp Channel</Text>
                  <Ionicons name="open-outline" size={16} color={THEME.textMuted} style={{ marginLeft: "auto" }} />
                </TouchableOpacity>
              )}

              {Boolean(settings.instagram) && (
                <TouchableOpacity
                  style={styles.premiumSocialBtn}
                  onPress={() => { void openSocialLink(settings.instagram, 'Instagram'); }}
                  accessibilityRole="button"
                  accessibilityLabel="Open Instagram Profile"
                >
                  <View style={[styles.socialIconContainer, { backgroundColor: '#FDF2F8' }]}>
                    <Ionicons name="logo-instagram" size={18} color="#DB2777" />
                  </View>
                  <Text style={styles.premiumSocialBtnText}>Instagram</Text>
                  <Ionicons name="open-outline" size={16} color={THEME.textMuted} style={{ marginLeft: "auto" }} />
                </TouchableOpacity>
              )}

              {Boolean(settings.youtube_link) && (
                <TouchableOpacity
                  style={styles.premiumSocialBtn}
                  onPress={() => { void openSocialLink(settings.youtube_link, 'YouTube'); }}
                  accessibilityRole="button"
                  accessibilityLabel="Open YouTube Channel"
                >
                  <View style={[styles.socialIconContainer, { backgroundColor: '#FEF2F2' }]}>
                    <Ionicons name="logo-youtube" size={18} color="#EF4444" />
                  </View>
                  <Text style={styles.premiumSocialBtnText}>YouTube</Text>
                  <Ionicons name="open-outline" size={16} color={THEME.textMuted} style={{ marginLeft: "auto" }} />
                </TouchableOpacity>
              )}

              {Boolean(settings.telegram_link) && (
                <TouchableOpacity
                  style={styles.premiumSocialBtn}
                  onPress={() => { void openSocialLink(settings.telegram_link, 'Telegram'); }}
                  accessibilityRole="button"
                  accessibilityLabel="Open Telegram Channel"
                >
                  <View style={[styles.socialIconContainer, { backgroundColor: '#EFF6FF' }]}>
                    <Ionicons name="paper-plane" size={18} color="#2563EB" />
                  </View>
                  <Text style={styles.premiumSocialBtnText}>Telegram</Text>
                  <Ionicons name="open-outline" size={16} color={THEME.textMuted} style={{ marginLeft: "auto" }} />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.premiumSocialBtn, { borderColor: THEME.primary, backgroundColor: '#E8F5EE' }]}
                onPress={openHelp}
                accessibilityRole="button"
                accessibilityLabel="Open WhatsApp Support"
              >
                <View style={[styles.socialIconContainer, { backgroundColor: THEME.primary }]}>
                  <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
                </View>
                <Text style={[styles.premiumSocialBtnText, { color: THEME.primary, fontWeight: '800' }]}>Direct WhatsApp Support</Text>
                <Ionicons name="arrow-forward" size={16} color={THEME.primary} style={{ marginLeft: "auto" }} />
              </TouchableOpacity>
            </View>
          )}

          <View style={[styles.row, { marginTop: 14 }]}>
            <TouchableOpacity style={[styles.primaryBtnSmall, { flex: 1 }]} onPress={shareApp} testID="share-app-btn" accessibilityRole="button" accessibilityLabel="Share App with Friends">
              <Ionicons name="share-social-outline" size={16} color={THEME.gold} />
              <Text style={styles.primaryBtnSmallText}>Share App</Text>
            </TouchableOpacity>
          </View>
        </SectionCard>

        {/* ─── 11. Daily Islamic Inspiration ─── */}
        <View style={styles.inspirationCard} testID="bismillah-section">
          <View style={styles.inspirationHeaderRow}>
            <View style={styles.inspirationBadge}>
              <Ionicons name="sparkles" size={14} color={THEME.gold} />
              <Text style={styles.inspirationBadgeText}>{ISLAMIC_INSPIRATIONS[inspirationIdx].type}</Text>
            </View>
            <TouchableOpacity
              onPress={rotateInspiration}
              style={styles.inspirationRotateBtn}
              accessibilityRole="button"
              accessibilityLabel="Next Islamic Inspiration"
            >
              <Ionicons name="refresh" size={15} color={THEME.gold} />
              <Text style={styles.inspirationRotateText}>New Quote</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.bismillah}>بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</Text>
          <Text style={styles.inspirationArabic}>{ISLAMIC_INSPIRATIONS[inspirationIdx].arabic}</Text>
          <Text style={styles.inspirationTranslation}>&quot;{ISLAMIC_INSPIRATIONS[inspirationIdx].translation}&quot;</Text>
          <Text style={styles.inspirationSource}>— {ISLAMIC_INSPIRATIONS[inspirationIdx].source}</Text>
        </View>
      </ScrollView>

      {/* ─── Edit Profile Name Modal ─── */}
      <Modal
        visible={editNameModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditNameModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <View style={styles.modalTitleBox}>
                <View style={styles.modalIconCircle}>
                  <Ionicons name="person-outline" size={20} color={THEME.primary} />
                </View>
                <View>
                  <Text style={styles.modalTitle}>Edit Profile Name</Text>
                  <Text style={styles.modalSubtitle}>{getRenameProfileTitle(profile?.gender, activeOrgId)}</Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setEditNameModalVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Close Edit Profile Name Modal"
              >
                <Ionicons name="close" size={22} color={THEME.textMuted} />
              </TouchableOpacity>
            </View>

            {isCooldownActive ? (
              <View style={styles.cooldownAlertBox}>
                <Ionicons name="time-outline" size={20} color="#D97706" />
                <Text style={styles.cooldownAlertText}>
                  Name change is on a 30-day security lock. You can change your name again on{' '}
                  <Text style={{ fontWeight: '800' }}>{nextAllowedDateStr}</Text> ({daysRemaining} day{daysRemaining > 1 ? 's' : ''} remaining).
                </Text>
              </View>
            ) : (
              <View style={styles.activeNoticeBox}>
                <Ionicons name="shield-checkmark-outline" size={18} color="#16A34A" />
                <Text style={styles.activeNoticeText}>
                  You can change your profile name now. After saving, your name will be locked for 30 days.
                </Text>
              </View>
            )}

            <Text style={styles.modalNameInputLabel}>Full Name / پورا نام</Text>
            <View style={[
              styles.modalNameInputContainer,
              isNameInputFocused && styles.modalNameInputFocused,
              isCooldownActive && styles.modalNameInputDisabled,
            ]}>
              <TextInput
                style={styles.textInputField}
                value={nameDraft}
                onChangeText={(t) => {
                  setNameDraft(t);
                  if (nameError) setNameError('');
                }}
                placeholder="Enter your real full name"
                placeholderTextColor={THEME.textMuted}
                editable={!isCooldownActive && !savingName}
                maxLength={40}
                onFocus={() => setIsNameInputFocused(true)}
                onBlur={() => setIsNameInputFocused(false)}
              />
            </View>

            <View style={styles.modalNameInputFooterRow}>
              <Text style={styles.modalNameInputHelpText}>
                Official titles like &quot;Admin&quot; or &quot;Ustaadha&quot; are prohibited.
              </Text>
              <Text style={styles.charCountText}>{nameDraft.length}/40</Text>
            </View>

            {!!nameError && (
              <Text style={styles.errorText}>{nameError}</Text>
            )}

            <View style={styles.modalButtonRow}>
              <TouchableOpacity
                style={styles.cancelModalBtn}
                onPress={() => setEditNameModalVisible(false)}
                disabled={savingName}
              >
                <Text style={styles.cancelModalBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.saveModalBtn,
                  (isCooldownActive || savingName || !nameDraft.trim() || nameDraft.trim() === profile?.name) && styles.saveModalBtnDisabled,
                ]}
                onPress={handleSaveName}
                disabled={isCooldownActive || savingName || !nameDraft.trim() || nameDraft.trim() === profile?.name}
              >
                {savingName ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.saveModalBtnText}>Save Name</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  // Name Edit & Modal Styles
  nameAndEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editNameIconBtn: {
    minWidth: 48,
    minHeight: 48,
    padding: 8,
    borderRadius: 12,
    backgroundColor: '#E8F5EE',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: THEME.surface,
    borderRadius: 20,
    padding: 22,
    borderWidth: 1.5,
    borderColor: THEME.goldBorder,
    ...SHADOWS.card,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E8F5EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.textMain,
  },
  modalSubtitle: {
    fontSize: 12,
    color: THEME.textMuted,
    marginTop: 1,
  },
  modalCloseBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cooldownAlertBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 14,
  },
  cooldownAlertText: {
    flex: 1,
    fontSize: 12.5,
    color: '#92400E',
    lineHeight: 18,
  },
  activeNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    marginBottom: 14,
  },
  activeNoticeText: {
    flex: 1,
    fontSize: 12.5,
    color: '#166534',
    lineHeight: 18,
  },
  modalNameInputLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textMain,
    marginBottom: 6,
  },
  modalNameInputContainer: {
    borderWidth: 1.5,
    borderColor: THEME.border,
    borderRadius: 12,
    backgroundColor: THEME.surfaceAlt,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalNameInputFocused: {
    borderColor: THEME.primary,
    backgroundColor: THEME.surface,
  },
  modalNameInputDisabled: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
  },
  textInputField: {
    flex: 1,
    fontSize: 15,
    color: THEME.textMain,
    padding: 0,
  },
  modalNameInputFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 10,
  },
  modalNameInputHelpText: {
    fontSize: 12,
    color: THEME.textMuted,
    flex: 1,
  },
  charCountText: {
    fontSize: 12,
    color: THEME.textMuted,
    marginLeft: 8,
  },
  errorText: {
    fontSize: 12,
    color: THEME.error,
    marginBottom: 10,
    fontWeight: '600',
  },
  modalButtonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  cancelModalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelModalBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  saveModalBtn: {
    flex: 1.4,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: THEME.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  saveModalBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  saveModalBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  header: {
    backgroundColor: THEME.surface,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    ...SHADOWS.header,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitleBox: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.textMain,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    color: THEME.textMuted,
    marginTop: 2,
    fontWeight: '500',
  },
  headerSettingBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: THEME.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 48,
    gap: 20,
  },
  sectionCard: {
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    ...SHADOWS.card,
  },
  sectionCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 2,
  },
  sectionCardIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E8F5EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.textMain,
    flex: 1,
  },
  goldAccent: {
    height: 2.5,
    backgroundColor: THEME.gold,
    width: 28,
    borderRadius: 2,
    marginBottom: 16,
    marginTop: 6,
    opacity: 0.8,
  },
  bodyText: {
    fontSize: 14,
    color: THEME.textMuted,
    lineHeight: 22,
  },
  subTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textMain,
    marginBottom: 4,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textMain,
    marginBottom: 4,
  },
  input: {
    backgroundColor: THEME.surfaceAlt,
    borderWidth: 1,
    borderColor: THEME.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: THEME.textMain,
    fontSize: 14,
  },
  inputFocused: {
    borderColor: THEME.primary,
    backgroundColor: THEME.surface,
  },
  inputError: {
    color: THEME.error,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
    marginBottom: 4,
  },
  inputWarning: {
    color: '#D97706',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
    marginBottom: 4,
  },
  textArea: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  aboutTextArea: {
    minHeight: 140,
    textAlignVertical: 'top',
  },
  primaryBtn: {
    backgroundColor: THEME.primary,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    minHeight: 52,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  primaryBtnSmall: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.goldBg,
    borderRadius: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: THEME.goldBorder,
    gap: 6,
    minHeight: 48,
  },
  primaryBtnSmallText: {
    color: '#92400E',
    fontWeight: '700',
    fontSize: 13,
  },
  secondaryBtn: {
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    minHeight: 48,
  },
  secondaryBtnText: {
    color: THEME.primary,
    fontWeight: '700',
    fontSize: 14,
  },
  premiumSocialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.surface,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    minHeight: 52,
  },
  premiumSocialBtnText: {
    color: THEME.textMain,
    fontWeight: '700',
    fontSize: 14,
    marginLeft: 12,
  },
  socialIconContainer: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  statusCard: {
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
    borderRadius: 12,
    padding: 12,
  },
  statusLabel: {
    fontSize: 11,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  statusValue: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  // ── Luxury Testimonial & Scorecard Styles ──
  testimonialScorecard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  scorecardMainCol: {
    alignItems: 'center',
    paddingRight: 14,
  },
  scorecardBigNum: {
    fontSize: 28,
    fontWeight: '900',
    color: '#002E23',
    lineHeight: 32,
  },
  scorecardStarsRow: {
    flexDirection: 'row',
    gap: 2,
    marginVertical: 2,
  },
  scorecardTotalText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  scorecardDivider: {
    width: 1,
    height: 48,
    backgroundColor: '#CBD5E1',
    marginRight: 14,
  },
  scorecardStatsCol: {
    flex: 1,
    gap: 6,
  },
  scoreStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scoreStatText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  feedbackFormCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    ...SHADOWS.card,
  },
  feedbackFormHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  feedbackFormSub: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 10,
    lineHeight: 20,
  },
  interactiveStarBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginVertical: 4,
    flexWrap: 'wrap',
  },
  interactiveStarBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  starLabelText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#005F46',
    marginLeft: 6,
  },
  aspectPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 4,
  },
  aspectPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  aspectPillActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  aspectPillText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
  },
  aspectPillTextActive: {
    color: '#047857',
    fontWeight: '700',
  },
  testimonialHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 8,
  },
  testimonialFilterChips: {
    flexDirection: 'row',
    gap: 6,
  },
  filterChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  filterChipActive: {
    backgroundColor: '#002E23',
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  luxuryTestimonialCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 8,
    gap: 8,
    ...SHADOWS.card,
  },
  luxuryCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  avatarInitial: {
    fontSize: 14,
    fontWeight: '800',
    color: '#005F46',
  },
  luxuryName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    flexShrink: 1,
  },
  starRowCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  testimonialDateText: {
    fontSize: 12,
    color: '#94A3B8',
    marginLeft: 4,
  },
  tagBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  tagBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  luxuryMessageText: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
    fontStyle: 'italic',
  },
  feedbackActions: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 2,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  actionLink: {
    fontSize: 12,
    color: THEME.primary,
    fontWeight: '700',
  },
  ratingNumText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97706',
    marginLeft: 4,
  },
  submittedFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  bismillah: {
    fontSize: 22,
    color: THEME.primary,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
  },
  
  // Premium Profile Card
  premiumProfileCard: {
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  profileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginBottom: 16,
    gap: 16,
  },
  profileMainInfo: {
    flex: 1,
  },
  premiumAvatarContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: THEME.goldBg,
    borderWidth: 2,
    borderColor: THEME.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  premiumAvatarText: {
    fontSize: 24,
    fontWeight: '800',
    color: THEME.primary,
  },
  avatarRing: {
    position: 'absolute',
    top: -4,
    left: -4,
    right: -4,
    bottom: -4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: THEME.goldBorder,
    opacity: 0.6,
  },
  premiumName: {
    fontSize: 18,
    fontWeight: '800',
    color: THEME.textMain,
    letterSpacing: -0.2,
  },
  studentIdText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.gold,
    marginTop: 2,
    letterSpacing: 0.5,
  },
  premiumBadgesContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    width: '100%',
    marginBottom: 16,
  },
  premiumRoleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.goldBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: THEME.goldBorder,
  },
  premiumRoleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
    letterSpacing: 0.5,
  },
  execAdminRoleBadge: {
    backgroundColor: THEME.primary,
    borderColor: THEME.primary,
  },
  execAdminRoleBadgeText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.successBg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 4,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.success,
  },
  premiumStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.successBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  premiumStatusPending: {
    backgroundColor: '#FFFBEB',
  },
  premiumStatusInactive: {
    backgroundColor: THEME.errorBg,
  },
  premiumStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: THEME.success,
  },
  premiumStatusDotPending: {
    backgroundColor: '#F59E0B',
  },
  premiumStatusDotInactive: {
    backgroundColor: THEME.error,
  },
  premiumStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.success,
  },
  premiumStatusTextPending: {
    color: '#D97706',
  },
  premiumStatusTextInactive: {
    color: THEME.error,
  },
  premiumDivider: {
    width: '100%',
    height: 1,
    backgroundColor: THEME.border,
    marginBottom: 16,
  },
  premiumInfoGrid: {
    width: '100%',
    gap: 8,
  },
  premiumInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  premiumInfoIcon: {
    width: 22,
    textAlign: 'center',
  },
  premiumInfoText: {
    fontSize: 13,
    color: THEME.textMuted,
    flex: 1,
    fontWeight: '500',
  },
  execSummaryBox: {
    backgroundColor: '#EEF2FF',
    padding: 12,
    borderRadius: 12,
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    width: '100%',
  },
  execSummaryTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#312E81',
    marginBottom: 2,
  },
  execSummaryText: {
    fontSize: 11,
    color: '#4338CA',
    lineHeight: 16,
  },

  // Stats Grid (2x2 Balanced)
  statsSectionContainer: {
    width: '100%',
  },
  sectionSubtitleText: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.textMain,
    marginBottom: 10,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statCardItem: {
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
    minHeight: 92,
    ...SHADOWS.card,
  },
  statIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  statCardValue: {
    fontSize: 20,
    fontWeight: '800',
    color: THEME.textMain,
  },
  statCardLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textMuted,
    textAlign: 'center',
    marginTop: 2,
  },

  // Achievements Badges
  badgesScroll: {
    paddingVertical: 2,
    gap: 10,
  },
  badgeCard: {
    width: 140,
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
    ...SHADOWS.card,
  },
  badgeIconBox: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  badgeTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textMain,
    textAlign: 'center',
  },
  badgeDesc: {
    fontSize: 12,
    color: THEME.textMuted,
    textAlign: 'center',
    marginTop: 2,
    lineHeight: 16,
  },
  emptyBadgesCard: {
    backgroundColor: THEME.surfaceAlt,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 4,
  },
  emptyBadgesTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textMain,
  },
  emptyBadgesDesc: {
    fontSize: 14,
    color: THEME.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },

  // Quick Actions (2-Column Responsive Layout)
  quickActionsContainer: {
    gap: 4,
  },
  quickActionsTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.textMain,
    marginBottom: 4,
  },
  quickActionCategoryTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 10,
    marginBottom: 6,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quickActionCard: {
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
    ...SHADOWS.card,
    gap: 10,
    minHeight: 64,
  },
  quickActionHighlight: {
    borderColor: THEME.goldBorder,
    backgroundColor: THEME.goldBg,
  },
  quickActionIconWrapper: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: THEME.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionContent: {
    flex: 1,
  },
  quickActionText: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textMain,
  },
  quickActionSubText: {
    fontSize: 12,
    color: THEME.textMuted,
    marginTop: 1,
    fontWeight: '500',
  },
  logoutQuickActionCard: {
    borderColor: '#FECACA',
    backgroundColor: THEME.errorBg,
  },

  // Admin Card
  adminCard: {
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 16,
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 2,
  },
  adminTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    marginBottom: 4,
  },
  adminTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.primary,
  },
  adminItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    minHeight: 48,
  },
  adminItemText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: THEME.textMain,
  },
  exportBlock: {
    marginTop: 12,
    paddingTop: 8,
    gap: 6,
  },
  exportRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  exportBtn: {
    flex: 1,
    minWidth: 120,
    marginTop: 0,
  },

  // Fee Overview
  feeOverviewCard: {
    backgroundColor: THEME.surfaceAlt,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    marginVertical: 10,
    gap: 8,
  },
  feeOverviewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  feeLabelText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: THEME.textMain,
  },
  feeAmountText: {
    fontSize: 18,
    fontWeight: '800',
    color: THEME.primary,
  },

  // Security List
  securityList: {
    gap: 0,
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
    minHeight: 48,
  },
  securityIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: THEME.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityRowTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textMain,
  },
  securityRowSub: {
    fontSize: 11.5,
    color: THEME.textMuted,
    marginTop: 1,
  },
  rowDivider: {
    height: 1,
    backgroundColor: THEME.border,
    marginVertical: 2,
  },

  // Feedback Submitted
  mySubmittedFeedbackCard: {
    backgroundColor: THEME.successBg,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    gap: 6,
  },
  submittedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  submittedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  submittedBadgeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.success,
  },
  submittedDate: {
    fontSize: 11,
    color: '#065F46',
    fontWeight: '500',
  },
  submittedMsgText: {
    fontSize: 13.5,
    color: '#047857',
    lineHeight: 19,
  },
  submittedNote: {
    fontSize: 11.5,
    color: '#065F46',
    fontWeight: '500',
  },

  // Exec Permissions
  execPermissionsCard: {
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    ...SHADOWS.card,
  },
  execPermHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  execPermTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.primary,
  },
  execPermDesc: {
    fontSize: 11.5,
    color: THEME.textMuted,
    lineHeight: 16,
    marginBottom: 8,
  },
  execPermGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  execPermChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  execPermChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: THEME.textMain,
  },

  readMoreBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  readMoreText: {
    color: THEME.primary,
    fontWeight: '700',
    fontSize: 12.5,
  },
  websiteLinkButton: {
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#E8F5EE',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
  },
  websiteLinkButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.primary,
  },

  // Daily Inspiration
  inspirationCard: {
    backgroundColor: THEME.surface,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: THEME.goldBorder,
    ...SHADOWS.card,
  },
  inspirationHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 16,
  },
  inspirationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.goldBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 4,
    borderWidth: 1,
    borderColor: THEME.goldBorder,
  },
  inspirationBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
    textTransform: 'uppercase',
  },
  inspirationRotateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    minHeight: 48,
  },
  inspirationRotateText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  inspirationArabic: {
    fontSize: 20,
    fontWeight: '700',
    color: THEME.primary,
    textAlign: 'center',
    marginVertical: 10,
    lineHeight: 34,
  },
  inspirationTranslation: {
    fontSize: 14,
    color: THEME.textMain,
    textAlign: 'center',
    fontStyle: 'italic',
    lineHeight: 20,
    marginBottom: 4,
  },
  inspirationSource: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
});
