import { maskUid, redactSensitiveText, sanitizeLogMeta } from './logSanitizer';

describe('Section 8 PII & Secret Log Redaction', () => {
  it('redacts emails, phone numbers, JWTs, API keys, and Storage bearer tokens', () => {
    expect(redactSensitiveText('User sumraftm@gmail.com signed in')).toBe('User [REDACTED_EMAIL] signed in');
    expect(redactSensitiveText('Contact +91 98765 43210 asap')).toBe('Contact [REDACTED_PHONE] asap');
    expect(redactSensitiveText('Auth Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.sigtokenvalue123')).not.toContain('eyJhbGci');
    expect(redactSensitiveText('Key AIzaSyDFk_Cc6yEIROJ60vq0VtyFx0qd4YUeqxQ leaked')).toBe('Key [REDACTED_API_KEY] leaked');
    expect(
      redactSensitiveText('https://firebasestorage.googleapis.com/v0/b/x/o/a.m4a?alt=media&token=secret-uuid-1234')
    ).toBe('https://firebasestorage.googleapis.com/v0/b/x/o/a.m4a?alt=media&token=[REDACTED_TOKEN]');
  });

  it('masks sensitive keys and UIDs in structured log metadata in production', () => {
    const input = {
      uid: 'abcdef1234567890',
      email: 'student@madrasa.edu',
      phone: '+919988776655',
      transaction_ref: 'UTR123456789',
      downloadUrl: 'https://firebasestorage.googleapis.com/o/file?token=abc',
      nested: {
        token: 'secret-token',
        safeField: 'tajweed-101',
      },
    };

    const sanitized = sanitizeLogMeta(input, { isProduction: true }) as Record<string, any>;
    expect(sanitized.uid).toBe(maskUid('abcdef1234567890'));
    expect(sanitized.uid).not.toBe('abcdef1234567890');
    expect(sanitized.email).toBe('[REDACTED]');
    expect(sanitized.phone).toBe('[REDACTED]');
    expect(sanitized.transaction_ref).toBe('[REDACTED]');
    expect(sanitized.downloadUrl).toBe('[REDACTED]');
    expect(sanitized.nested.token).toBe('[REDACTED]');
    expect(sanitized.nested.safeField).toBe('tajweed-101');
  });

  it('preserves Error code and name while redacting PII from Error message', () => {
    const err = Object.assign(new Error('Failed for alice@domain.org on +919876543210'), {
      code: 'permission-denied',
    });
    const sanitized = sanitizeLogMeta(err, { isProduction: true }) as Record<string, any>;
    expect(sanitized.name).toBe('Error');
    expect(sanitized.code).toBe('permission-denied');
    expect(sanitized.message).toBe('Failed for [REDACTED_EMAIL] on [REDACTED_PHONE]');
  });
});
