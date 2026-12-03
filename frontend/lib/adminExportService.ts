/**
 * adminExportService.ts
 *
 * Provides 1-Click Excel / CSV Export for:
 * 1. Student Attendance Register (Full log with Present/Absent counts & %)
 * 2. Student Quiz Marks & Exam Results (Student names, scores, totals, percentages, status, dates)
 *
 * Utilizes Expo FileSystem & Sharing with UTF-8 BOM for flawless opening in Microsoft Excel.
 */

import { collection, getDocs, orderBy, query, limit, where, startAfter, type QueryConstraint, type QueryDocumentSnapshot, type DocumentData } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { withTimeout } from '@/lib/errors';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { deduplicateAttendanceRecords } from '@/lib/attendanceDeduplication';
import { Share, Platform } from 'react-native';
import { getActiveOrganizationIdSync, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

export type ExportType = 'attendance' | 'quiz_marks';

export interface AttendanceExportOptions {
  callerUid?: string;
  callerRole?: string;
  allowedCourseIds?: string[];
}

/**
 * Helper to escape CSV values properly for Microsoft Excel & Google Sheets
 */
function escapeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

async function fetchPaginatedAttendanceDocs(
  baseConstraints: QueryConstraint[],
  withOrderBy: boolean,
  maxRecords = 20000
): Promise<Array<{ id: string } & Record<string, any>>> {
  const PAGE_SIZE = 5000;
  const collected: Array<{ id: string } & Record<string, any>> = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

  while (collected.length < maxRecords) {
    const constraints: QueryConstraint[] = [...baseConstraints];
    if (withOrderBy) {
      constraints.push(orderBy('date', 'desc'));
    }
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(Math.min(PAGE_SIZE, maxRecords - collected.length)));

    const snap = await withTimeout(
      getDocs(query(collection(db, 'attendance'), ...constraints)),
      15000,
      'Fetching attendance records timed out'
    );
    snap.forEach((docSnap) => collected.push({ id: docSnap.id, ...(docSnap.data() as Record<string, any>) }));
    if (snap.docs.length < PAGE_SIZE || !withOrderBy) {
      break;
    }
    cursor = snap.docs[snap.docs.length - 1];
  }
  return collected;
}

/**
 * Fetch and generate 1-Click Attendance CSV Export
 */
