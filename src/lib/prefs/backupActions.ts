// Yedek alma ve geri yüklemenin son yedek kaydıyla birleştiği yer. Kayıt beklenmez: ayar dosyası yavaş ya da
// yazılamaz olsa da yedeğin ve geri yüklemenin sonucu değişmez.
import { exportBackup, type BackupExporterDeps, type ExportOutcome, type ShareTexts } from '../backup/exporter';
import type { ReplaceOutcome } from '../journal/controller';
import type { Journal } from '../journal/model';
import type { PrefsController } from './controller';

type RecordBackup = PrefsController['recordBackup'];

// Yedek dışarı verildiyse yazılır; paylaşım iptal edilirse ya da yedek hazırlanamazsa yazılmaz.
export async function takeBackup(
  journal: Journal,
  today: string,
  texts: ShareTexts,
  deps: BackupExporterDeps,
  recordBackup: RecordBackup,
): Promise<ExportOutcome> {
  const outcome = await exportBackup(journal, today, texts, deps);
  if (outcome !== 'cancelled') {
    void recordBackup(journal, today);
  }
  return outcome;
}

// Yüklenen defter dosyaya kaydedildiyse yazılır: defter o an yedekle aynıdır.
export async function restoreAndRecord(
  next: Journal,
  today: string,
  replaceJournal: (next: Journal) => Promise<ReplaceOutcome>,
  recordBackup: RecordBackup,
): Promise<ReplaceOutcome> {
  const outcome = await replaceJournal(next);
  if (outcome === 'saved') {
    void recordBackup(next, today);
  }
  return outcome;
}
