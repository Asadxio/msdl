import { where } from 'firebase/firestore';
import { buildScopedNotificationQueries } from './notificationQueries';

jest.mock('@/lib/firebase', () => ({
  db: { __mockDb: true },
}));

jest.mock('firebase/firestore', () => ({
  collection: jest.fn((_db: any, col: string) => ({ col })),
  query: jest.fn((...args: any[]) => ({ args })),
  where: jest.fn((field: string, op: string, value: any) => ({ type: 'where', field, op, value })),
  orderBy: jest.fn((field: string, dir: string) => ({ type: 'orderBy', field, dir })),
  limit: jest.fn((n: number) => ({ type: 'limit', n })),
}));

describe('buildScopedNotificationQueries (multi-tenant isolation)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('scopes broadcast and role_targeted queries by organization_id for both MSLB and non-MSLB', () => {
    const entries = buildScopedNotificationQueries({
      uid: 'u1',
      role: 'student',
      organizationId: 'darul-ilm',
      limitCount: 50,
    });

    expect(entries.map((e) => e.key)).toEqual([
      'direct_user',
      'org_broadcast_all',
      'role_targeted_role',
      'role_targeted_user',
    ]);

    for (const entry of entries) {
      expect((entry.ref as any).args).toContainEqual({
        type: 'where',
        field: 'organization_id',
        op: '==',
        value: 'darul-ilm',
      });
    }
    expect(where).toHaveBeenCalledWith('organization_id', '==', 'darul-ilm');
  });

  it('scopes broadcast and role_targeted queries to mslb-main even for default org', () => {
    const entries = buildScopedNotificationQueries({
      uid: 'u2',
      role: 'teacher',
      organizationId: 'mslb-main',
      limitCount: 80,
    });

    const broadcast = entries.find((e) => e.key === 'org_broadcast_all');
    const roleTargeted = entries.find((e) => e.key === 'role_targeted_role');
    expect((broadcast?.ref as any).args).toContainEqual({
      type: 'where',
      field: 'organization_id',
      op: '==',
      value: 'mslb-main',
    });
    expect((roleTargeted?.ref as any).args).toContainEqual({
      type: 'where',
      field: 'organization_id',
      op: '==',
      value: 'mslb-main',
    });
  });
});
