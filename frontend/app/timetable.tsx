import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { useToast } from '@/components/ui/ToastProvider';
import {
  buildUnifiedAcademicCalendar,
  groupCalendarEventsByDate,
  type AssignmentCalendarInput,
  type LiveClassCalendarInput,
} from '@/lib/academicCalendar';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { DEFAULT_ORGANIZATION_ID, useActiveOrganization, getOrgDisplayBranding } from '@/lib/tenantContext';
import { goBackOrReplace } from '@/lib/navigation';
import { ScreenRefreshControl, SegmentedControl } from '@/components/ui';
import { AcademicMonthCalendar } from '@/components/calendar/AcademicMonthCalendar';
import { useLanguage } from '@/context/LanguageContext';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import {
  TIMETABLE_DAYS,
  type TimetableSlot,
  type MadrasaHoliday,
  getTodayWeekdayName,
  getShortDayLabel,
  filterSlotsForDay,
  splitUpcomingAndPastHolidays,
  getLocalIsoDate,
  isValidIsoDate,
} from '@/lib/timetable';

const TIME_PRESETS = ['06:00 AM', '07:00 AM', '08:00 AM', '10:00 AM', '04:30 PM', '06:00 PM', '07:30 PM', '08:30 PM'];
const MODE_OPTIONS = ['Audio Live', 'In-Person', 'Hybrid'] as const;
const HOLIDAY_TYPES = ['Holiday', 'Timing Change', 'Exam'] as const;
const SPECIFIC_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export default function MadrasaTimetableScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useDesignTokens();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const { profile, user, customClaims } = useAuth();
  const { courses } = useData();
  const { activeOrgId, activeOrg } = useActiveOrganization();
  const orgId = (activeOrgId || DEFAULT_ORGANIZATION_ID).trim();
  const orgBranding = getOrgDisplayBranding(activeOrg);

  const isAdmin = useMemo(() => {
    const role = String(profile?.role || '').toLowerCase();
    return (
      role === 'admin' ||
      role === 'super_admin' ||
      hasSuperAdminAuthority({
        emailVerified: user?.emailVerified,
        customClaims,
        profileRole: profile?.role,
        profileStatus: profile?.status,
      })
    );
  }, [profile?.role, profile?.status, user?.emailVerified, customClaims]);

  const [activeTab, setActiveTab] = useState<'timetable' | 'holidays' | 'calendar'>('timetable');
  const [selectedDay, setSelectedDay] = useState<string>(() => getTodayWeekdayName());
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [holidays, setHolidays] = useState<MadrasaHoliday[]>([]);
  const [liveClasses, setLiveClasses] = useState<LiveClassCalendarInput[]>([]);
  const [assignments, setAssignments] = useState<AssignmentCalendarInput[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Admin Add Slot Modal State
  const [slotModalVisible, setSlotModalVisible] = useState(false);
  const [selectedDaysForSlot, setSelectedDaysForSlot] = useState<string[]>([getTodayWeekdayName()]);
  const [startTime, setStartTime] = useState('07:00 AM');
  const [endTime, setEndTime] = useState('08:00 AM');
  const [subjectName, setSubjectName] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [slotMode, setSlotMode] = useState<string>('Audio Live');
  const [slotNotes, setSlotNotes] = useState('');

  // Admin Add Holiday Modal State
  const [holidayModalVisible, setHolidayModalVisible] = useState(false);
  const [holidayTitle, setHolidayTitle] = useState('');
  const [holidayStartDate, setHolidayStartDate] = useState(() => getLocalIsoDate());
  const [holidayEndDate, setHolidayEndDate] = useState('');
  const [holidayType, setHolidayType] = useState<string>('Holiday');
  const [holidayNotes, setHolidayNotes] = useState('');

  const fetchData = useCallback(async () => {
    try {
      const [slotsSnap, holidaysSnap, liveSnap, assignSnap] = await Promise.all([
        getDocs(query(collection(db, 'madrasa_timetables'), where('organization_id', '==', orgId), limit(200))),
        getDocs(query(collection(db, 'madrasa_holidays'), where('organization_id', '==', orgId), limit(100))),
        getDocs(query(collection(db, 'live_classes'), where('organization_id', '==', orgId), limit(30))).catch(() => null),
        getDocs(query(collection(db, 'assignments'), where('organization_id', '==', orgId), limit(40))).catch(() => null),
      ]);

      const nextSlots: TimetableSlot[] = slotsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TimetableSlot, 'id'>),
      }));
      const nextHolidays: MadrasaHoliday[] = holidaysSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MadrasaHoliday, 'id'>),
      }));

      setSlots(nextSlots);
      setHolidays(nextHolidays);
      setLiveClasses(
        liveSnap
          ? liveSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }))
          : [],
      );
      setAssignments(
        assignSnap
          ? assignSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }))
          : [],
      );
    } catch (err) {
      console.warn('[Timetable] Fetch failed:', err);
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    setLoading(true);
    void fetchData();
  }, [fetchData]);

  const { refreshing, onRefresh } = usePullToRefresh(fetchData);

  const visibleSlots = useMemo(() => filterSlotsForDay(slots, selectedDay), [slots, selectedDay]);
  const { upcoming: upcomingHolidays, past: pastHolidays } = useMemo(
    () => splitUpcomingAndPastHolidays(holidays),
    [holidays]
  );

  const calendarGroups = useMemo(() => {
    const monthStart = new Date(calendarMonth.year, calendarMonth.month, 1);
    const daysInMonth = new Date(calendarMonth.year, calendarMonth.month + 1, 0).getDate();
    const merged = buildUnifiedAcademicCalendar({
      slots,
      holidays,
      liveClasses,
      assignments,
      referenceDate: monthStart,
      horizonDays: daysInMonth,
    });
    return groupCalendarEventsByDate(merged);
  }, [slots, holidays, liveClasses, assignments, calendarMonth]);

  const eventsByDateMap = useMemo(() => {
    const map: Record<string, typeof calendarGroups[number]['events']> = {};
    for (const group of calendarGroups) {
      map[group.date] = group.events;
    }
    return map;
  }, [calendarGroups]);

  const visibleCalendarGroups = useMemo(() => {
    if (!selectedCalendarDate) return calendarGroups;
    return calendarGroups.filter((g) => g.date === selectedCalendarDate);
  }, [calendarGroups, selectedCalendarDate]);

  const handleChangeCalendarMonth = useCallback((delta: -1 | 1) => {
    setSelectedCalendarDate(null);
    setCalendarMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }, []);

  const handleJumpCalendarToday = useCallback(() => {
    const now = new Date();
    setCalendarMonth({ year: now.getFullYear(), month: now.getMonth() });
    setSelectedCalendarDate(getLocalIsoDate(now));
  }, []);

  const scopedCourses = useMemo(
    () =>
      (courses || []).filter((c: any) => {
        const cOrg = String(c.organization_id || DEFAULT_ORGANIZATION_ID).trim();
        return cOrg === orgId;
      }),
    [courses, orgId]
  );

  const toggleDayInSlotModal = (day: string) => {
    if (day === 'Daily') {
      setSelectedDaysForSlot(['Daily']);
      return;
    }
    setSelectedDaysForSlot((prev) => {
      const cleaned = prev.filter((d) => d !== 'Daily');
      if (cleaned.includes(day)) {
        const next = cleaned.filter((d) => d !== day);
        return next.length > 0 ? next : [day];
      }
      return [...cleaned, day];
    });
  };

  const applyWeekdaysPreset = (preset: 'daily' | 'mon_fri' | 'mon_sat' | 'weekend') => {
    if (preset === 'daily') setSelectedDaysForSlot(['Daily']);
    else if (preset === 'mon_fri') setSelectedDaysForSlot(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    else if (preset === 'mon_sat') setSelectedDaysForSlot(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
    else setSelectedDaysForSlot(['Saturday', 'Sunday']);
  };

  const handleSaveSlot = async () => {
    const cleanSubject = subjectName.trim();
    const cleanStart = startTime.trim();
    if (!cleanSubject) {
      Alert.alert('Subject Required', 'Please enter the class or subject name.');
      return;
    }
    if (!cleanStart) {
      Alert.alert('Time Required', 'Please enter the class start time (e.g. 07:00 AM).');
      return;
    }

    const daysToSave = selectedDaysForSlot.length > 0 ? selectedDaysForSlot : ['Daily'];
    setSaving(true);
    try {
      const batch = writeBatch(db);
      for (const day of daysToSave) {
        const docRef = doc(collection(db, 'madrasa_timetables'));
        batch.set(docRef, {
          organization_id: orgId,
          day_of_week: day,
          start_time: cleanStart,
          end_time: endTime.trim(),
          subject_name: cleanSubject,
          teacher_name: teacherName.trim(),
          course_id: selectedCourseId || null,
          mode: slotMode,
          notes: slotNotes.trim() || null,
          created_by: user?.uid || null,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      }
      await batch.commit();
      setSlotModalVisible(false);
      setSubjectName('');
      setTeacherName('');
      setSlotNotes('');
      setSelectedCourseId(null);
      await fetchData();
      showToast({ type: 'success', message: `Added ${daysToSave.length} timetable ${daysToSave.length === 1 ? 'entry' : 'entries'}.` });
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save timetable slot.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlot = (slot: TimetableSlot) => {
    Alert.alert(
      'Delete Class Slot',
      `Remove "${slot.subject_name}" (${slot.day_of_week} • ${slot.start_time})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteDoc(doc(db, 'madrasa_timetables', slot.id));
              setSlots((prev) => prev.filter((s) => s.id !== slot.id));
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Could not delete timetable slot.');
            }
          },
        },
      ]
    );
  };

  const handleSaveHoliday = async () => {
    const cleanTitle = holidayTitle.trim();
    const cleanStart = holidayStartDate.trim();
    const cleanEnd = holidayEndDate.trim();
    if (!cleanTitle) {
      Alert.alert('Title Required', 'Please enter the holiday or schedule notice title.');
      return;
    }
    if (!isValidIsoDate(cleanStart)) {
      Alert.alert('Invalid Date', 'Please enter Start Date in YYYY-MM-DD format (e.g. 2026-03-31).');
      return;
    }
    if (cleanEnd && !isValidIsoDate(cleanEnd)) {
      Alert.alert('Invalid End Date', 'Please enter End Date in YYYY-MM-DD format or leave blank.');
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, 'madrasa_holidays'), {
        organization_id: orgId,
        title: cleanTitle,
        start_date: cleanStart,
        end_date: cleanEnd || null,
        type: holidayType,
        notes: holidayNotes.trim() || null,
        created_by: user?.uid || null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      setHolidayModalVisible(false);
      setHolidayTitle('');
      setHolidayEndDate('');
      setHolidayNotes('');
      await fetchData();
      showToast({ type: 'success', message: 'Holiday / schedule notice published.' });
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save holiday notice.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHoliday = (item: MadrasaHoliday) => {
    Alert.alert('Remove Notice', `Delete "${item.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDoc(doc(db, 'madrasa_holidays', item.id));
            setHolidays((prev) => prev.filter((h) => h.id !== item.id));
          } catch (err: any) {
            Alert.alert('Error', err?.message || 'Could not delete notice.');
          }
        },
      },
    ]);
  };

  const dayTabs = useMemo(() => ['All', ...TIMETABLE_DAYS], []);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => goBackOrReplace(router, '/(tabs)')}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Timetable &amp; Holidays</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {orgBranding.name} • نِظامُ الاوقات و تعطیلات
          </Text>
        </View>
        {isAdmin ? (
          <TouchableOpacity
            style={styles.addHeaderBtn}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={activeTab === 'timetable' ? 'Add timetable slot' : 'Add holiday'}
            onPress={() => (activeTab === 'timetable' ? setSlotModalVisible(true) : setHolidayModalVisible(true))}
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={styles.addHeaderBtnText}>{activeTab === 'timetable' ? 'Slot' : 'Holiday'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Primary Section Tabs */}
      <View style={{ paddingHorizontal: SPACING.md, paddingTop: SPACING.sm }}>
        <SegmentedControl
          testID="timetable-primary-segmented"
          accessibilityLabel="Timetable and academic calendar sections"
          compact
          value={activeTab}
          onChange={(val) => setActiveTab(val)}
          options={[
            {
              value: 'timetable',
              label: `Timetable (${slots.length})`,
              icon: 'time-outline',
              accessibilityLabel: `Weekly timetable tab, ${slots.length} slots`,
            },
            {
              value: 'holidays',
              label: `Holidays (${upcomingHolidays.length})`,
              icon: 'calendar-outline',
              accessibilityLabel: `Holidays tab, ${upcomingHolidays.length} upcoming`,
            },
            {
              value: 'calendar',
              label: 'Calendar',
              icon: 'grid-outline',
              accessibilityLabel: 'Timetable calendar view tab',
            },
          ]}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        {activeTab === 'timetable' ? (
          <>
            {/* Day Filter Bar */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.daysScroll}
            >
              {dayTabs.map((day) => {
                const isSelected = selectedDay === day;
                const isToday = day === getTodayWeekdayName();
                return (
                  <TouchableOpacity
                    key={day}
                    style={[styles.dayChip, isSelected && styles.dayChipActive]}
                    onPress={() => setSelectedDay(day)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${day} schedule`}
                  >
                    <Text style={[styles.dayChipText, isSelected && styles.dayChipTextActive]}>
                      {getShortDayLabel(day)}
                      {isToday && !isSelected ? ' •' : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {loading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color={COLORS.primary} />
                <Text style={styles.centerText}>Loading madrasa timetable...</Text>
              </View>
            ) : visibleSlots.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="calendar-clear-outline" size={36} color={COLORS.primary} />
                <Text style={styles.emptyTitle}>
                  {selectedDay === 'All'
                    ? 'No Weekly Classes Added Yet'
                    : `No Classes Scheduled for ${selectedDay}`}
                </Text>
                <Text style={styles.emptySub}>
                  {isAdmin
                    ? 'Tap "+ Slot" above to add class timings, subjects, and Ustad names so every student sees their daily timetable.'
                    : 'Your madrasa administration has not published timetable slots for this day yet.'}
                </Text>
                {isAdmin ? (
                  <TouchableOpacity
                    style={styles.emptyBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Add class timing slot"
                    onPress={() => setSlotModalVisible(true)}
                  >
                    <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.emptyBtnText}>Add Class Timing</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              visibleSlots.map((slot) => (
                <View key={slot.id} style={styles.slotCard}>
                  <View style={styles.slotTimeCol}>
                    <Text style={styles.slotTimeStart}>{slot.start_time}</Text>
                    {slot.end_time ? <Text style={styles.slotTimeEnd}>to {slot.end_time}</Text> : null}
                    <View style={styles.dayPill}>
                      <Text style={styles.dayPillText}>{getShortDayLabel(slot.day_of_week)}</Text>
                    </View>
                  </View>

                  <View style={styles.slotInfoCol}>
                    <Text style={styles.slotSubject}>{slot.subject_name}</Text>
                    {slot.teacher_name ? (
                      <View style={styles.slotMetaRow}>
                        <Ionicons name="person-outline" size={13} color={COLORS.textMuted} />
                        <Text style={styles.slotMetaText}>{slot.teacher_name}</Text>
                      </View>
                    ) : null}
                    <View style={styles.slotMetaRow}>
                      <Ionicons name="radio-outline" size={13} color={COLORS.primary} />
                      <Text style={[styles.slotMetaText, { color: COLORS.primary, fontWeight: '600' }]}>
                        {slot.mode || 'Audio Live'}
                      </Text>
                    </View>
                    {slot.notes ? <Text style={styles.slotNotes}>{slot.notes}</Text> : null}
                  </View>

                  {isAdmin ? (
                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={() => handleDeleteSlot(slot)}
                      accessibilityLabel="Delete class slot"
                    >
                      <Ionicons name="trash-outline" size={18} color="#DC2626" />
                    </TouchableOpacity>
                  ) : null}
                </View>
              ))
            )}
          </>
        ) : activeTab === 'calendar' ? (
          <>
            <AcademicMonthCalendar
              testID="academic-month-calendar"
              year={calendarMonth.year}
              monthIndex={calendarMonth.month}
              selectedDate={selectedCalendarDate}
              eventsByDate={eventsByDateMap}
              onSelectDate={(iso) =>
                setSelectedCalendarDate((prev) => (prev === iso ? null : iso))
              }
              onChangeMonth={handleChangeCalendarMonth}
              onJumpToday={handleJumpCalendarToday}
              onClearSelection={() => setSelectedCalendarDate(null)}
            />
            {visibleCalendarGroups.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="calendar-outline" size={36} color={colors.primary} />
                <Text style={styles.emptyTitle}>
                  {selectedCalendarDate
                    ? t('calendar.noEventsForDate', 'No events scheduled for this date.')
                    : 'No Upcoming Academic Events'}
                </Text>
                <Text style={styles.emptySub}>
                  Timetable classes, holidays, exams, live Dars sessions, and due assignments appear here automatically.
                </Text>
              </View>
            ) : (
              visibleCalendarGroups.map((group) => (
                <View key={group.date} style={{ marginBottom: 14, gap: 8 }}>
                  <Text style={[styles.sectionHeading, { color: colors.primary }]}>
                    {group.date} • {group.events.length} {group.events.length === 1 ? 'Event' : 'Events'}
                  </Text>
                  {group.events.map((ev) => {
                    const iconName =
                      ev.type === 'live_class'
                        ? 'radio-outline'
                        : ev.type === 'assignment'
                          ? 'document-text-outline'
                          : ev.type === 'exam'
                            ? 'school-outline'
                            : ev.type === 'holiday'
                              ? 'sunny-outline'
                              : 'time-outline';
                    const accent =
                      ev.type === 'live_class'
                        ? colors.error
                        : ev.type === 'assignment'
                          ? colors.info
                          : ev.type === 'exam'
                            ? colors.warning
                            : ev.type === 'holiday'
                              ? colors.goldText
                              : colors.primary;
                    return (
                      <TouchableOpacity
                        key={ev.id}
                        disabled={!ev.route}
                        onPress={() => ev.route && router.push(ev.route as any)}
                        style={[
                          styles.holidayCard,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                        ]}
                        accessibilityRole={ev.route ? 'button' : 'text'}
                        accessibilityLabel={`${ev.title}, ${ev.timeLabel || ev.type}`}
                      >
                        <View style={[styles.holidayDateBadge, { backgroundColor: accent + '1A' }]}>
                          <Ionicons name={iconName} size={18} color={accent} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={styles.holidayBadgeRow}>
                            <Text style={[styles.holidayTypeChip, { color: accent }]}>
                              {ev.type.replace('_', ' ').toUpperCase()}
                            </Text>
                            {ev.timeLabel ? (
                              <Text style={styles.holidayDateText}>{ev.timeLabel}</Text>
                            ) : null}
                          </View>
                          <Text style={[styles.holidayTitle, { color: colors.textMain }]}>{ev.title}</Text>
                          <Text style={styles.holidayNotes}>{ev.subtitle}</Text>
                        </View>
                        {ev.route ? (
                          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))
            )}
          </>
        ) : (
          <>
            {loading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color={COLORS.primary} />
                <Text style={styles.centerText}>Loading holidays &amp; notices...</Text>
              </View>
            ) : upcomingHolidays.length === 0 && pastHolidays.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="sunny-outline" size={36} color="#D97706" />
                <Text style={styles.emptyTitle}>No Holidays or Schedule Notices Yet</Text>
                <Text style={styles.emptySub}>
                  {isAdmin
                    ? 'Add Eid holidays, Ramazan timings, or Exam break dates so parents and students stay informed.'
                    : 'No upcoming holidays or special schedule changes are listed right now.'}
                </Text>
                {isAdmin ? (
                  <TouchableOpacity
                    style={styles.emptyBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Add holiday or notice"
                    onPress={() => setHolidayModalVisible(true)}
                  >
                    <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.emptyBtnText}>Add Holiday / Notice</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              <>
                {upcomingHolidays.length > 0 ? (
                  <>
                    <Text style={styles.sectionHeading}>Upcoming Holidays &amp; Notices</Text>
                    {upcomingHolidays.map((item) => (
                      <View key={item.id} style={styles.holidayCard}>
                        <View style={styles.holidayDateBadge}>
                          <Ionicons
                            name={item.type === 'Exam' ? 'document-text-outline' : 'calendar'}
                            size={18}
                            color={item.type === 'Exam' ? '#2563EB' : '#B45309'}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={styles.holidayBadgeRow}>
                            <Text style={styles.holidayTypeChip}>{item.type || 'Holiday'}</Text>
                            <Text style={styles.holidayDateText}>
                              {item.start_date}
                              {item.end_date ? ` → ${item.end_date}` : ''}
                            </Text>
                          </View>
                          <Text style={styles.holidayTitle}>{item.title}</Text>
                          {item.notes ? <Text style={styles.holidayNotes}>{item.notes}</Text> : null}
                        </View>
                        {isAdmin ? (
                          <TouchableOpacity
                            style={styles.deleteBtn}
                            accessibilityRole="button"
                            accessibilityLabel={`Delete holiday notice ${item.title}`}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            onPress={() => handleDeleteHoliday(item)}
                          >
                            <Ionicons name="trash-outline" size={18} color="#DC2626" />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ))}
                  </>
                ) : null}

                {pastHolidays.length > 0 ? (
                  <>
                    <Text style={[styles.sectionHeading, { marginTop: SPACING.md, color: COLORS.textMuted }]}>
                      Past Notices
                    </Text>
                    {pastHolidays.map((item) => (
                      <View key={item.id} style={[styles.holidayCard, { opacity: 0.7 }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.holidayDateText}>
                            {item.start_date}
                            {item.end_date ? ` → ${item.end_date}` : ''} • {item.type || 'Holiday'}
                          </Text>
                          <Text style={styles.holidayTitle}>{item.title}</Text>
                        </View>
                        {isAdmin ? (
                          <TouchableOpacity
                            style={styles.deleteBtn}
                            accessibilityRole="button"
                            accessibilityLabel={`Delete past notice ${item.title}`}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            onPress={() => handleDeleteHoliday(item)}
                          >
                            <Ionicons name="trash-outline" size={18} color="#DC2626" />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ))}
                  </>
                ) : null}
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* Admin Add Timetable Slot Modal */}
      <Modal visible={slotModalVisible} animationType="slide" transparent onRequestClose={() => setSlotModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Class Timetable Slot</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close add class timetable modal"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={() => setSlotModalVisible(false)}
              >
                <Ionicons name="close" size={24} color={COLORS.textMain} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Quick Day Presets</Text>
              <View style={styles.presetRow}>
                <TouchableOpacity
                  style={styles.miniPresetBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Select daily preset"
                  onPress={() => applyWeekdaysPreset('daily')}
                >
                  <Text style={styles.miniPresetText}>Daily</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.miniPresetBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Select Monday to Friday preset"
                  onPress={() => applyWeekdaysPreset('mon_fri')}
                >
                  <Text style={styles.miniPresetText}>Mon–Fri</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.miniPresetBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Select Monday to Saturday preset"
                  onPress={() => applyWeekdaysPreset('mon_sat')}
                >
                  <Text style={styles.miniPresetText}>Mon–Sat</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.miniPresetBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Select weekend preset"
                  onPress={() => applyWeekdaysPreset('weekend')}
                >
                  <Text style={styles.miniPresetText}>Sat–Sun</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>Or Select Day(s)</Text>
              <View style={styles.chipsWrap}>
                {['Daily', ...SPECIFIC_WEEKDAYS].map((d) => {
                  const active = selectedDaysForSlot.includes(d);
                  return (
                    <TouchableOpacity
                      key={d}
                      style={[styles.selectChip, active && styles.selectChipActive]}
                      accessibilityRole="checkbox"
                      accessibilityLabel={`Include ${d}`}
                      accessibilityState={{ checked: active }}
                      onPress={() => toggleDayInSlotModal(d)}
                    >
                      <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                        {getShortDayLabel(d)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.inputLabel}>Subject / Class Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Tajweed & Nazira Batch A"
                placeholderTextColor="#9CA3AF"
                value={subjectName}
                onChangeText={setSubjectName}
              />
              {scopedCourses.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                  {scopedCourses.slice(0, 8).map((c: any) => (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.miniPresetBtn, { marginRight: 6 }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Fill from course ${c.name}`}
                      onPress={() => {
                        setSubjectName(String(c.name || ''));
                        setSelectedCourseId(c.id);
                        if (c.teacher_name) setTeacherName(String(c.teacher_name));
                      }}
                    >
                      <Text style={styles.miniPresetText}>{c.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : null}

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Start Time *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="07:00 AM"
                    placeholderTextColor="#9CA3AF"
                    value={startTime}
                    onChangeText={setStartTime}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>End Time</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="08:00 AM"
                    placeholderTextColor="#9CA3AF"
                    value={endTime}
                    onChangeText={setEndTime}
                  />
                </View>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {TIME_PRESETS.map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.miniPresetBtn, { marginRight: 6 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Set start time ${t}`}
                    onPress={() => setStartTime(t)}
                  >
                    <Text style={styles.miniPresetText}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.inputLabel}>Ustad / Teacher Name</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Qari Abdullah / Ustaadha Fatima"
                placeholderTextColor="#9CA3AF"
                value={teacherName}
                onChangeText={setTeacherName}
              />

              <Text style={styles.inputLabel}>Class Mode</Text>
              <View style={styles.chipsWrap}>
                {MODE_OPTIONS.map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.selectChip, slotMode === m && styles.selectChipActive]}
                    accessibilityRole="radio"
                    accessibilityLabel={`Class mode ${m}`}
                    accessibilityState={{ selected: slotMode === m }}
                    onPress={() => setSlotMode(m)}
                  >
                    <Text style={[styles.selectChipText, slotMode === m && styles.selectChipTextActive]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Note / Kitab / Hall (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Noorani Qaida + Juz Amma"
                placeholderTextColor="#9CA3AF"
                value={slotNotes}
                onChangeText={setSlotNotes}
              />

              <TouchableOpacity
                style={[styles.saveBtn, saving && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel="Save class timing"
                accessibilityState={{ disabled: saving, busy: saving }}
                onPress={handleSaveSlot}
                disabled={saving}
              >
                {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveBtnText}>Save Class Timing</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Admin Add Holiday / Schedule Notice Modal */}
      <Modal
        visible={holidayModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setHolidayModalVisible(false)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Holiday / Notice</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close add holiday modal"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={() => setHolidayModalVisible(false)}
              >
                <Ionicons name="close" size={24} color={COLORS.textMain} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Notice Type</Text>
              <View style={styles.chipsWrap}>
                {HOLIDAY_TYPES.map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.selectChip, holidayType === t && styles.selectChipActive]}
                    accessibilityRole="radio"
                    accessibilityLabel={`Notice type ${t}`}
                    accessibilityState={{ selected: holidayType === t }}
                    onPress={() => setHolidayType(t)}
                  >
                    <Text style={[styles.selectChipText, holidayType === t && styles.selectChipTextActive]}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Title *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Eid-ul-Fitr Holiday / Ramazan Timing"
                placeholderTextColor="#9CA3AF"
                value={holidayTitle}
                onChangeText={setHolidayTitle}
              />

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Start Date (YYYY-MM-DD) *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="2026-03-31"
                    placeholderTextColor="#9CA3AF"
                    value={holidayStartDate}
                    onChangeText={setHolidayStartDate}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>End Date (Optional)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="2026-04-02"
                    placeholderTextColor="#9CA3AF"
                    value={holidayEndDate}
                    onChangeText={setHolidayEndDate}
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>Details / Instructions (Optional)</Text>
              <TextInput
                style={[styles.input, { height: 74, textAlignVertical: 'top' }]}
                multiline
                placeholder="e.g. Classes will resume cleanly after Maghrib on Sunday."
                placeholderTextColor="#9CA3AF"
                value={holidayNotes}
                onChangeText={setHolidayNotes}
              />

              <TouchableOpacity
                style={[styles.saveBtn, saving && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel="Publish holiday notice"
                accessibilityState={{ disabled: saving, busy: saving }}
                onPress={handleSaveHoliday}
                disabled={saving}
              >
                {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveBtnText}>Publish Holiday Notice</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAF9' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: COLORS.textMain },
  headerSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 1 },
  addHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
  },
  addHeaderBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  topTabsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  topTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    backgroundColor: '#ECFDF5',
  },
  topTabActive: { backgroundColor: COLORS.primary },
  topTabText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  topTabTextActive: { color: '#FFFFFF' },
  scrollContent: { padding: SPACING.md, paddingBottom: 40 },
  daysScroll: { gap: 8, paddingBottom: 12 },
  dayChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dayChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  dayChipText: { fontSize: 12.5, fontWeight: '700', color: '#475569' },
  dayChipTextActive: { color: '#FFFFFF' },
  centerBox: { paddingVertical: 60, alignItems: 'center', gap: 10 },
  centerText: { color: COLORS.textMuted, fontSize: 13.5 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 8,
    ...SHADOWS.card,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: COLORS.textMain, marginTop: 10, textAlign: 'center' },
  emptySub: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    marginTop: 14,
  },
  emptyBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  slotCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    ...SHADOWS.card,
  },
  slotTimeCol: {
    width: 86,
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: RADIUS.md,
  },
  slotTimeStart: { fontSize: 12.5, fontWeight: '800', color: '#065F46' },
  slotTimeEnd: { fontSize: 11, color: '#047857', marginTop: 2 },
  dayPill: {
    marginTop: 6,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  dayPillText: { fontSize: 10.5, fontWeight: '700', color: '#065F46' },
  slotInfoCol: { flex: 1, gap: 3 },
  slotSubject: { fontSize: 15, fontWeight: '800', color: COLORS.textMain },
  slotMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  slotMetaText: { fontSize: 12.5, color: COLORS.textMuted },
  slotNotes: { fontSize: 12, color: '#64748B', marginTop: 2, fontStyle: 'italic' },
  deleteBtn: {
    padding: 8,
    borderRadius: RADIUS.md,
    backgroundColor: '#FEF2F2',
  },
  sectionHeading: { fontSize: 14, fontWeight: '800', color: COLORS.textMain, marginBottom: 10 },
  holidayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    ...SHADOWS.card,
  },
  holidayDateBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  holidayBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  holidayTypeChip: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#92400E',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  holidayDateText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  holidayTitle: { fontSize: 15, fontWeight: '800', color: COLORS.textMain },
  holidayNotes: { fontSize: 12.5, color: COLORS.textMuted, marginTop: 3 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: SPACING.lg,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: COLORS.textMain },
  inputLabel: { fontSize: 12.5, fontWeight: '700', color: '#334155', marginTop: 10, marginBottom: 6 },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textMain,
  },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  miniPresetBtn: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  miniPresetText: { fontSize: 12, fontWeight: '700', color: '#065F46' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  selectChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  selectChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  selectChipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  selectChipTextActive: { color: '#FFFFFF' },
  row2: { flexDirection: 'row', gap: 10 },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
