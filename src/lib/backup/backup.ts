// Yedek dosyası: saf işlevler (dosya adı, katı doğrulama, özet).
// Yedek, kayıt dosyasının (defter.json) birebir aynısıdır: serializeJournal çıktısı, düz JSON; hedefler ve damga
// eşiği de içindedir. Eski biçimli (sürüm 1 ve 2) yedek de kabul edilir ve çevrilir. Geri yüklemede doğrulama
// parseJournalFile'dan da katıdır: ileri tarihli ziyaret ya da istek de reddedilir ve en küçük uyumsuzlukta dosyanın
// tamamı geri çevrilir; hiçbir kayıt sessizce atlanmaz.
import {
  hasGoalsOrStamp,
  parseJournalFile,
  serializeJournal,
  type Journal,
  type JournalSourceVersion,
  type ParsedJournalFile,
} from '../journal/model';
import { JournalFormatError, type JournalFormatErrorCode } from '../journal/parsing';

// Bu boyutun üstündeki dosya okunmadan reddedilir (bayt). Uzun notlu, çok ziyaretli defterin yedeği de sığmalıdır:
// alınan yedeğin geri yüklenememesi kabul edilmez.
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

export const BACKUP_MIME_TYPE = 'application/json';

// Geri yüklemenin ret nedenleri; her birinin kullanıcıya görünen metni strings.ts'tedir.
// invalid-mark: kayıt yapısı geçersiz; invalid-field: puan, kiminle, nerede, tekrar ya da ziyaret sayısı geçersiz;
// invalid-goals: hedefler ya da damga eşiği geçersiz.
export type BackupError =
  | 'too-large'
  | 'read-failed'
  | 'not-backup'
  | 'future-date'
  | Exclude<JournalFormatErrorCode, 'not-journal'>;

// sourceVersion: yedeğin yazıldığı biçim; bugünküden küçükse defter çevrilmiştir.
export type BackupParseResult =
  | { ok: true; journal: Journal; sourceVersion: JournalSourceVersion }
  | { ok: false; error: BackupError };

// "turkiye-atlasi-yedek-2026-12-14.json"; today yerel takvim günüdür (todayIso).
export function backupFileName(today: string): string {
  return `turkiye-atlasi-yedek-${today}.json`;
}

// Yedek dosyasının içeriği: kayıt dosyasıyla birebir aynı metin.
export function backupText(journal: Journal): string {
  return serializeJournal(journal);
}

const fail = (error: BackupError): BackupParseResult => ({ ok: false, error });

// Defterdeki bütün tarihler: ziyaretler ve istekler. Tarihi bilinmeyen ziyaret atlanır.
function allDates(journal: Journal): string[] {
  return Object.values(journal.entries).flatMap(({ wish, visits = [] }) => [
    ...(wish === undefined ? [] : [wish]),
    ...visits.flatMap((visit) => visit.date ?? []),
  ]);
}

// Yedek metnini katı biçimde doğrular. today: yerel bugün (YYYY-AA-GG); bundan sonraki tarih geçersizdir.
// Atlasta (henüz) bulunmayan kayıt kimlikleri geçerlidir: yedek, sonraki sürümlerin içeriğine ait olabilir.
export function parseBackup(text: string, today: string): BackupParseResult {
  let parsed: ParsedJournalFile;
  try {
    parsed = parseJournalFile(text);
  } catch (error) {
    if (error instanceof JournalFormatError) {
      return fail(error.code === 'not-journal' ? 'not-backup' : error.code);
    }
    throw error;
  }
  // ISO biçiminde metin karşılaştırması tarih sırasıyla aynıdır.
  if (allDates(parsed.journal).some((date) => date > today)) {
    return fail('future-date');
  }
  return { ok: true, ...parsed };
}

export interface BackupSummary {
  // Dosyadaki bütün kayıtlar (atlasta bulunmayanlar dahil): geri yükleme hepsini değiştirir.
  records: number;
  visits: number;
  wishes: number;
  // En son ziyaret ya da istek tarihi (YYYY-AA-GG); tarihli kayıt yoksa null.
  latestDate: string | null;
}

export function summarizeJournal(journal: Journal): BackupSummary {
  const records = Object.values(journal.entries);
  return {
    records: records.length,
    visits: records.reduce((total, record) => total + (record.visits?.length ?? 0), 0),
    wishes: records.filter((record) => record.wish !== undefined).length,
    latestDate: allDates(journal).reduce<string | null>(
      (latest, date) => (latest === null || date > latest ? date : latest),
      null,
    ),
  };
}

// Onay panelinin girdileri: yedekte ne var, hangi biçimde yazılmış, şimdiki defterde kaç kayıt var.
export interface RestorePanelInputs {
  backup: BackupSummary;
  sourceVersion: JournalSourceVersion;
  currentCount: number;
  // Şimdiki defterde ya da yedekte hedef veya damga eşiği var: onlar da değişecek.
  replacesGoals: boolean;
}

export function restorePanelInputs(parsed: ParsedJournalFile, current: Journal): RestorePanelInputs {
  return {
    backup: summarizeJournal(parsed.journal),
    sourceVersion: parsed.sourceVersion,
    currentCount: Object.keys(current.entries).length,
    replacesGoals: hasGoalsOrStamp(current) || hasGoalsOrStamp(parsed.journal),
  };
}

// Seçilen dosyanın gereken yüzü (tarayıcının File nesnesi bunu karşılar).
export interface BackupFile {
  size: number;
  text(): Promise<string>;
}

// Dosyayı boyutunu denetleyerek okur ve doğrular. Hiçbir şeyi değiştirmez; onaydan önce çağrılır.
export async function readBackupFile(file: BackupFile, today: string): Promise<BackupParseResult> {
  if (file.size > MAX_BACKUP_BYTES) {
    return fail('too-large');
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    return fail('read-failed');
  }
  return parseBackup(text, today);
}
