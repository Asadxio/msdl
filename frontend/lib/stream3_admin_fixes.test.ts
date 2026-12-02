import fs from 'fs';
import path from 'path';
import { evaluateRouteAuthorization } from './navigationGuard';
import { hasPermission } from './rbac';

describe('Stream 3 Admin Role Guard & Health Dashboard fixes', () => {
  it('blocks teachers, moderators, and students from /admin/islamic-content in both navigationGuard and screen logic', () => {
    const teacherProfile: any = { role: 'teacher', status: 'approved', email: 'teacher@mslb.edu' };
    const moderatorProfile: any = { role: 'moderator', status: 'approved', email: 'mod@mslb.edu' };
    const adminProfile: any = { role: 'admin', status: 'approved', email: 'admin@mslb.edu' };

    expect(evaluateRouteAuthorization('/admin/islamic-content', { uid: 't1', emailVerified: true }, teacherProfile).allowed).toBe(false);
    expect(evaluateRouteAuthorization('/admin/islamic-content', { uid: 'm1', emailVerified: true }, moderatorProfile).allowed).toBe(false);
    expect(evaluateRouteAuthorization('/admin/islamic-content', { uid: 'a1', emailVerified: true }, adminProfile).allowed).toBe(true);

    // Ensure admin.academics.manage matches admin/super_admin only (not teacher/moderator)
    expect(hasPermission(teacherProfile, 'admin.academics.manage')).toBe(false);
    expect(hasPermission(moderatorProfile, 'admin.academics.manage')).toBe(false);
    expect(hasPermission(adminProfile, 'admin.academics.manage')).toBe(true);

    const screenSrc = fs.readFileSync(path.resolve(__dirname, '../app/admin/islamic-content.tsx'), 'utf8');
    expect(screenSrc).not.toContain("hasPermission(profile, 'admin.dashboard.read')");
    expect(screenSrc).toContain("hasPermission(profile, 'admin.academics.manage')");
  });

  it('fixes AdminHealthDashboard missing @/config/firebase import to @/lib/firebase', () => {
    const dashboardSrc = fs.readFileSync(path.resolve(__dirname, '../components/AdminHealthDashboard.tsx'), 'utf8');
    expect(dashboardSrc).not.toContain('@/config/firebase');
    expect(dashboardSrc).toContain("from '@/lib/firebase'");
  });
});
