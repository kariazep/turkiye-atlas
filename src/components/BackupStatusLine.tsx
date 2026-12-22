import { useMemo } from 'react';
import type { Journal } from '../lib/journal/model';
import { Link } from '../lib/navigation';
import { backupStatus, type Prefs } from '../lib/prefs/prefs';
import { SETTINGS_ROUTE } from '../lib/route';
import { formatDateTr } from '../lib/turkish';
import { strings } from '../strings';

// Değişmiş defterin yedeği bu kadar gün eskiyse satır öne çıkar.
const OVERDUE_DAYS = 30;

interface BackupStatusLineProps {
  // null: ayarlar henüz okunmadı; satır çizilmez.
  prefs: Prefs | null;
  journal: Journal;
  // Yerel bugün (todayIso).
  today: string;
  // Gecikmiş yedekte Ayarlar'a götüren "Yedek al" bağlantısı; Ayarlar'da düğme zaten üstünde olduğu için yok. Defter
  // boşsa hiç çizilmez: Ayarlar'daki düğme o durumda pasiftir.
  withLink: boolean;
}

// Son yedek satırı. "Yedek güvende" demez: dosyanın paylaşım sayfasından sonra nereye kaydedildiği bilinemez.
export function BackupStatusLine({ prefs, journal, today, withLink }: BackupStatusLineProps) {
  // Özet bütün defteri dolaşır; yalnızca girdiler değişince hesaplanır.
  const status = useMemo(() => (prefs ? backupStatus(prefs, journal, today) : null), [prefs, journal, today]);
  const empty = Object.keys(journal.entries).length === 0;
  if (!status || (status.kind === 'never' && empty)) {
    return null;
  }
  const overdue = status.kind === 'changed' && status.days >= OVERDUE_DAYS;
  const texts = strings.settings.lastBackup;
  const text =
    status.kind === 'changed'
      ? texts.changed(status.days)
      : prefs?.backup
        ? texts.same(formatDateTr(prefs.backup.on))
        : texts.never;
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <p className={`font-sans text-meta ${overdue ? 'text-accent' : 'text-ink-muted'}`}>{text}</p>
      {overdue && withLink && !empty ? (
        <Link
          to={SETTINGS_ROUTE}
          className="inline-flex min-h-touch-min min-w-touch-min items-center font-sans text-meta font-semibold text-accent underline"
        >
          {strings.settings.backup}
        </Link>
      ) : null}
    </div>
  );
}
