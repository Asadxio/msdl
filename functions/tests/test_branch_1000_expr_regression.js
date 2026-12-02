const fs = require("fs");
const path = require("path");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");

const PROJECT_ID = "madrasa-app-50d6c";

(async () => {
  const rulesPath = path.resolve(__dirname, "../../firestore.rules");
  const rules = fs.readFileSync(rulesPath, "utf8");
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules, host: "127.0.0.1", port: 8080 },
  });

  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("users").doc("admin_a").set({
      uid: "admin_a", name: "Admin A", email: "admin@a.edu", role: "admin", status: "approved", organization_id: "org-a",
    });
    await db.collection("users").doc("teacher_a").set({
      uid: "teacher_a", name: "Teacher A", email: "teacher@a.edu", role: "teacher", status: "approved", organization_id: "org-a",
    });
    await db.collection("users").doc("student_a").set({
      uid: "student_a", name: "Student A", email: "student@a.edu", role: "student", status: "approved", organization_id: "org-a",
    });
    await db.collection("users").doc("student_b").set({
      uid: "student_b", name: "Student B", email: "student@b.edu", role: "student", status: "approved", organization_id: "org-b",
    });
    await db.collection("organization_memberships").doc("org-a:teacher_a").set({
      organization_id: "org-a", user_id: "teacher_a", role: "teacher", status: "active",
    });
    await db.collection("organization_memberships").doc("org-a_student_a").set({
      organization_id: "org-a", user_id: "student_a", role: "student", status: "active",
    });
    await db.collection("courses").doc("course_a").set({
      name: "Tajweed", organization_id: "org-a", teacher_id: "teacher_a", assigned_teachers: ["teacher_a"],
    });
    await db.collection("teachers").doc("teacher_a").set({
      name: "Teacher A", user_uid: "teacher_a", organization_id: "org-a",
    });
    await db.collection("enrollments").doc("student_a:course_a").set({
      user_id: "student_a", course_id: "course_a", organization_id: "org-a", status: "active",
    });
    await db.collection("modules").doc("mod_a").set({
      course_id: "course_a", organization_id: "org-a", title: "Module 1",
    });
    await db.collection("lessons").doc("les_a").set({
      course_id: "course_a", module_id: "mod_a", organization_id: "org-a", title: "Lesson 1",
    });
    await db.collection("assignments").doc("asg_a").set({
      course_id: "course_a", organization_id: "org-a", title: "Assignment 1",
    });
    await db.collection("submissions").doc("sub_a").set({
      assignment_id: "asg_a", user_id: "student_a", course_id: "course_a", organization_id: "org-a", status: "submitted", text_answer: "ans",
    });
    await db.collection("audio_lessons").doc("aud_a").set({
      title: "Audio 1", title_lower: "audio 1", description: "desc", course_id: "course_a",
      teacher_id: "teacher_a", organization_id: "org-a", duration: 60, upload_date: new Date(),
      updated_at: new Date(), audio_url: "https://example.com/a.mp3", file_size: 1000,
      file_name: "a.mp3", mime_type: "audio/mpeg", storage_path: "",
    });
    await db.collection("quizzes").doc("quiz_a").set({
      question: "Q1", options: ["A", "B"], correct_answer: "A", course_id: "course_a", organization_id: "org-a",
    });
    await db.collection("attendance").doc("att_a").set({
      user_id: "student_a", date: "2026-12-01", status: "present", marked_by: "teacher",
      marked_by_uid: "teacher_a", marked_by_name: "Teacher A", marked_at: new Date(), updated_at: new Date(),
      course_id: "course_a", organization_id: "org-a",
    });
    await db.collection("live_classes").doc("lc_a").set({
      course_id: "course_a", teacher_id: "teacher_a", title: "Live 1", status: "live",
      organization_id: "org-a", created_at: new Date(), updated_at: new Date(), chat_enabled: true,
    });
    await db.collection("live_classes").doc("lc_a").collection("participants").doc("student_a").set({
      user_id: "student_a", agora_uid: 123, name: "Student A", role: "student", joined: true,
      audio_enabled: true, video_enabled: false, updated_at: new Date(),
    });
    await db.collection("live_classes").doc("lc_a").collection("messages").doc("msg_a").set({
      id: "msg_a", class_id: "lc_a", organization_id: "org-a", sender_id: "student_a",
      sender_name: "Student A", sender_role: "student", text: "Salam", is_deleted: false, created_at: new Date(),
    });
  });

  const adminA = testEnv.authenticatedContext("admin_a", { email: "admin@a.edu", email_verified: true }).firestore();
  const teacherA = testEnv.authenticatedContext("teacher_a", { email: "teacher@a.edu", email_verified: true }).firestore();
  const studentA = testEnv.authenticatedContext("student_a", { email: "student@a.edu", email_verified: true }).firestore();
  const studentB = testEnv.authenticatedContext("student_b", { email: "student@b.edu", email_verified: true }).firestore();

  let passed = 0;
  let failed = 0;
  let maxExprErrors = 0;

  async function testOp(name, fn, expectAllow) {
    try {
      if (expectAllow) await assertSucceeds(fn());
      else await assertFails(fn());
      passed++;
    } catch (e) {
      failed++;
      if (String(e.message).includes("1000 expressions")) maxExprErrors++;
      console.error(`  [FAIL] ${name}: ${e.message}`);
    }
  }

  await testOp("users: admin update student", () => adminA.collection("users").doc("student_a").update({ name: "Student A Updated", updated_at: new Date() }), true);
  await testOp("users: teacher list org-a", () => teacherA.collection("users").where("organization_id", "==", "org-a").get(), true);
  await testOp("users: studentB get studentA denied", () => studentB.collection("users").doc("student_a").get(), false);

  await testOp("courses: studentA read", () => studentA.collection("courses").doc("course_a").get(), true);
  await testOp("courses: adminA create", () => adminA.collection("courses").doc("course_a2").set({ name: "Fiqh", organization_id: "org-a" }), true);
  await testOp("courses: adminA update", () => adminA.collection("courses").doc("course_a").update({ name: "Tajweed 2" }), true);
  await testOp("courses: studentB read denied", () => studentB.collection("courses").doc("course_a").get(), false);

  await testOp("teachers: teacherA self update", () => teacherA.collection("teachers").doc("teacher_a").update({ name: "Teacher A Updated", updated_at: new Date() }), true);
  await testOp("teachers: adminA create cross-tenant denied", () => adminA.collection("teachers").doc("t_b").set({ name: "T B", organization_id: "org-b" }), false);

  await testOp("enrollments: studentA read", () => studentA.collection("enrollments").doc("student_a:course_a").get(), true);
  await testOp("enrollments: teacherA read", () => teacherA.collection("enrollments").doc("student_a:course_a").get(), true);
  await testOp("enrollments: adminA update", () => adminA.collection("enrollments").doc("student_a:course_a").update({ status: "active" }), true);
  await testOp("enrollments: studentB read denied", () => studentB.collection("enrollments").doc("student_a:course_a").get(), false);

  await testOp("modules: studentA read", () => studentA.collection("modules").doc("mod_a").get(), true);
  await testOp("modules: teacherA create", () => teacherA.collection("modules").doc("mod_a2").set({ course_id: "course_a", organization_id: "org-a", title: "M2" }), true);
  await testOp("modules: teacherA update", () => teacherA.collection("modules").doc("mod_a").update({ title: "M1u" }), true);

  await testOp("lessons: studentA read", () => studentA.collection("lessons").doc("les_a").get(), true);
  await testOp("lessons: teacherA create", () => teacherA.collection("lessons").doc("les_a2").set({ course_id: "course_a", organization_id: "org-a", title: "L2" }), true);
  await testOp("lessons: teacherA update", () => teacherA.collection("lessons").doc("les_a").update({ title: "L1u" }), true);

  await testOp("assignments: studentA read", () => studentA.collection("assignments").doc("asg_a").get(), true);
  await testOp("assignments: teacherA create", () => teacherA.collection("assignments").doc("asg_a2").set({ course_id: "course_a", organization_id: "org-a", title: "A2" }), true);
  await testOp("assignments: teacherA update", () => teacherA.collection("assignments").doc("asg_a").update({ title: "A1u" }), true);

  await testOp("submissions: studentA read", () => studentA.collection("submissions").doc("sub_a").get(), true);
  await testOp("submissions: teacherA read", () => teacherA.collection("submissions").doc("sub_a").get(), true);
  await testOp("submissions: studentA update", () => studentA.collection("submissions").doc("sub_a").update({ text_answer: "updated" }), true);
  await testOp("submissions: teacherA review update", () => teacherA.collection("submissions").doc("sub_a").update({ status: "reviewed", feedback: "Good" }), true);
  await testOp("submissions: studentB read denied", () => studentB.collection("submissions").doc("sub_a").get(), false);

  await testOp("audio_lessons: studentA read", () => studentA.collection("audio_lessons").doc("aud_a").get(), true);
  await testOp("audio_lessons: teacherA update", () => teacherA.collection("audio_lessons").doc("aud_a").update({ title: "Audio 1u", title_lower: "audio 1u", updated_at: new Date() }), true);
  await testOp("audio_lessons: studentB read denied", () => studentB.collection("audio_lessons").doc("aud_a").get(), false);

  await testOp("quizzes: studentA read", () => studentA.collection("quizzes").doc("quiz_a").get(), true);
  await testOp("quizzes: teacherA create", () => teacherA.collection("quizzes").doc("quiz_a2").set({ question: "Q2", options: ["A", "B"], correct_answer: "A", course_id: "course_a", organization_id: "org-a" }), true);
  await testOp("quizzes: teacherA update", () => teacherA.collection("quizzes").doc("quiz_a").update({ question: "Q1u" }), true);

  await testOp("attendance: studentA read", () => studentA.collection("attendance").doc("att_a").get(), true);
  await testOp("attendance: teacherA create", () => teacherA.collection("attendance").doc("att_a2").set({
    user_id: "student_a", date: "2026-12-02", status: "present", marked_by: "teacher",
    marked_by_uid: "teacher_a", marked_by_name: "Teacher A", marked_at: new Date(), updated_at: new Date(),
    course_id: "course_a", organization_id: "org-a",
  }), true);
  await testOp("attendance: teacherA update", () => teacherA.collection("attendance").doc("att_a").update({ status: "absent", updated_at: new Date() }), true);
  await testOp("attendance: studentB read denied", () => studentB.collection("attendance").doc("att_a").get(), false);

  await testOp("live_classes: studentA get", () => studentA.collection("live_classes").doc("lc_a").get(), true);
  await testOp("live_classes: teacherA get", () => teacherA.collection("live_classes").doc("lc_a").get(), true);
  await testOp("live_classes: studentA list", () => studentA.collection("live_classes").where("organization_id", "==", "org-a").where("course_id", "==", "course_a").get(), true);
  await testOp("live_classes: teacherA update", () => teacherA.collection("live_classes").doc("lc_a").update({ title: "Live 1u", updated_at: new Date() }), true);
  await testOp("live_classes: studentA recitation update", () => studentA.collection("live_classes").doc("lc_a").update({ recitation_queue: ["student_a"], updated_at: new Date() }), true);
  await testOp("live_classes: studentA participant_count update", () => studentA.collection("live_classes").doc("lc_a").update({ participant_count: 5, updated_at: new Date() }), true);
  await testOp("live_classes: studentB get denied", () => studentB.collection("live_classes").doc("lc_a").get(), false);

  await testOp("live_classes/participants: studentA read", () => studentA.collection("live_classes").doc("lc_a").collection("participants").doc("student_a").get(), true);
  await testOp("live_classes/participants: studentA update self", () => studentA.collection("live_classes").doc("lc_a").collection("participants").doc("student_a").update({ hand_raised: true, updated_at: new Date() }), true);
  await testOp("live_classes/participants: teacherA moderate", () => teacherA.collection("live_classes").doc("lc_a").collection("participants").doc("student_a").update({ force_muted: true, updated_at: new Date() }), true);
  await testOp("live_classes/moderation_events: teacherA create", () => teacherA.collection("live_classes").doc("lc_a").collection("moderation_events").doc("ev1").set({
    type: "mute", target_user: "student_a", moderated_by: "teacher_a", timestamp: new Date(), success: true,
  }), true);
  await testOp("live_classes/messages: studentA create", () => studentA.collection("live_classes").doc("lc_a").collection("messages").doc("msg2").set({
    id: "msg2", class_id: "lc_a", organization_id: "org-a", sender_id: "student_a", sender_name: "Student A",
    text: "Walaikum", is_deleted: false, created_at: new Date(),
  }), true);
  await testOp("live_classes/messages: teacherA update", () => teacherA.collection("live_classes").doc("lc_a").collection("messages").doc("msg_a").update({ is_pinned: true, updated_at: new Date() }), true);
  await testOp("live_classes/recordings: teacherA write", () => teacherA.collection("live_classes").doc("lc_a").collection("recordings").doc("rec1").set({ url: "https://example.com/r.mp4" }), true);
  await testOp("live_classes/recordings: studentA read", () => studentA.collection("live_classes").doc("lc_a").collection("recordings").doc("rec1").get(), true);

  console.log(`\nALL COLLECTIONS CHECK: ${passed} passed, ${failed} failed, 1000-expr errors: ${maxExprErrors}`);
  await testEnv.cleanup();
  process.exit(failed === 0 ? 0 : 1);
})();
