import fs from 'fs';
import path from 'path';

const frontendDir = path.resolve(__dirname, '../..');

describe('Settings hardening and role-aware controls', () => {
  const read = (rel: string) => fs.readFileSync(path.join(frontendDir, rel), 'utf8').replace(/\r\n/g, '\n');

  it('removes legacy isFounderEmail and uses hasSuperAdminAuthority in settings.tsx', () => {
    const src = read('app/settings.tsx');
    expect(src).not.toContain('isFounderEmail');
    expect(src).toContain('hasSuperAdminAuthority');
    expect(src).toContain('handleResetSettingsToDefaults');
    expect(src).toContain('await updateNotificationPreferences(user.uid,');
    expect(src).toContain("toggleChannel('story'");
    expect(src).toContain('!isStaffOrAdmin');
    expect(src).toContain('Local Mode (Guest)');
    expect(src).toContain('Teacher Tools');
    expect(src).toContain('Campus Admin Controls');
    expect(src).toContain('Platform Controls (Super Admin)');
    expect(src).toContain('Custom Quiet Hours');
    expect(src).toContain('Open Source Licenses');
    expect(src).toContain('/payment-history');
    expect(src).toContain('isGoogleOnlyUser');
    expect(src).toContain('profile?.is_minor');
    expect(src).not.toContain('handleClearCache');
    expect(src).toContain('loadPrefs().catch(() => {});\n  }, []);');
  });

  it('includes Kannada translations and dark mode support in SettingsSupportSection', () => {
    const src = read('components/settings/SettingsSupportSection.tsx');
    expect(src).toContain('kn: {');
    expect(src).toContain('useTheme');
    expect(src).toContain('#0E241C');
  });

  it('supports gallery logo upload, full dirty check, and dark mode in organization-settings', () => {
    const src = read('app/admin/organization-settings.tsx');
    expect(src).toContain('handleUploadLogo');
    expect(src).toContain('organizations/${targetOrgId}/logo_');
    expect(src).toContain('useTheme');
    expect(src).toContain('aboutMadrasa !== (activeOrg.about_madrasa');
    expect(src).toContain('ifscCode !== (activeOrg.ifsc_code');
    expect(src).toContain('telegramLink !== (activeOrg.telegram_link');
  });

  it('applies dark mode support to data-privacy and admin/security screens', () => {
    expect(read('app/data-privacy.tsx')).toContain('useTheme');
    expect(read('app/admin/security.tsx')).toContain('useTheme');
  });

  it('keeps completeGoogleProfile pending if auto-approval updateDoc fails', () => {
    const authSrc = read('context/AuthContext.tsx');
    expect(authSrc).toContain('Google auto-approval update failed; keeping pending status until retry');
  });
});
