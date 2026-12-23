import { useEditableJournal } from '../lib/journal/react';
import { Link } from '../lib/navigation';
import { useOwnDrafts, type OwnPrefill } from '../lib/ownDrafts';
import { OWN_NEW_ROUTE } from '../lib/route';

// Listenin sonundaki "Kendi yerini ekle" bağlantısı: yeni yer formunu verilen değerlerle açar (adrese yazılmaz). Kaydetme
// kapalıyken çizilmez.
export function AddOwnLink({ text, prefill }: { text: string; prefill: OwnPrefill }) {
  const { startNew } = useOwnDrafts();
  return useEditableJournal() ? (
    <div className="px-margin pt-4 pb-margin">
      <Link
        to={OWN_NEW_ROUTE}
        onOpen={() => startNew(prefill)}
        className="inline-flex min-h-touch min-w-touch-min items-center font-sans text-body font-semibold text-accent active:bg-paper-alt"
      >
        {text}
      </Link>
    </div>
  ) : null;
}
