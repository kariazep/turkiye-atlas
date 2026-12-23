import { bookTitle } from '../../lib/book/title';
import { useReadableJournal } from '../../lib/journal/react';
import type { BookRoute } from '../../lib/route';
import { BookTitle } from './BookTitle';

// Adresteki kitabın başlığı. Kitabın kodu yüklenirken de görünür (App.tsx).
export function BookHeading({ route }: { route: BookRoute }) {
  return <BookTitle {...bookTitle(route, useReadableJournal())} />;
}
