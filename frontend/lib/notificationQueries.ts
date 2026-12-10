import { collection, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

export interface ScopedNotificationQueryEntry {
  key: string;
  description: string;
  ref: ReturnType<typeof query>;
}

/**
 * Builds organization-scoped Firestore notification listeners so broadcast (`all`)
 * and `role_targeted` docs from other madrasas never trigger cross-tenant
 * `permission-denied` list failures under firestore.rules.
 */
export function buildScopedNotificationQueries(params: {
  uid: string;
  role?: string | null;
  organizationId?: string | null;
  limitCount?: number;
}): ScopedNotificationQueryEntry[] {
  const { uid, role, organizationId, limitCount = 50 } = params;
  const targetOrg = (organizationId || DEFAULT_ORGANIZATION_ID).trim() || DEFAULT_ORGANIZATION_ID;
  const isDefaultOrg = targetOrg === DEFAULT_ORGANIZATION_ID;

  return [
    {
      key: 'direct_user',
      description: `notifications direct user_id == ${uid} org=${targetOrg} orderBy created_at desc limit ${limitCount}`,
      ref: isDefaultOrg
        ? query(
            collection(db, 'notifications'),
            where('user_id', '==', uid),
            orderBy('created_at', 'desc'),
            limit(limitCount)
          )
        : query(
            collection(db, 'notifications'),
            where('user_id', '==', uid),
            where('organization_id', '==', targetOrg),
            orderBy('created_at', 'desc'),
            limit(limitCount)
          ),
    },
    {
      key: 'org_broadcast_all',
      description: `notifications where user_id == all and organization_id == ${targetOrg} orderBy created_at desc limit ${limitCount}`,
      ref: query(
        collection(db, 'notifications'),
        where('user_id', '==', 'all'),
        where('organization_id', '==', targetOrg),
        orderBy('created_at', 'desc'),
        limit(limitCount)
      ),
    },
    ...(role
      ? [
          {
            key: 'role_targeted_role',
            description: `notifications where user_id == role_targeted and organization_id == ${targetOrg} and target_roles array-contains ${role} orderBy created_at desc limit ${limitCount}`,
            ref: query(
              collection(db, 'notifications'),
              where('user_id', '==', 'role_targeted'),
              where('organization_id', '==', targetOrg),
              where('target_roles', 'array-contains', role),
              orderBy('created_at', 'desc'),
              limit(limitCount)
            ),
          },
        ]
      : []),
    {
      key: 'role_targeted_user',
      description: `notifications where user_id == role_targeted and organization_id == ${targetOrg} and target_user_ids array-contains ${uid} orderBy created_at desc limit ${limitCount}`,
      ref: query(
        collection(db, 'notifications'),
        where('user_id', '==', 'role_targeted'),
        where('organization_id', '==', targetOrg),
        where('target_user_ids', 'array-contains', uid),
        orderBy('created_at', 'desc'),
        limit(limitCount)
      ),
    },
  ];
}
