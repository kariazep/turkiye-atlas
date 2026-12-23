import type { CardContent } from '../../lib/share/cardContent';
import { shareFileName, slug } from '../../lib/share/fileName';
import type { ShareFile } from '../../lib/share/shareFile';
import { useShare } from '../../lib/share/useShare';
import { strings } from '../../strings';
import { PRIMARY_BUTTON } from '../itinerary/buttonClasses';

// Bütün defterin kartı her gün değişebilir: adında günü de yazar. Yılın ve gezinin adı kartın başlığıdır.
function cardFile({ kind, title }: CardContent, bytes: Uint8Array, today: string): ShareFile {
  return {
    name: shareFileName(slug(kind === 'map' ? `${title} ${today}` : title, 'gezi'), 'png'),
    content: { kind: 'binary', bytes, mimeType: 'image/png' },
    title: strings.share.title(title),
    dialogTitle: strings.share.cardDialogTitle,
  };
}

// "Paylaş" ve sonucu. bytes: önizlenen görsel; null ise hazırlanıyor, düğme etkin değildir.
export function SharePanel({ content, bytes, today }: { content: CardContent; bytes: Uint8Array | null; today: string }) {
  const { working, status, share } = useShare();
  const inactive = working || bytes === null;
  return (
    <>
      {/* disabled yazılmaz: disabled öğe, üstündeki odağı düşürürdü. */}
      <button
        type="button"
        aria-disabled={inactive || undefined}
        onClick={() => {
          if (bytes) {
            void share(() => cardFile(content, bytes, today));
          }
        }}
        className={`${PRIMARY_BUTTON} ${inactive ? 'opacity-50' : ''}`.trim()}
      >
        {strings.card.share}
      </button>
      <p role="status" aria-live="polite" className={`font-sans text-body ${status?.tone === 'error' ? 'text-accent' : 'text-ink'}`}>
        {status?.text}
      </p>
    </>
  );
}
