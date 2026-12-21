import type { UserProfile } from '@/context/AuthContext';
import { normalizeRole } from '@/lib/roles';

type AdminLogInput = {
  action: string;
  performed_by: string;
  target_id?: string;
  details?: string;
  organization_id?: string;
};

/**
 * `admin_logs` is server-only create (`allow create: if false;` in firestore.rules)
 * written via Admin SDK in Cloud Functions. Client actions should never issue
 * failing Firestore writes against `admin_logs`; this helper safely validates
 * actor eligibility without triggering client `permission-denied` noise.
 */
export async function createAdminLog(profile: UserProfile | null, input: AdminLogInput): Promise<void> {
  const actorRole = normalizeRole(profile?.role, 'adminLogs.actor');
  const actorStatus = String(profile?.status || '').trim().toLowerCase();
  if (!['admin', 'super_admin'].includes(actorRole) || !['approved', 'active'].includes(actorStatus)) return;
  if (!input.action || !input.performed_by) return;
}
