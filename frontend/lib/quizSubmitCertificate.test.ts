import { addDoc } from 'firebase/firestore';
import { resolveQuizCertificateFromSubmit } from './quizCertificate';

jest.mock('firebase/firestore', () => {
  const actual = jest.requireActual('firebase/firestore');
  return {
    ...actual,
    collection: jest.fn((_db: any, col: string) => ({ id: col, path: col })),
    addDoc: jest.fn(() => Promise.resolve({ id: 'legacy_client_cert_doc' })),
    serverTimestamp: jest.fn(() => 'SERVER_TIMESTAMP'),
  };
});

describe('resolveQuizCertificateFromSubmit (Stream 2 client certificate handling)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses server certificateId directly without calling addDoc on certificates', async () => {
    const res = await resolveQuizCertificateFromSubmit({
      serverResult: {
        score: 9,
        total: 10,
        certificateId: 'cert_quiz_u1_Fiqh_1700000000',
        certificateData: {
          certificateId: 'cert_quiz_u1_Fiqh_1700000000',
          studentName: 'Fatima',
          quizCategory: 'Fiqh',
          score: 9,
          totalQuestions: 10,
          percentage: 90,
          issueDateGregorian: '1 December 2026',
          issueDateHijri: '21 Jumada al-Thani 1448 AH',
          gradeLabel: 'Distinction (Mumtaz - ممتاز)',
        },
      },
      userId: 'u1',
      studentName: 'Fatima',
      quizCategory: 'Fiqh',
    });

    expect(addDoc).not.toHaveBeenCalled();
    expect(res.errorNotice).toBeUndefined();
    expect(res.cert?.certificateId).toBe('cert_quiz_u1_Fiqh_1700000000');
    expect(res.cert?.issueDateHijri).toBe('21 Jumada al-Thani 1448 AH');
  });

  it('reports certificateError cleanly without failing or writing from client', async () => {
    const res = await resolveQuizCertificateFromSubmit({
      serverResult: {
        score: 8,
        total: 10,
        certificateError: 'Quiz score saved, but certificate generation failed.',
      },
      userId: 'u1',
      studentName: 'Fatima',
      quizCategory: 'Fiqh',
    });

    expect(addDoc).not.toHaveBeenCalled();
    expect(res.cert).toBeNull();
    expect(res.errorNotice).toContain('certificate generation failed');
  });

  it('falls back to legacy saveQuizCertificate when deployed submitQuiz omits certificateId', async () => {
    const res = await resolveQuizCertificateFromSubmit({
      serverResult: {
        score: 8,
        total: 10,
      },
      userId: 'u1',
      studentName: 'Fatima',
      quizCategory: 'Fiqh',
    });

    expect(addDoc).toHaveBeenCalledTimes(1);
    expect(res.cert).not.toBeNull();
    expect(res.cert?.id).toBe('legacy_client_cert_doc');
  });

  it('returns null without writes when score is below 60%', async () => {
    const res = await resolveQuizCertificateFromSubmit({
      serverResult: { score: 5, total: 10 },
      userId: 'u1',
      studentName: 'Fatima',
      quizCategory: 'Fiqh',
    });

    expect(addDoc).not.toHaveBeenCalled();
    expect(res.cert).toBeNull();
  });

  it('does not leak MSLB Arabic fallback for non-MSLB madrasas when institutionArabic is blank', async () => {
    const res = await resolveQuizCertificateFromSubmit({
      serverResult: {
        score: 9,
        total: 10,
        certificateId: 'cert_quiz_u2_Fiqh_1700000001',
      },
      userId: 'u2',
      studentName: 'Amina',
      quizCategory: 'Fiqh',
      options: {
        organizationId: 'darul-ilm',
        institutionName: 'Darul Ilm Academy',
        institutionArabic: '',
      },
    });

    expect(res.cert?.institutionName).toBe('Darul Ilm Academy');
    expect(res.cert?.institutionArabic).toBe('');
  });
});
