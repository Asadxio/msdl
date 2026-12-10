import type { UserProfile } from '@/context/AuthContext';
import { normalizeRole } from '@/lib/roles';
import { isFounderEmail } from '@/lib/founderPolicy';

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
  const isFounder = isFounderEmail(profile?.email);
  const actorRole = normalizeRole(profile?.role, 'adminLogs.actor');
  if (!isFounder && !['admin', 'super_admin'].includes(actorRole)) return;
  if (!input.action || !input.performed_by) return;
}
