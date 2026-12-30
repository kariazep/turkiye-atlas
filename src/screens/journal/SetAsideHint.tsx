// Defterim'deki kalıcı ipucu: okunamadığı için ayrılan dosya "Eski kopyalar"da duruyorsa söyler. Açılış uyarısı yalnız
// o açılışta vardır. Yalnızca ipucu gerekebilecekken çizilir: kopya listesi ancak o zaman okunur.
import { CopiesNotice } from '../../components/JournalNotice';
import { useJournal } from '../../lib/journal/react';
import { strings } from '../../strings';
import { useLoaded } from '../copies/useLoaded';

export function SetAsideHint() {
  const { listCopies } = useJournal();
  const [copies] = useLoaded(listCopies, true);
  // Yüklenirken ve liste okunamazsa hiçbir şey çizilmez.
  if (copies.status !== 'ready' || !copies.value.some((copy) => copy.kind === 'corrupt')) {
    return null;
  }
  return <CopiesNotice text={strings.journal.setAsideHint} />;
}
