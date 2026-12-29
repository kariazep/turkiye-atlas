import { useRef, useState } from 'react';
import { useJournal } from '../lib/journal/react';
import { focusMain } from '../lib/overlay';
import { strings } from '../strings';
import { SECONDARY_BUTTON } from './buttonClasses';
import { Status, type StatusLine } from './Status';

const BOX = 'mx-margin mb-5 border border-divider p-3 print:hidden';
const TEXT = 'font-sans text-body text-ink';

// Defter dosyasının açılışta sorun çıkardığını söyleyen çerçeveli metin; sorun yoksa çizilmez. Kâğıda basılmaz.
// textId: başka bir öğe metni açıklaması (aria-describedby) olarak gösterecekse yalnızca metne konan kimlik.
export function JournalNotice({ textId }: { textId?: string }) {
  const { notice } = useJournal();
  if (!notice) {
    return null;
  }
  return notice === 'load-failed' ? (
    <LoadFailed textId={textId} />
  ) : (
    <p id={textId} className={`${BOX} ${TEXT}`}>
      {strings.journal.notices[notice]}
    </p>
  );
}

// Dosya okunamadı: uyarının altında yeniden okuma düğmesi ve sonuçsuz kalan denemenin durum satırı.
function LoadFailed({ textId }: { textId?: string }) {
  const { retryLoad } = useJournal();
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState<StatusLine>(null);
  const button = useRef<HTMLButtonElement>(null);

  async function retry() {
    setWorking(true);
    // Boşaltılmazsa aynı sonuç ikinci kez duyurulmaz.
    setStatus(null);
    const isRead = await retryLoad();
    setWorking(false);
    if (!isRead) {
      setStatus({ text: strings.journal.retryLoadFailed, tone: 'error' });
    } else if (document.activeElement === document.body || document.activeElement === button.current) {
      // Uyarı düğmesiyle birlikte kalkar; odak boşa düşmesin.
      focusMain();
    }
  }

  return (
    <div className={`${BOX} flex flex-col`}>
      <p id={textId} className={TEXT}>
        {strings.journal.notices['load-failed']}
      </p>
      {/* Okuma sürerken disabled yazılmaz: disabled öğe, üstündeki odağı düşürürdü. */}
      <button
        ref={button}
        type="button"
        aria-disabled={working || undefined}
        onClick={() => void retry()}
        className={`${SECONDARY_BUTTON} mt-inline ${working ? 'opacity-50' : ''}`.trim()}
      >
        {strings.journal.retryLoad}
      </button>
      {/* Aralık kutunun gap'iyle verilmez: boş satır da aralık alır, düğmenin altında fazladan boşluk kalırdı. Canlı
          bölge boşken de durur. */}
      <div className={status ? 'mt-inline' : undefined}>
        <Status line={status} />
      </div>
    </div>
  );
}
