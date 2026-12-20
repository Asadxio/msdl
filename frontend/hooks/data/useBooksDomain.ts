import { useCallback, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { normalizeFirebaseError, withTimeout } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { DEFAULT_ORGANIZATION_ID, getActiveOrganizationIdSync } from '@/lib/tenantContext';
import type { Book } from '@/context/DataContext';

export interface UseBooksDomainParams {
  effectiveOrgId: string;
  isUserAdmin: boolean;
}

export function useBooksDomain({ effectiveOrgId, isUserAdmin }: UseBooksDomainParams) {
  const [books, setBooks] = useState<Book[]>([]);
  const [booksLoading, setBooksLoading] = useState(true);

  const fetchBooks = useCallback(
    async (orgId?: string): Promise<boolean> => {
      setBooksLoading(true);
      try {
        const targetOrgId = (
          orgId ||
          effectiveOrgId ||
          getActiveOrganizationIdSync() ||
          DEFAULT_ORGANIZATION_ID
        ).trim();
        const booksSnap = await withTimeout(
          getDocs(
            query(collection(db, 'library'), where('organization_id', '==', targetOrgId), limit(500)),
          ),
        );
        const booksData: Book[] = [];
        booksSnap.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.deleted) return;
          const itemOrg = data.organization_id || DEFAULT_ORGANIZATION_ID;

          if (targetOrgId === DEFAULT_ORGANIZATION_ID) {
            if (data.organization_id && data.organization_id !== DEFAULT_ORGANIZATION_ID) {
              return;
            }
          } else if (itemOrg !== targetOrgId) {
            return;
          }

          booksData.push({
            id: docSnap.id,
            title: data.title || '',
            description: data.description || '',
            file_url: data.file_url || data.pdf_url || data.pdfUrl || '',
            pdf_url: data.file_url || data.pdf_url || data.pdfUrl || '',
            category: data.category || '',
            category_id: data.category_id || '',
            organization_id: itemOrg,
            institution_name: data.institution_name,
          });
        });
        setBooks(booksData);
        return true;
      } catch (err: unknown) {
        logger.warn('Failed to fetch books:', normalizeFirebaseError(err, 'Failed to fetch books'));
        setBooks([]);
        return false;
      } finally {
        setBooksLoading(false);
      }
    },
    [effectiveOrgId],
  );

  const addBook = useCallback(
    async (
      title: string,
      file_url: string,
      category: string,
      category_id?: string,
      description?: string,
      organization_id?: string,
    ): Promise<boolean> => {
      if (!isUserAdmin) {
        logger.warn('Unauthorized: only admin can add books');
        return false;
      }
      if (!title.trim() || !file_url.trim() || !category.trim()) {
        logger.warn('Invalid book payload: missing required fields');
        return false;
      }
      try {
        const activeOrgId =
          organization_id || getActiveOrganizationIdSync() || DEFAULT_ORGANIZATION_ID;
        await withTimeout(
          addDoc(collection(db, 'library'), {
            title: title.trim(),
            description: String(description || '').trim(),
            file_url: file_url.trim(),
            pdf_url: file_url.trim(),
            category: category.trim(),
            category_id: category_id || '',
            organization_id: activeOrgId,
            created_at: serverTimestamp(),
          }),
        );
        await fetchBooks(activeOrgId);
        return true;
      } catch (err: any) {
        logger.warn('Failed to add book:', normalizeFirebaseError(err, 'Failed to add book'));
        return false;
      }
    },
    [isUserAdmin, fetchBooks],
  );

  const deleteBook = useCallback(
    async (bookId: string): Promise<boolean> => {
      if (!isUserAdmin) {
        logger.warn('Unauthorized: only admin can delete books');
        return false;
      }
      try {
        await withTimeout(
          updateDoc(doc(db, 'library', bookId), {
            deleted: true,
            deleted_at: serverTimestamp(),
          }),
        );
        await fetchBooks();
        return true;
      } catch (err: any) {
        logger.warn('Failed to delete book:', normalizeFirebaseError(err, 'Failed to delete book'));
        return false;
      }
    },
    [isUserAdmin, fetchBooks],
  );

  const resetBooks = useCallback(() => setBooks([]), []);

  return {
    books,
    booksLoading,
    fetchBooks,
    addBook,
    deleteBook,
    resetBooks,
  };
}
