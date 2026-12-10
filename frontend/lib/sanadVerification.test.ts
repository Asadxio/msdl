import {
  getSanadVerificationUrl,
  getSanadQrCodeUrl,
  verifySanadById,
} from './sanadVerification';
import { doc, getDoc } from 'firebase/firestore';

// Mock Firestore
jest.mock('firebase/firestore', () => {
  const actual = jest.requireActual('firebase/firestore');
  return {
    ...actual,
    collection: jest.fn(),
    doc: jest.fn((...args: any[]) => {
      const col = args[1] || 'certificate_verifications';
      const docId = args[args.length - 1] || 'test_cert_id';
      return { id: docId, path: `${col}/${docId}` };
    }),
    getDoc: jest.fn((docRef: any) => {
      if (docRef.path === 'certificate_verifications/MSLB-VALID-123') {
        return Promise.resolve({
          exists: () => true,
          data: () => ({
            certificateId: 'MSLB-VALID-123',
            studentNameMasked: 'Fatima (محفوظ)',
            courseTitle: 'Fiqh & Hadith Course',
            completionDate: '2026-09-02',
            hijriDate: '1448 AH',
            gradeLabel: 'ممتاز (Distinction)',
            institution: 'Madrasatu-s-Salikat Lil Banat',
            status: 'issued',
          }),
        });
      }
      if (docRef.path === 'certificate_verifications/CERT-MINIMAL-NO-DEFAULTS') {
        return Promise.resolve({
          exists: () => true,
          data: () => ({
            certificateId: 'CERT-MINIMAL-NO-DEFAULTS',
            studentNameMasked: 'Ayesha (محفوظ)',
            courseTitle: 'Quiz: Tajweed',
            status: 'issued',
          }),
        });
      }
      if (docRef.path === 'certificate_verifications/CERT-REVOKED-01') {
        return Promise.resolve({
          exists: () => true,
          data: () => ({
            certificateId: 'CERT-REVOKED-01',
            studentNameMasked: 'Test (محفوظ)',
            courseTitle: 'Quiz: Fiqh',
            status: 'revoked',
          }),
        });
      }
      return Promise.resolve({ exists: () => false });
    }),
  };
});

describe('Sanad Verification & QR Code Module', () => {
  it('generates accurate verification URLs', () => {
    const url = getSanadVerificationUrl('MSLB-CERT-786');
    expect(url).toBe('https://suffah.nooreharam.com/verify-sanad.html?id=MSLB-CERT-786');
  });

  it('generates offline deterministic QR code SVG data URI with official styling', () => {
    const qrUrl = getSanadQrCodeUrl('MSLB-CERT-786');
    expect(qrUrl.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    expect(decodeURIComponent(qrUrl)).toContain('<svg');
    expect(decodeURIComponent(qrUrl)).toContain('#005F46');
  });

  it('verifies an authentic Sanad document from certificate_verifications', async () => {
    const result = await verifySanadById('MSLB-VALID-123');
    expect(doc).toHaveBeenCalledWith(expect.anything(), 'certificate_verifications', 'MSLB-VALID-123');
    expect(getDoc).toHaveBeenCalled();
    expect(result).not.toBeNull();
    expect(result?.verified).toBe(true);
    expect(result?.studentName).toBe('Fatima (محفوظ)');
    expect(result?.courseName).toBe('Fiqh & Hadith Course');
    expect(result?.gradeLabel).toContain('ممتاز');
    expect(result?.scorePercentage).toBeUndefined();
  });

  it('does not invent fake defaults when optional fields are missing', async () => {
    const result = await verifySanadById('CERT-MINIMAL-NO-DEFAULTS');
    expect(result).not.toBeNull();
    expect(result?.completionDate).toBe('');
    expect(result?.hijriDate).toBeUndefined();
    expect(result?.gradeLabel).toBeUndefined();
    expect(result?.scorePercentage).toBeUndefined();
    expect(result?.issuingAuthority).toBe('');
  });

  it('returns null for revoked verification records', async () => {
    const result = await verifySanadById('CERT-REVOKED-01');
    expect(result).toBeNull();
  });

  it('gracefully returns null for fabricated/invalid certificate IDs', async () => {
    const result = await verifySanadById('INVALID-FAKE-ID');
    expect(result).toBeNull();
  });

  it('returns null for empty or too short IDs', async () => {
    const result = await verifySanadById('a');
    expect(result).toBeNull();
  });
});
