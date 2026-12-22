import type { RefObject } from 'react';
import { Chip, ChipGroup } from '../../components/Chip';
import { LabelLine } from '../../components/Screen';
import { recentSearchesOf } from '../../lib/prefs/prefs';
import { usePrefs } from '../../lib/prefs/react';
import { useSearch } from '../../lib/searchState';
import { toUpperTr } from '../../lib/turkish';
import { strings } from '../../strings';

interface RecentSearchesProps {
  // Dokunulan düğme kaybolur; odak arama kutusuna geçer.
  inputRef: RefObject<HTMLInputElement | null>;
}

// Son aramalar, en yenisi başta. Dokunmak yalnızca kutuya yazar, listeyi değiştirmez. Ayarlar okunmadan ve kayıt
// yokken çizilmez.
export function RecentSearches({ inputRef }: RecentSearchesProps) {
  const { prefs, clearRecentSearches } = usePrefs();
  const { setQuery } = useSearch();
  const searches = recentSearchesOf(prefs);
  if (searches.length === 0) {
    return null;
  }
  const { recentLabel, clearRecent } = strings.search;
  return (
    <section className="px-margin pt-5">
      <div className="flex flex-wrap items-center justify-between gap-x-inline">
        <LabelLine>{toUpperTr(recentLabel)}</LabelLine>
        <button
          type="button"
          onClick={() => {
            void clearRecentSearches();
            inputRef.current?.focus();
          }}
          className="min-h-touch-min font-sans text-body font-semibold text-accent"
        >
          {clearRecent}
        </button>
      </div>
      <ChipGroup label={recentLabel}>
        {searches.map((text) => (
          <Chip
            key={text}
            onClick={() => {
              setQuery(text);
              inputRef.current?.focus();
            }}
            // Uzun arama kesilmez, çipin içinde alt satıra geçer.
            className="max-w-full text-left wrap-anywhere"
          >
            {text}
          </Chip>
        ))}
      </ChipGroup>
    </section>
  );
}
