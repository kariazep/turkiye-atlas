import type { RefObject } from 'react';
import { strings } from '../../strings';
import { RecentSearches } from './RecentSearches';

interface SearchIdleProps {
  // Dokununca kaybolan düğmeler odağı bunlara verir.
  inputRef: RefObject<HTMLInputElement | null>;
  filtersButtonRef: RefObject<HTMLButtonElement | null>;
}

// Yazmadan önce: sorgu boş ve hiç süzgeç yokken sonuçların yerinde.
export function SearchIdle({ inputRef }: SearchIdleProps) {
  return (
    <>
      <p className="px-margin pt-1 font-sans text-body text-ink-muted">{strings.search.hint}</p>
      <RecentSearches inputRef={inputRef} />
    </>
  );
}