export async function generateAttendanceCsv(
  organizationId?: string,
  courseId?: string,
  options?: AttendanceExportOptions
): Promise<string> {
  const targetOrgId = (organizationId || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID).trim();
  const isTeacherCaller =
    options?.callerRole === 'teacher' || options?.callerRole === 'assistant_teacher';

  const runScopedAttendanceFetch = async (extraConstraints: QueryConstraint[]) => {
    const base = [where('organization_id', '==', targetOrgId), ...extraConstraints];
    try {
      return await fetchPaginatedAttendanceDocs(base, true);
    } catch {
      return await fetchPaginatedAttendanceDocs(base, false);
    }
  };

  let rawAtt: Array<{ id: string } & Record<string, any>> = [];

  if (courseId) {
    rawAtt = await runScopedAttendanceFetch([where('course_id', '==', courseId)]);
  } else if (isTeacherCaller && options?.callerUid) {
    const courseIds = Array.from(new Set((options.allowedCourseIds || []).filter(Boolean)));
    const seen = new Map<string, { id: string } & Record<string, any>>();

    // Query courses assigned to the teacher (in chunks of 10 for Firestore `in`) + records marked by them
    for (let i = 0; i < courseIds.length; i += 10) {
      const batchCourses = courseIds.slice(i, i + 10);
      try {
        const docs = await runScopedAttendanceFetch([where('course_id', 'in', batchCourses)]);
        docs.forEach((d) => seen.set(d.id, d));
      } catch {
        // Fallback per-course or marked_by_uid below
      }
    }

    try {
      const ownMarked = await runScopedAttendanceFetch([where('marked_by_uid', '==', options.callerUid)]);
      ownMarked.forEach((d) => seen.set(d.id, d));
    } catch {
      if (seen.size === 0) throw new Error('Permission or index error while fetching teacher attendance records.');
    }

    rawAtt = Array.from(seen.values());
  } else {
    rawAtt = await runScopedAttendanceFetch([]);
  }

  rawAtt.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  // 2. Fetch users map for accurate names & emails (including legacy mslb-main docs without explicit organization_id)
  const userMap = new Map<string, { name: string; email: string }>();
  try {
    const usersQuery =
      targetOrgId === DEFAULT_ORGANIZATION_ID
        ? query(collection(db, 'users'), where('role', '==', 'student'), limit(3000))
        : query(collection(db, 'users'), where('organization_id', '==', targetOrgId), limit(3000));
    const usersSnap = await withTimeout(getDocs(usersQuery), 15000, 'Fetching users timed out');
    usersSnap.forEach((d) => {
      const u = d.data();
      if ((u.organization_id || DEFAULT_ORGANIZATION_ID) !== targetOrgId) return;
      userMap.set(d.id, {
        name: u.name || u.displayName || 'طالبہ (Student)',
        email: u.email || '',
      });
    });
  } catch {
    // Non-fatal: individual attendance docs carry user_name & user_email
  }

  // 3. Fetch courses map for friendly names
  const courseMap = new Map<string, string>();
  try {
    const coursesSnap = await withTimeout(
      getDocs(query(collection(db, 'courses'), where('organization_id', '==', targetOrgId), limit(1000))),
      10000,
      'Fetching courses timed out'
    );
    coursesSnap.forEach((d) => {
      courseMap.set(d.id, d.data().name || d.id);
    });
  } catch {
    // Non-fatal fallback to course_id
  }

  const headers = [
    'Date (تاریخ)',
    'Student Name (طالبہ کا نام)',
    'Student Email',
    'Student UID',
    'Course / Class (کلاس)',
    'Attendance Status (حاضری)',
    'Marked By (اندراج کنندہ)',
    'Time Recorded (وقت)',
  ];

  const rows: string[] = [];
  const dedupedAtt = deduplicateAttendanceRecords(rawAtt as any[]);

  dedupedAtt.forEach((d: any) => {
    const uInfo = userMap.get(d.user_id) || {
      name: d.user_name || 'Student',
      email: d.user_email || '',
    };
    const courseTitle = courseMap.get(d.course_id || '') || d.course_id || 'عام حاضری (General)';
    const statusStr = d.status === 'present' ? 'حاضر (Present)' : 'غیر حاضر (Absent)';
    const markedByStr = d.marked_by_name || d.marked_by || 'معلمہ / ایڈمن';
    let timeStr = '';
    try {
      const dt = d.marked_at?.toDate ? d.marked_at.toDate() : d.created_at?.toDate ? d.created_at.toDate() : null;
      timeStr = dt ? dt.toLocaleString() : '';
    } catch {
      timeStr = '';
    }

    rows.push(
      [
        escapeCsvCell(d.date || ''),
        escapeCsvCell(uInfo.name),
        escapeCsvCell(uInfo.email),
        escapeCsvCell(d.user_id || ''),
        escapeCsvCell(courseTitle),
        escapeCsvCell(statusStr),
        escapeCsvCell(markedByStr),
        escapeCsvCell(timeStr),
      ].join(',')
    );
  });

  // UTF-8 Byte Order Mark (\uFEFF) ensures Urdu & Arabic render perfectly in Microsoft Excel
  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

/**
 * Fetch and generate 1-Click Quiz Marks & Examination Results CSV
 * 12.5: Supports optional courseId filter
 */
export async function generateQuizMarksCsv(courseId?: string, organizationId?: string): Promise<string> {
  const targetOrgId = (organizationId || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID).trim();
  // 1. Fetch quiz_results (optionally filtered by course_id)
  const baseQuery = courseId
    ? query(collection(db, 'quiz_results'), where('course_id', '==', courseId), orderBy('created_at', 'desc'), limit(5000))
    : query(collection(db, 'quiz_results'), where('organization_id', '==', targetOrgId), orderBy('created_at', 'desc'), limit(5000));

  let quizSnap;
  try {
    quizSnap = await withTimeout(
      getDocs(baseQuery),
      15000,
      'Fetching quiz results timed out'
    );
  } catch {
    // Fallback without orderBy in case of compound index requirement
    const fallbackQuery = courseId
      ? query(collection(db, 'quiz_results'), where('course_id', '==', courseId), limit(5000))
      : query(collection(db, 'quiz_results'), where('organization_id', '==', targetOrgId), limit(5000));
    quizSnap = await withTimeout(
      getDocs(fallbackQuery),
      15000,
      'Fetching fallback quiz results timed out'
    );
  }

  // 2. Fetch users map
  const usersSnap = await withTimeout(
    getDocs(query(collection(db, 'users'), where('organization_id', '==', targetOrgId), limit(3000))),
    15000,
    'Fetching users timed out'
  );
  const userMap = new Map<string, { name: string; email: string }>();
  usersSnap.forEach((d) => {
    const u = d.data();
    userMap.set(d.id, {
      name: u.name || u.displayName || 'طالبہ (Student)',
      email: u.email || '',
    });
  });

  const headers = [
    'Student Name (طالبہ کا نام)',
    'Student Email',
    'Student UID',
    'Course ID (کورس آئی ڈی)',
    'Quiz Category / Subject (مضمون)',
    'Obtained Marks (حاصل کردہ نمبر)',
    'Total Marks (کل نمبر)',
    'Percentage % (فیصد)',
    'Grade / Sanad Status (درجہ / سند کی حیثیت)',
    'Submission Date (تاریخ)',
  ];

  const rows: string[] = [];

  quizSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const uInfo = userMap.get(d.user_id) || {
      name: d.user_name || 'Student',
      email: d.user_email || '',
    };
    const score = Number(d.score || 0);
    const total = Number(d.total_questions || 0);
    const pct = total > 0 ? Math.round((score / total) * 100) : 0;

    let gradeStr = 'Needs Revision (اعادہ درکار)';
    if (pct >= 90) gradeStr = 'Mumtaz (ممتاز - Distinction)';
    else if (pct >= 80) gradeStr = 'Jayyid Jiddan (جید جداً - Very Good)';
    else if (pct >= 65) gradeStr = 'Jayyid (جید - Good)';
    else if (pct >= 50) gradeStr = 'Maqbool (مقبول - Pass)';

    let dateStr = '';
    try {
      const dt = d.created_at?.toDate ? d.created_at.toDate() : null;
      dateStr = dt ? dt.toLocaleString() : '';
    } catch {
      dateStr = '';
    }

    rows.push(
      [
        escapeCsvCell(uInfo.name),
        escapeCsvCell(uInfo.email),
        escapeCsvCell(d.user_id || ''),
        escapeCsvCell(d.course_id || 'عام / جنرل'),
        escapeCsvCell(d.category || 'عام دینی سوالات'),
        escapeCsvCell(score),
        escapeCsvCell(total),
        escapeCsvCell(`${pct}%`),
        escapeCsvCell(gradeStr),
        escapeCsvCell(dateStr),
      ].join(',')
    );
  });

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

