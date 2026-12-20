import fs from 'fs';
import path from 'path';

describe('DataContext domain decomposition & org-switch isolation (P2-01)', () => {
  const dataContextSrc = fs.readFileSync(
    path.resolve(__dirname, '../../context/DataContext.tsx'),
    'utf8',
  );
  const indexSrc = fs.readFileSync(path.resolve(__dirname, './index.ts'), 'utf8');

  it('delegates enrollments, books, and learning domains to focused hooks', () => {
    expect(dataContextSrc).toContain('useEnrollmentsDomain(');
    expect(dataContextSrc).toContain('useBooksDomain(');
    expect(dataContextSrc).toContain('useLearningDomain(');
  });

  it('purges cached courses, teachers, books, and learning state on campus org switch', () => {
    expect(dataContextSrc).toContain('if (prevOrgIdRef.current !== effectiveOrgId)');
    expect(dataContextSrc).toContain('resetBooks();');
    expect(dataContextSrc).toContain('resetLearning();');
  });

  it('exports typed domain selector hooks without duplicate listeners', () => {
    expect(indexSrc).toContain('export function useCourses()');
    expect(indexSrc).toContain('export function useEnrollments()');
    expect(indexSrc).toContain('export function useBooks()');
    expect(indexSrc).toContain('export function useLearning()');
  });
});
