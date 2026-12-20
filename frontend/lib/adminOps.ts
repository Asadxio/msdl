import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';
import type { UserProfile } from '@/context/AuthContext';
import { withTimeout } from '@/lib/errors';
import { canAssignRole, normalizeRole } from '@/lib/roles';
import { getActiveOrganizationIdSync, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

export async function updateUserRoleSecure(input: {
  actorProfile: UserProfile | null;
  actorId: string;
  targetUserId: string;
  previousRole: unknown;
  nextRole: unknown;
  organizationId?: string;
  reason?: string;
  source?: string;
  requestId?: string;
}) {
  const actorRole = normalizeRole(input.actorProfile?.role, 'adminOps.actor');
  const prevRole = normalizeRole(input.previousRole, 'adminOps.prev');
  const newRole = normalizeRole(input.nextRole, 'adminOps.next');
  if (!canAssignRole(actorRole, newRole, input.targetUserId, input.actorId)) {
    throw new Error('Insufficient permissions to assign this role');
  }
  const targetOrgId = input.organizationId || getActiveOrganizationIdSync() || input.actorProfile?.organization_id || DEFAULT_ORGANIZATION_ID;
  const callable = httpsCallable(functions, 'adminManageUser');
  await withTimeout(
    callable({
      targetUid: input.targetUserId,
      role: newRole,
      organizationId: targetOrgId,
      reason: input.reason || '',
      source: input.source || 'admin.users',
    }),
    12000,
    'Updating user role timed out'
  );
  return { previousRole: prevRole, newRole };
}


export async function bulkUpdateUserStatus(input: {
  profile: UserProfile | null;
  performedBy: string;
  userIds: string[];
  status: 'approved' | 'rejected' | 'deactivated' | 'pending';
  organizationId?: string;
}) {
  const ids = Array.from(new Set((input.userIds || []).filter(Boolean))).slice(0, 100);
  if (!ids.length) return { updated: 0 };
  const targetOrgId = input.organizationId || getActiveOrganizationIdSync() || input.profile?.organization_id || DEFAULT_ORGANIZATION_ID;
  const callable = httpsCallable<
    { userIds: string[]; status: string; organizationId: string },
    { success: boolean; updated: number }
  >(functions, 'adminBulkUpdateUsersStatus');
  const result = await withTimeout(
    callable({
      userIds: ids,
      status: input.status,
      organizationId: targetOrgId,
    }),
    15000,
    'Bulk updating user status timed out'
  );
  return { updated: Number(result?.data?.updated ?? 0) };
}