/**
 * 1-Click Export & Share Handler
 * Saves CSV to device file system and opens native share dialog (WhatsApp, Drive, Email, Excel).
 * 12.5: Accepts optional courseId and courseName for course-specific exports
 */
export async function exportAdminCsvAndShare(
  type: 'attendance' | 'quiz_marks',
  courseId?: string,
  courseName?: string,
  organizationId?: string,
  attendanceOptions?: AttendanceExportOptions,
): Promise<void> {
  const isAttendance = type === 'attendance';
  const csvData = isAttendance
    ? await generateAttendanceCsv(organizationId, courseId, attendanceOptions)
    : await generateQuizMarksCsv(courseId, organizationId);

  const lineCount = csvData.split('\n').length;
  if (lineCount <= 1) {
    throw new Error('کوئی ریکارڈ دستیاب نہیں ہے (No records found to export for the selected filter).');
  }

  const timestamp = new Date().toISOString().slice(0, 10);
  const cleanCourse = courseName ? courseName.replace(/[^a-zA-Z0-9_-]/g, '_') : '';
  const fileName = isAttendance
    ? courseId
      ? `MSLB_Attendance_${cleanCourse || courseId}_${timestamp}.csv`
      : `MSLB_Students_Attendance_${timestamp}.csv`
    : courseId
    ? `MSLB_Quiz_${cleanCourse || courseId}_${timestamp}.csv`
    : `MSLB_Quiz_Marks_Results_${timestamp}.csv`;

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return;
  }

  const targetDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!targetDir) {
    throw new Error('Device storage directory unavailable for export.');
  }
  const filePath = `${targetDir}${fileName}`;
  await FileSystem.writeAsStringAsync(filePath, csvData, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const dialogTitle = isAttendance
    ? 'Download / Share Student Attendance Sheet'
    : courseName
    ? `Download / Share Quiz Marks for "${courseName}"`
    : 'Download / Share Quiz Marks & Examination Sheet';

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(filePath, {
      mimeType: 'text/csv',
      dialogTitle,
      UTI: 'public.comma-separated-values-text',
    });
  } else {
    const previewLines = csvData.replace(/^\uFEFF/, '').split('\n').slice(0, 30).join('\n');
    await Share.share({
      title: dialogTitle,
      message: `${dialogTitle}\nFile: ${fileName}\n\n${previewLines}`,
    });
  }
}
