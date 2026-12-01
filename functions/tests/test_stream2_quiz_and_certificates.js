/**
 * Stream 2 Test Suite: Quiz Scoring Parity, Server Certificates, Masked Verification & Read-Only Audit
 */
const assert = require('assert');
const path = require('path');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log('  [PASS] ' + name);
    passed++;
  } catch (err) {
    console.error('  [FAIL] ' + name + ': ' + (err.stack || err.message));
    failed++;
  }
}

function createMockDb(initialCollections = {}, options = {}) {
  const store = {};
  for (const [colName, docs] of Object.entries(initialCollections)) {
    store[colName] = new Map(Object.entries(docs));
  }
  const ensureCol = (name) => {
    if (!store[name]) store[name] = new Map();
    return store[name];
  };
  let autoId = 1;

  const makeDocRef = (colName, docId) => ({
    id: docId,
    async get() {
      const col = ensureCol(colName);
      const data = col.get(docId);
      return {
        id: docId,
        exists: data !== undefined,
        data: () => (data ? { ...data } : undefined),
      };
    },
    async set(data, setOpts) {
      if (options.failWriteCollections && options.failWriteCollections.includes(colName)) {
        throw new Error(`Simulated failure writing ${colName}/${docId}`);
      }
      const col = ensureCol(colName);
      if (setOpts && setOpts.merge && col.has(docId)) {
        col.set(docId, { ...col.get(docId), ...data });
      } else {
        col.set(docId, { ...data });
      }
    },
  });

  const makeQuery = (colName, filters = [], maxLimit = Infinity) => ({
    where(field, op, value) {
      return makeQuery(colName, [...filters, { field, op, value }], maxLimit);
    },
    limit(n) {
      return makeQuery(colName, filters, n);
    },
    async get() {
      const col = ensureCol(colName);
      let entries = Array.from(col.entries());
      for (const f of filters) {
        if (f.op === '==') {
          entries = entries.filter(([, d]) => d[f.field] === f.value);
        }
      }
      entries = entries.slice(0, maxLimit);
      const docs = entries.map(([id, d]) => ({
        id,
        exists: true,
        data: () => ({ ...d }),
      }));
      return { docs, size: docs.length };
    },
  });

  const db = {
    collection(colName) {
      const q = makeQuery(colName);
      return {
        ...q,
        doc(docId) {
          return makeDocRef(colName, docId);
        },
        async add(data) {
          const id = `${colName}_auto_${autoId++}`;
          await makeDocRef(colName, id).set(data);
          return { id };
        },
      };
    },
    _store: store,
  };

  return db;
}

