import { useRef, useState } from 'react';
import { useJournal } from '../lib/journal/react';
import { Link } from '../lib/navigation';
import { focusMain } from '../lib/overlay';
import { COPIES_ROUTE } from '../lib/route';
import { strings } from '../strings';
import { SECONDARY_BUTTON } from './buttonClasses';
import { Status, type StatusLine } from './Status';

const BOX = 'mx-margin mb-5 border border-divider p-3 print:hidden';
const TEXT = 'font-sans text-body text-ink';

// Defter dosyasının açılışta sorun çıkardığını söyleyen çerçeveli metin; sorun yoksa çizilmez. Kâğıda basılmaz.
// textId: başka bir öğe metni açıklaması (aria-describedby) olarak gösterecekse yalnızca metne konan kimlik.
// seriousOnly: sağlam kopyanın yüklendiğini söyleyen ('from-new', 'from-previous') uyarılar çizilmez.
export function JournalNotice({ textId, seriousOnly = false }: { textId?: string; seriousOnly?: boolean }) {
  const { notice } = useJournal();
  if (!notice || (seriousOnly && (notice === 'from-new' || notice === 'from-previous'))) {
    return null;
  }
  if (notice === 'load-failed') {
    return <LoadFailed textId={textId} />;
  }
  return notice === 'corrupt-set-aside' ? (
    <CopiesNotice text={strings.journal.notices[notice]} textId={textId} />
  ) : (
    <p id={textId} className={`${BOX} ${TEXT}`}>
      {strings.journal.notices[notice]}
    </p>
  );
}

// Uyarı kutusu ve altında "Eski kopyalar" ekranına giden bağlantı.
export function CopiesNotice({ text, textId }: { text: string; textId?: string }) {
  return (
    <div className={`${BOX} flex flex-col`}>
      <p id={textId} className={TEXT}>
        {text}
      </p>
      <Link
        to={COPIES_ROUTE}
        className="mt-inline inline-flex min-h-touch-min min-w-touch-min items-center self-start font-sans text-body font-semibold text-accent"
      >
        {strings.copies.title}
      </Link>
    </div>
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
