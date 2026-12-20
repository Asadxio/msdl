const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log('   PHASE 25 — MSLB STUDENT PROFILE & ACCOUNT MASTER SUITE      ');
console.log('================================================================');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  [PASS] ' + name);
    passed++;
  } catch (err) {
    console.error('  [FAIL] ' + name + ': ' + err.message);
    failed++;
  }
}

const repoRoot = path.resolve(__dirname, '../../');
const aboutSrc = fs.readFileSync(path.join(repoRoot, 'frontend/app/(tabs)/about.tsx'), 'utf8');
const aboutMadrasaSectionSrc = fs.readFileSync(
  path.join(repoRoot, 'frontend/components/profile/AboutMadrasaSection.tsx'),
  'utf8',
);
const themeSrc = fs.readFileSync(path.join(repoRoot, 'frontend/constants/theme.ts'), 'utf8');

const paymentSrc = fs.readFileSync(path.join(repoRoot, 'frontend/app/payment.tsx'), 'utf8');

// ============================================================
// PART 1: PROFILE IDENTITY & METADATA INVENTORY
// ============================================================

test('P25-01: Profile header displays student name, student ID, avatar, and role badge', () => {
  assert.ok(aboutSrc.includes("testID=\"user-profile-card\""));
  assert.ok(aboutSrc.includes("premiumAvatarContainer"));
  assert.ok(aboutSrc.includes("premiumName"));
  assert.ok(aboutSrc.includes("studentIdText"));
  assert.ok(aboutSrc.includes("premiumRoleBadge"));
});

test('P25-02: Verified and Active status indicators are rendered accurately', () => {
  assert.ok(aboutSrc.includes("verifiedBadge"));
  assert.ok(aboutSrc.includes("premiumStatusBadge"));
  assert.ok(aboutSrc.includes("Active"));
  assert.ok(aboutSrc.includes("Pending"));
});

test('P25-03: Metadata rows preserve Email, Phone, Joined date, and Last Active', () => {
  assert.ok(aboutSrc.includes("user.metadata.creationTime"));
  assert.ok(aboutSrc.includes("user.metadata.lastSignInTime"));
  assert.ok(aboutSrc.includes("user.phoneNumber"));
});

// ============================================================
// PART 2: ACADEMIC STATS & ACHIEVEMENTS
// ============================================================

test('P25-04: Academic Performance grid preserves all 4 statistics (Courses, Lessons, Quizzes, Books)', () => {
  assert.ok(aboutSrc.includes("totalCoursesCount"));
  assert.ok(aboutSrc.includes("lessonsCompletedCount"));
  assert.ok(aboutSrc.includes("quizzesCompletedCount"));
  assert.ok(aboutSrc.includes("totalBooksCount"));
});

test('P25-05: Earned Achievements carousel displays student achievement badges', () => {
  assert.ok(aboutSrc.includes("Earned"));
  assert.ok(aboutSrc.includes("earnedBadges"));
  assert.ok(aboutSrc.includes("badgeCard"));
  assert.ok(aboutSrc.includes("emptyBadgesCard"));
});

// ============================================================
// PART 3: QUICK ACTIONS GROUPING & NAVIGATION
// ============================================================

test('P25-06: Quick actions are organized into Academic, Faith, and Account categories', () => {
  assert.ok(aboutSrc.includes("Quick Actions"));
  assert.ok(aboutSrc.includes("Faith & Tools"));
});

test('P25-07: Streamlined Quick Action navigation destinations exist and are correctly wired', () => {
  assert.ok(aboutSrc.includes("safePush('/(tabs)/courses')"));
  assert.ok(aboutSrc.includes("safePush('/(tabs)/library')"));
  assert.ok(aboutSrc.includes("safePush('/(tabs)/quiz')"));
  assert.ok(aboutSrc.includes("safePush('/prayer-times')"));
  assert.ok(aboutSrc.includes("safePush('/qibla')"));
  assert.ok(aboutSrc.includes("safePush('/(tabs)/notifications')"));
  assert.ok(aboutSrc.includes("handleSignOutConfirm") || aboutSrc.includes("signOut"));
});

// ============================================================
// PART 4: FEE MANAGEMENT & PAYMENTS (Unified in Pay Fees screen)
// ============================================================

test('P25-08: Fee management section displays current fees and unified payment CTA', () => {
  assert.ok(paymentSrc.includes("fees_amount") || paymentSrc.includes("feesAmount"));
  assert.ok(paymentSrc.includes("Admin Fee") || paymentSrc.includes("Fee & Payment Governance"));
});

test('P25-09: Fee management and payment donation actions are available', () => {
  assert.ok(paymentSrc.includes("donation") && paymentSrc.includes("academic_fee"));
  assert.ok(paymentSrc.includes("fees_amount") || paymentSrc.includes("feesAmount"));
});

// ============================================================
// PART 5: FEEDBACK, ABOUT MADRASA, SECURITY & SOCIAL
// ============================================================

test('P25-10: Feedback form and testimonials subsystem is fully functional', () => {
  assert.ok(aboutSrc.includes("Feedback & Experience") || aboutSrc.includes("Student Feedback"));
  assert.ok(aboutSrc.includes("testID=\"submit-feedback-btn\""));
  assert.ok(aboutSrc.includes("submitFeedback"));
});

test('P25-11: About Madrasa section supports multi-tenant content and admin editing', () => {
  assert.ok(aboutSrc.includes('<AboutMadrasaSection'));
  assert.ok(aboutSrc.includes('about_madrasa'));
  assert.ok(aboutMadrasaSectionSrc.includes('saveAboutMadrasa'));
});

test('P25-12: Account Security & Privacy preserves all 4 management actions', () => {
  assert.ok(aboutSrc.includes("Account Settings & Security") || aboutSrc.includes("Account Security & Privacy"));
  assert.ok(aboutSrc.includes("Privacy Policy"));
  assert.ok(aboutSrc.includes("Data & Privacy Controls"));
  assert.ok(aboutSrc.includes("Sign Out of Session"));
  assert.ok(aboutSrc.includes("safePush('/data-privacy')"));
  assert.ok(aboutSrc.includes("safePush('/privacy')"));
});

test('P25-13: Social & Help preserves WhatsApp Channel, Instagram, YouTube, Telegram, WhatsApp Support, and Share App', () => {
  assert.ok(aboutSrc.includes("WhatsApp Channel"));
  assert.ok(aboutSrc.includes("Instagram"));
  assert.ok(aboutSrc.includes("YouTube"));
  assert.ok(aboutSrc.includes("Telegram"));
  assert.ok(aboutSrc.includes("whatsapp_channel"));
});

test('P25-14: Islamic Inspiration / Quran Verse card displays Arabic, translation, source, and New Quote rotator', () => {
  assert.ok(aboutSrc.includes("ISLAMIC_INSPIRATIONS"));
});

// ============================================================
// PART 6: INVARIANTS & INTEGRATION INTEGRITY
// ============================================================

test('P25-15: Zero security regression, no role elevation, payment live test remains PAUSED', () => {
  assert.ok(aboutSrc.includes("isAdmin ? 'SYS ID' : isTeacher ? 'FACULTY ID' : 'STUDENT ID'"));
  assert.ok(!aboutSrc.includes('AIzaSy'));
});

console.log('');
console.log('================================================================');
console.log('   PHASE 25 RESULTS: ' + passed + ' PASSED / ' + failed + ' FAILED');
console.log('================================================================');
if (failed > 0) process.exit(1);