(async () => {
  console.log('================================================================');
  console.log(' STREAM 2 TEST SUITE: QUIZ, CERTIFICATES & MASKED VERIFICATION  ');
  console.log('================================================================\n');

  const helpers = require('../lib/quiz/quizHelpers.js');
  const { findUnmatchedQuizCertificates } = require('../../scripts/audit_quiz_certificates.js');

  await test('S2-01: formatHijriDate computes date dynamically and avoids hardcoded 1447 AH', () => {
    const d1 = helpers.formatHijriDate(new Date('2026-12-02T00:00:00Z'));
    const d2 = helpers.formatHijriDate(new Date('2025-01-15T00:00:00Z'));
    assert.ok(typeof d1 === 'string' && d1.length > 5);
    assert.notStrictEqual(d1, '1447 AH');
    assert.notStrictEqual(d1, d2);
  });

  await test('S2-02: buildNeutralExplanation avoids unverified Islamic books/fiqh claims', () => {
    const expl = helpers.buildNeutralExplanation('Wudu');
    assert.ok(expl.includes('Wudu'));
    assert.ok(!expl.includes('اسلامی کتب'));
    assert.ok(!expl.includes('فقہی احکام'));
    assert.ok(!expl.toLowerCase().includes('islamic books'));
    assert.ok(!expl.toLowerCase().includes('fiqh'));
  });

  await test('S2-03: maskStudentName masks surname cleanly', () => {
    assert.strictEqual(helpers.maskStudentName('Fatima Zahra'), 'Fatima (محفوظ)');
    assert.strictEqual(helpers.maskStudentName(''), 'Student (Protected)');
  });

  await test('S2-04: querySafeQuizDocs shares 60-question ceiling and legacy org handling', async () => {
    const quizzes = {};
    for (let i = 1; i <= 65; i++) {
      quizzes[`q_${i}`] = {
        question: `Question ${i}?`,
        options: ['A', 'B', 'C', 'D'],
        correct_answer: 'A',
        category: 'Fiqh',
      };
    }
    quizzes['q_invalid'] = { question: 'Only one option?', options: ['A'], correct_answer: 'A', category: 'Fiqh' };
    quizzes['q_other_org'] = { question: 'Other org?', options: ['A', 'B'], correct_answer: 'A', category: 'Fiqh', organization_id: 'other-org' };

    const mockDb = createMockDb({ quizzes });
    const docs = await helpers.querySafeQuizDocs(mockDb, { category: 'Fiqh', targetOrg: 'mslb-main' });
    assert.strictEqual(docs.length, 60, 'Must honor limit(60) identically for fetch and submit');
    assert.ok(!docs.some((d) => d.id === 'q_other_org'));
  });

  // Wire compiled submitQuiz and getQuizQuestions with mocked Firebase config/auth modules
  const adminCfgPath = require.resolve('../lib/config/admin.js');
  const authPath = require.resolve('../lib/auth/verifyAuth.js');
  const tenantPath = require.resolve('../lib/shared/tenantAuth.js');
  const sharedFsPath = require.resolve('../lib/shared/firestore.js');

  function loadQuizFunctionsWithDb(mockDb) {
    delete require.cache[require.resolve('../lib/quiz/getQuizQuestions.js')];
    delete require.cache[require.resolve('../lib/quiz/submitQuiz.js')];
    delete require.cache[sharedFsPath];

    require.cache[adminCfgPath] = {
      id: adminCfgPath,
      filename: adminCfgPath,
      loaded: true,
      exports: { db: mockDb },
    };
    require.cache[authPath] = {
      id: authPath,
      filename: authPath,
      loaded: true,
      exports: {
        requireAuthenticatedUser: async () => ({
          uid: 'stu_12345',
          email: 'fatima@mslb.edu',
          organization_id: 'mslb-main',
        }),
      },
    };
    require.cache[tenantPath] = {
      id: tenantPath,
      filename: tenantPath,
      loaded: true,
      exports: {
        assertTenantMember: async () => {},
      },
    };

    const { getQuizQuestions } = require('../lib/quiz/getQuizQuestions.js');
    const { submitQuiz } = require('../lib/quiz/submitQuiz.js');
    return { getQuizQuestions, submitQuiz };
  }

  await test('S2-05: getQuizQuestions & submitQuiz grade same 60-cap set, ignore spoofed student_name, write certificates + certificate_verifications', async () => {
    const quizzes = {};
    for (let i = 1; i <= 65; i++) {
      quizzes[`q_${i}`] = {
        question: `Question ${i}?`,
        options: ['Correct', 'Wrong'],
        correct_answer: 'Correct',
        category: 'Tajweed',
        organization_id: 'mslb-main',
      };
    }

    const mockDb = createMockDb({
      quizzes,
      users: {
        stu_12345: {
          uid: 'stu_12345',
          name: 'Ayesha Siddiqua',
          email: 'fatima@mslb.edu',
          role: 'student',
          status: 'approved',
          organization_id: 'mslb-main',
        },
      },
      organizations: {
        'mslb-main': {
          name: 'Madrasatu-s-Salikat Lil Banat',
          slug: 'mslb',
        },
      },
    });

    const { getQuizQuestions, submitQuiz } = loadQuizFunctionsWithDb(mockDb);
    const fetched = await getQuizQuestions.run({ data: { category: 'Tajweed' }, auth: { uid: 'stu_12345' } });
    assert.strictEqual(fetched.questions.length, 60);

    const answers = {};
    for (const q of fetched.questions) {
      answers[q.id] = 'Correct';
    }

    const res = await submitQuiz.run({
      data: {
        category: 'Tajweed',
        answers,
        nonce: 'nonce_full_pass_1',
        student_name: 'Spoofed Name Attack',
        total: 1, // ignored by server
      },
      auth: { uid: 'stu_12345' },
    });

    assert.strictEqual(res.total, 60, 'Server total matches fetched 60-cap set');
    assert.strictEqual(res.score, 60);
    assert.strictEqual(res.percentage, 100);
    assert.strictEqual(res.passed, true);
    assert.strictEqual(res.certificateSaved, true);
    assert.ok(res.certificateId && res.certificateId.startsWith('cert_quiz_stu_12345_'));
    assert.strictEqual(res.certificateError, undefined);
    assert.strictEqual(res.certificateData.studentName, 'Ayesha Siddiqua');

    // Verify stored quiz_result uses users/{uid} name
    const storedResult = Array.from(mockDb._store.quiz_results.values())[0];
    assert.strictEqual(storedResult.student_name, 'Ayesha Siddiqua');

    // Verify certificates and certificate_verifications share the exact printed certificateId
    const certDoc = mockDb._store.certificates.get(res.certificateId);
    const verDoc = mockDb._store.certificate_verifications.get(res.certificateId);
    assert.ok(certDoc, 'certificates doc created');
    assert.ok(verDoc, 'certificate_verifications doc created');
    assert.strictEqual(certDoc.user_name, 'Ayesha Siddiqua');
    assert.notStrictEqual(certDoc.hijri_date, '1447 AH');
    assert.strictEqual(verDoc.certificateId, res.certificateId);
    assert.strictEqual(verDoc.studentNameMasked, 'Ayesha (محفوظ)');
    assert.strictEqual(verDoc.uid, undefined, 'Must never expose UID in public verification doc');
    assert.strictEqual(verDoc.user_id, undefined, 'Must never expose user_id in public verification doc');
  });

  await test('S2-06: certificate write failure does not fail quiz submission and reports certificateError', async () => {
    const quizzes = {
      q1: { question: 'Q1', options: ['A', 'B'], correct_answer: 'A', category: 'Hadith' },
      q2: { question: 'Q2', options: ['A', 'B'], correct_answer: 'A', category: 'Hadith' },
    };

    const mockDb = createMockDb(
      {
        quizzes,
        users: {
          stu_12345: { uid: 'stu_12345', name: 'Zainab Ali', role: 'student', status: 'approved' },
        },
      },
      { failWriteCollections: ['certificates'] }
    );

    const { submitQuiz } = loadQuizFunctionsWithDb(mockDb);
    const res = await submitQuiz.run({
      data: {
        category: 'Hadith',
        answers: { q1: 'A', q2: 'A' },
        nonce: 'nonce_cert_fail_1',
      },
      auth: { uid: 'stu_12345' },
    });

    assert.strictEqual(res.score, 2);
    assert.strictEqual(res.total, 2);
    assert.strictEqual(res.percentage, 100);
    assert.strictEqual(res.passed, true);
    assert.ok(res.resultId, 'quiz_results still saved');
    assert.strictEqual(res.certificateSaved, false);
    assert.strictEqual(res.certificateId, undefined);
    assert.ok(typeof res.certificateError === 'string' && res.certificateError.length > 0);
  });

  await test('S2-07: Read-only certificate audit script identifies quiz certs without passing quiz_results', () => {
    const certs = [
      { id: 'c1', certificate_id: 'cert_valid', type: 'quiz_assessment', quiz_category: 'Fiqh', user_id: 'u1', organization_id: 'mslb-main' },
      { id: 'c2', certificate_id: 'cert_no_result', type: 'quiz_assessment', quiz_category: 'Tajweed', user_id: 'u1', organization_id: 'mslb-main' },
      { id: 'c3', certificate_id: 'cert_failed_only', type: 'quiz_assessment', quiz_category: 'Hadith', user_id: 'u2', organization_id: 'mslb-main' },
      { id: 'c4', certificate_id: 'cert_course', type: 'course_completion', course_name: 'Arabic Grammar', user_id: 'u1', organization_id: 'mslb-main' },
    ];
    const results = [
      { id: 'r1', user_id: 'u1', category: 'Fiqh', passed: true, percentage: 80, organization_id: 'mslb-main' },
      { id: 'r2', user_id: 'u2', category: 'Hadith', passed: false, percentage: 40, organization_id: 'mslb-main' },
    ];

    const unmatched = findUnmatchedQuizCertificates(certs, results);
    assert.deepStrictEqual(
      unmatched.map((u) => u.certificate_id),
      ['cert_no_result', 'cert_failed_only']
    );
  });

  console.log('\n================================================================');
  console.log(`STREAM 2 TEST SUMMARY: ${passed} PASSED | ${failed} FAILED`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
})();
