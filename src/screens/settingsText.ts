// Ayarlar ekranının durum metinleri (saf işlevler; ekran testleri ve birim testleri aynı yolu kullanır).
import type { BackupError } from '../lib/backup/backup';
import { BackupExportError, type ExportOutcome } from '../lib/backup/exporter';
import { JournalReplaceError, type ReplaceOutcome } from '../lib/journal/controller';
import { strings } from '../strings';

// Yedek alma sonucu: paylaşım iptal edildiyse metin yok (sessiz kalınır).
export function backupOutcomeMessage(outcome: ExportOutcome): string | null {
  switch (outcome) {
    case 'shared':
      return strings.settings.backupShared;
    case 'downloaded':
      return strings.settings.backupDownloaded;
    case 'cancelled':
      return null;
  }
}

// Yedek verilemediyse: dosya mı hazırlanamadı, hazır dosya mı paylaşma menüsüne verilemedi.
export function backupFailureMessage(error: unknown): string {
  return error instanceof BackupExportError && error.stage === 'menu' ? strings.share.menuFailed : strings.settings.backupFailed;
}

// Geçersiz yedek: neden ve "Hiçbir şey değişmedi."
export function restoreErrorMessage(error: BackupError): string {
  return `${strings.settings.restoreErrors[error]} ${strings.settings.restoreRejected}`;
}

export function restoreOutcomeMessage(outcome: ReplaceOutcome, count: number): string {
  return outcome === 'saved' ? strings.settings.restored(count) : strings.settings.restoredUnsaved(count);
}

// Onaydan sonra defter değiştirilemediyse.
export function restoreFailureMessage(error: unknown): string {
  if (error instanceof JournalReplaceError && error.kind === 'blocked') {
    return strings.settings.restoreBlocked;
  }
  return strings.settings.copyFailed;
}
