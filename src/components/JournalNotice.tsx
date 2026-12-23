import { useJournal } from '../lib/journal/react';
import { strings } from '../strings';

// Defter dosyasının açılışta sorun çıkardığını söyleyen çerçeveli metin; sorun yoksa çizilmez.
export function JournalNotice() {
  const { notice } = useJournal();
  return notice ? (
    <p className="mx-margin mb-5 border border-divider p-3 font-sans text-body text-ink">{strings.journal.notices[notice]}</p>
  ) : null;
}
