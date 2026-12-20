jest.mock('firebase/firestore', () => ({
  where: jest.fn((field: string, op: string, value: unknown) => ({ type: 'where', field, op, value })),
  orderBy: jest.fn((field: string, dir?: string) => ({ type: 'orderBy', field, dir: dir || 'asc' })),
  limit: jest.fn((value: number) => ({ type: 'limit', value })),
}));

jest.mock('@/lib/tenantContext', () => ({
  DEFAULT_ORGANIZATION_ID: 'mslb-main',
}));

import { buildScopedAttendanceConstraints } from './attendanceQueries';

describe('attendanceQueries — aligned Firestore rules query constraints', () => {
  it('always includes organization_id for admin queries, including default mslb-main org', () => {
    const mslbAdmin = buildScopedAttendanceConstraints({
      role: 'admin',
      organizationId: 'mslb-main',
      date: '2026-12-16',
      orderByMarkedAtDesc: true,
      maxLimit: 600,
    }) as any[];

    expect(mslbAdmin).toEqual([
      { type: 'where', field: 'organization_id', op: '==', value: 'mslb-main' },
      { type: 'where', field: 'date', op: '==', value: '2026-12-16' },
      { type: 'orderBy', field: 'marked_at', dir: 'desc' },
      { type: 'limit', value: 600 },
    ]);

    const analyticsAdmin = buildScopedAttendanceConstraints({
      role: 'admin',
      maxLimit: 2000,
    }) as any[];
    expect(analyticsAdmin).toEqual([
      { type: 'where', field: 'organization_id', op: '==', value: 'mslb-main' },
      { type: 'limit', value: 2000 },
    ]);
  });

  it('scopes teacher queries with organization_id + course_id when selected or assigned', () => {
    const singleCourse = buildScopedAttendanceConstraints({
      role: 'teacher',
      organizationId: 'org_a',
      userUid: 't_1',
      courseId: 'c_fiqh',
      date: '2026-12-16',
      maxLimit: 600,
    }) as any[];

    expect(singleCourse).toEqual([
      { type: 'where', field: 'organization_id', op: '==', value: 'org_a' },
      { type: 'where', field: 'course_id', op: '==', value: 'c_fiqh' },
      { type: 'where', field: 'date', op: '==', value: '2026-12-16' },
      { type: 'limit', value: 600 },
    ]);

    const assignedBatch = buildScopedAttendanceConstraints({
      role: 'teacher',
      organizationId: 'mslb-main',
      userUid: 't_1',
      assignedCourseIds: ['c1', 'c2', 'c1'],
      date: '2026-12-16',
      maxLimit: 100,
    }) as any[];

    expect(assignedBatch).toEqual([
      { type: 'where', field: 'organization_id', op: '==', value: 'mslb-main' },
      { type: 'where', field: 'course_id', op: 'in', value: ['c1', 'c2'] },
      { type: 'where', field: 'date', op: '==', value: '2026-12-16' },
      { type: 'limit', value: 100 },
    ]);
  });

  it('falls back to marked_by_uid + organization_id when teacher has no assigned course filter', () => {
    const fallback = buildScopedAttendanceConstraints({
      role: 'teacher',
      organizationId: 'mslb-main',
      userUid: 't_assistant',
      courseId: 'all',
      date: '2026-12-16',
      maxLimit: 100,
    }) as any[];

    expect(fallback).toEqual([
      { type: 'where', field: 'organization_id', op: '==', value: 'mslb-main' },
      { type: 'where', field: 'marked_by_uid', op: '==', value: 't_assistant' },
      { type: 'where', field: 'date', op: '==', value: '2026-12-16' },
      { type: 'limit', value: 100 },
    ]);
  });

  it('scopes student queries strictly by user_id and rejects missing teacher/student identity', () => {
    const studentQ = buildScopedAttendanceConstraints({
      role: 'student',
      userUid: 'stu_1',
      maxLimit: 250,
    }) as any[];

    expect(studentQ).toEqual([
      { type: 'where', field: 'user_id', op: '==', value: 'stu_1' },
      { type: 'limit', value: 250 },
    ]);

    expect(() =>
      buildScopedAttendanceConstraints({ role: 'teacher', organizationId: 'org_a' })
    ).toThrow(/Teacher attendance query requires/);

    expect(() =>
      buildScopedAttendanceConstraints({ role: 'student' })
    ).toThrow(/Student attendance query requires userUid/);
  });
});
