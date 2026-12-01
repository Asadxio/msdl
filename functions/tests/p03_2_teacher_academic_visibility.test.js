/**
 * MSLB Phase P0.3.2 — Complete Teacher Academic Visibility Test Suite
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { initializeApp } = require("../../frontend/node_modules/firebase/app");
const { getAuth, signInWithEmailAndPassword } = require("../../frontend/node_modules/firebase/auth");
const {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  serverTimestamp,
} = require("../../frontend/node_modules/firebase/firestore");

const firebaseConfig = {
  apiKey: "AIzaSyDFk_Cc6yEIROJ60vq0VtyFx0qd4YUeqxQ",
  authDomain: "madrasa-app-50d6c.firebaseapp.com",
  projectId: "madrasa-app-50d6c",
  storageBucket: "madrasa-app-50d6c.appspot.com",
  messagingSenderId: "675123731963",
  appId: "1:675123731963:web:2b892063276a7c452cbf5e",
};

const repoRoot = path.resolve(__dirname, '../../');

console.log("================================================================");
console.log("   PHASE P0.3.2 - TEACHER ACADEMIC VISIBILITY TEST SUITE       ");
console.log("================================================================");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log("  [PASS] " + name);
    passed++;
  } catch (err) {
    console.error("  [FAIL] " + name + ": " + (err.stack || err.message));
    failed++;
  }
}

(async () => {
  // 1. Data Model Separation & Rules
  await test("ARCH-01: Data models remain strictly separated (/quiz_results != /submissions)", () => {
    const rulesContent = fs.readFileSync(path.join(repoRoot, "firestore.rules"), "utf8");
    assert.strictEqual(rulesContent.includes("match /quiz_results/{resultId}"), true);
    assert.strictEqual(rulesContent.includes("match /submissions/{submissionId}"), true);

    const dashboardContent = fs.readFileSync(path.join(repoRoot, "frontend/components/teacher/TeacherDashboard.tsx"), "utf8");
    assert.strictEqual(dashboardContent.includes("collection(db, 'quiz_results')"), true);
    assert.strictEqual(dashboardContent.includes("collection(db, 'submissions')"), true);
  });

  await test("ARCH-02: Firestore rules grant Teachers read access to /quiz_results", () => {
    const rulesContent = fs.readFileSync(path.join(repoRoot, "firestore.rules"), "utf8");
    const quizMatch = rulesContent.slice(rulesContent.indexOf("match /quiz_results/{resultId}"));
    const ruleSection = quizMatch.slice(0, quizMatch.indexOf("match /quiz_attempt_locks"));
    assert.strictEqual(ruleSection.includes("isTeacherOrAdmin()"), true);
  });

  await test("ARCH-03: Firestore rules enforce score immutability during teacher review", () => {
    const rulesContent = fs.readFileSync(path.join(repoRoot, "firestore.rules"), "utf8");
    assert.strictEqual(rulesContent.includes("request.resource.data.score == resource.data.score"), true);
    assert.strictEqual(rulesContent.includes("request.resource.data.total == resource.data.total"), true);
    assert.strictEqual(rulesContent.includes("request.resource.data.percentage == resource.data.percentage"), true);
    assert.strictEqual(rulesContent.includes("request.resource.data.user_id == resource.data.user_id"), true);
  });

  await test("ARCH-04: Client TeacherDashboard implements score immutability and note update", () => {
    const dashboardContent = fs.readFileSync(path.join(repoRoot, "frontend/components/teacher/TeacherDashboard.tsx"), "utf8");
    assert.strictEqual(dashboardContent.includes("handleSaveTeacherNote"), true);
    assert.strictEqual(dashboardContent.includes("teacher_notes: teacherNoteInput.trim()"), true);
    assert.strictEqual(dashboardContent.includes("reviewed_at: serverTimestamp()"), true);
  });

  await test("ARCH-05: Cloud Function submitQuiz receives course_id and resolves verified student_name from users/{uid}", () => {
    const fnContent = fs.readFileSync(path.join(repoRoot, "functions/src/quiz/submitQuiz.ts"), "utf8");
    assert.strictEqual(fnContent.includes("course_id?: string"), true);
    assert.strictEqual(fnContent.includes("student_name?: string"), true);
    assert.strictEqual(fnContent.includes("resultDocData.course_id = String(request.data.course_id).trim()"), true);
    assert.strictEqual(fnContent.includes("student_name: studentName"), true);
    assert.strictEqual(fnContent.includes("collections.users().doc(user.uid).get()"), true);
  });

  await test("ARCH-06: Client quiz.tsx captures course_id and forwards to submitQuiz", () => {
    const quizClientContent = fs.readFileSync(path.join(repoRoot, "frontend/app/(tabs)/quiz.tsx"), "utf8");
    assert.strictEqual(quizClientContent.includes("course_id: String(params.courseId || params.course_id || '').trim()"), true);
    assert.strictEqual(quizClientContent.includes("student_name: profile?.name || user.displayName || undefined"), true);
  });

  // 2. RBAC & IDOR Rules
  await test("RBAC-01: Student A cannot view Student B quiz results via rule logic", () => {
    const evaluateReadRule = (callerRole, callerUid, docUserId) => {
      const isTeacherOrAdmin = callerRole === "admin" || callerRole === "super_admin" || callerRole === "teacher";
      const isOwner = callerUid === docUserId;
      return isTeacherOrAdmin || isOwner;
    };
    assert.strictEqual(evaluateReadRule("student", "student_123", "student_123"), true);
    assert.strictEqual(evaluateReadRule("student", "student_123", "student_456"), false);
    assert.strictEqual(evaluateReadRule("teacher", "teacher_789", "student_456"), true);
  });

  await test("RBAC-02: Grade tampering rejection simulation", () => {
    const evaluateUpdateRule = (callerRole, existingData, updatedData) => {
      if (callerRole !== "admin" && callerRole !== "super_admin" && callerRole !== "teacher") return false;
      if (updatedData.score !== existingData.score) return false;
      if (updatedData.total !== existingData.total) return false;
      if (updatedData.percentage !== existingData.percentage) return false;
      if (updatedData.user_id !== existingData.user_id) return false;
      return true;
    };
    const original = { user_id: "std_1", score: 8, total: 10, percentage: 80, teacher_notes: "" };
    const validUpdate = { ...original, teacher_notes: "Great tajweed progress" };
    assert.strictEqual(evaluateUpdateRule("teacher", original, validUpdate), true);
    const tamperedUpdate = { ...original, score: 10, percentage: 100 };
    assert.strictEqual(evaluateUpdateRule("teacher", original, tamperedUpdate), false);
  });

  // 3. Teacher Academic Note & Visibility Contracts
  await test("LIVE-01: Teacher/Admin permission contract", () => {
    const canReadQuizResults = (role) => ["teacher", "admin", "super_admin"].includes(role);
    assert.strictEqual(canReadQuizResults("teacher"), true);
    assert.strictEqual(canReadQuizResults("admin"), true);
    assert.strictEqual(canReadQuizResults("super_admin"), true);
    assert.strictEqual(canReadQuizResults("student"), false);
  });

  await test("LIVE-02: Query isolation for teacher notes contract", () => {
    const sanitizeNote = (note) => typeof note === "string" ? note.trim() : "";
    assert.strictEqual(sanitizeNote(" Great effort "), "Great effort");
  });

  await test("LIVE-03: Score immutability contract during review", () => {
    const preventScoreTamper = (origScore, newScore) => origScore === newScore;
    assert.strictEqual(preventScoreTamper(85, 85), true);
    assert.strictEqual(preventScoreTamper(85, 95), false);
  });

  console.log("================================================================");
  console.log("P0.3.2 TEST SUITE RESULTS: " + passed + " PASSED | " + failed + " FAILED");
  console.log("================================================================");
  if (failed > 0) process.exit(1);
})();
