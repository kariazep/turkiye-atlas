// Geri yüklemenin onay paneli: yedek dosyası (Ayarlar) ve saklanan kopya (Eski kopyalar) aynı paneli kullanır.
import type { RestorePanelInputs } from '../../lib/backup/backup';
import { JOURNAL_SCHEMA_VERSION } from '../../lib/journal/model';
import { formatDateTr } from '../../lib/turkish';
import { strings } from '../../strings';
import { PRIMARY_BUTTON, TEXT_BUTTON } from '../../components/buttonClasses';

const BODY = 'font-sans text-body text-ink';
const BODY_MUTED = 'font-sans text-body text-ink-muted';

// Panelin metinleri; verilmezse Ayarlar'ın "yedek" diyenleri.
export interface RestorePanelTexts {
  confirmTitle: string;
  confirmSummary: (records: number, visits: number, wishes: number, latestDate: string | null) => string;
  confirmBody: (current: number, backup: number) => string;
  confirmGoals: string;
  confirmSections: (withOwn: boolean) => string;
  confirmOldFormat: string;
  confirmFutureDates: (records: number, latestDate: string) => string;
  confirmSafety: string;
  confirm: string;
  cancel: string;
  restoreWorking: string;
}

// Onay paneli: yedekte ne var, ne değişecek; eski biçimli yedekte çevrileceği, ileri tarihli kayıt varsa uyarısı da
// yazar. Onaylanmadan hiçbir şey değişmez.
export function RestoreConfirmPanel({
  backup,
  sourceVersion,
  currentCount,
  replacesGoals,
  replacesSections,
  replacesOwn,
  future,
  working,
  disabled = false,
  onConfirm,
  onCancel,
  text = strings.settings,
  headingLevel = 2,
}: RestorePanelInputs & {
  working: boolean;
  // Başka bir iş sürerken düğmeler pasif.
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  text?: RestorePanelTexts;
  // Başlık, panelin durduğu yere göre.
  headingLevel?: 2 | 3;
}) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section aria-label={text.confirmTitle} className="mt-2 flex flex-col gap-3 border border-divider p-4">
      <Heading className="font-serif text-item font-semibold text-ink">{text.confirmTitle}</Heading>
      <p className={BODY}>
        {text.confirmSummary(
          backup.records,
          backup.visits,
          backup.wishes,
          backup.latestDate === null ? null : formatDateTr(backup.latestDate),
        )}
      </p>
      <p className={BODY}>{text.confirmBody(currentCount, backup.records)}</p>
      {replacesGoals ? <p className={BODY}>{text.confirmGoals}</p> : null}
      {replacesSections ? <p className={BODY}>{text.confirmSections(replacesOwn)}</p> : null}
      {sourceVersion < JOURNAL_SCHEMA_VERSION ? <p className={BODY}>{text.confirmOldFormat}</p> : null}
      {future && future.records > 0 ? <p className={BODY}>{text.confirmFutureDates(future.records, formatDateTr(future.latestDate))}</p> : null}
      <p className={BODY_MUTED}>{text.confirmSafety}</p>
      <div className="flex items-center gap-6">
        <button type="button" disabled={working || disabled} onClick={onConfirm} className={`flex-1 ${PRIMARY_BUTTON}`}>
          {working ? text.restoreWorking : text.confirm}
        </button>
        <button type="button" disabled={working || disabled} onClick={onCancel} className={TEXT_BUTTON}>
          {text.cancel}
        </button>
      </div>
    </section>
  );
}
