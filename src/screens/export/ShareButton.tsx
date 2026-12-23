import { useId } from 'react';
import type { ShareFile } from '../../lib/share/shareFile';
import { useShare } from '../../lib/share/useShare';
import { PRIMARY_BUTTON } from '../itinerary/buttonClasses';

interface ShareButtonProps {
  label: string;
  // Dosyada ne olduğunu, boşsa neden boş olduğunu söyleyen satır.
  summary: string;
  // Paylaşılacak bir şey yok.
  disabled?: boolean;
  // Dosyayı düğmeye basılınca, ekranda o an görünen seçimle üretir.
  prepare: () => ShareFile;
}

// Bölümün sonu: dosyanın özeti, onu paylaşan düğme ve sonucu.
export function ShareButton({ label, summary, disabled = false, prepare }: ShareButtonProps) {
  const summaryId = useId();
  const { working, status, share } = useShare();
  return (
    <div className="flex flex-col gap-3 px-margin pt-3">
      <p id={summaryId} className="font-sans text-meta text-ink-muted">
        {summary}
      </p>
      {/* İş sürerken disabled yazılmaz: disabled öğe, üstündeki odağı düşürürdü. */}
      <button
        type="button"
        disabled={disabled}
        aria-disabled={working || undefined}
        aria-describedby={summaryId}
        onClick={() => void share(prepare)}
        className={`${PRIMARY_BUTTON} ${disabled || working ? 'opacity-50' : ''}`.trim()}
      >
        {label}
      </button>
      <p role="status" aria-live="polite" className={`font-sans text-body ${status?.tone === 'error' ? 'text-accent' : 'text-ink'}`}>
        {status?.text ?? ''}
      </p>
    </div>
  );
}
