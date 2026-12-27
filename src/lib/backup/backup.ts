// Yedek dosyası: saf işlevler (dosya adı, katı doğrulama, özet).
// Yedek, kayıt dosyasının (defter.json) birebir aynısıdır: serializeJournal çıktısı, düz JSON; hedefler, damga eşiği,
// geziler ve listeler de içindedir. Eski biçimli (sürüm 1 – 3) yedek de kabul edilir ve çevrilir. Geri yüklemede
// doğrulama parseJournalFile'ınkidir: en küçük uyumsuzlukta dosyanın tamamı geri çevrilir; hiçbir kayıt sessizce
// atlanmaz. İleri tarihli ziyaret ya da istek uyumsuzluk sayılmaz (telefonun saati ileriyken kaydedilmiş olabilir):
// yedek kabul edilir, sonuç bu kayıtları bildirir ve onay paneli uyarır. Planlanan gezinin tarihi zaten ileri olabilir.
import {
  hasGoalsOrStamp,
  hasSections,
  parseJournalFile,
  serializeJournal,
  type Journal,
  type JournalRecord,
  type JournalSourceVersion,
  type ParsedJournalFile,
} from '../journal/model';
import { JournalFormatError, type JournalFormatErrorCode } from '../journal/parsing';

// Bu boyutun üstündeki dosya okunmadan reddedilir (bayt): sınır, yanlış seçilen büyük bir dosyayı okumadan geri
// çevirmek içindir. Uzun notlu, çok ziyaretli defterin yedeği sığar (backup.test.ts'teki değişmez), ama sınır
// uygulamanın yazabileceği her yedeği kapsamaz. Aşan yedek de alınır; alırken kullanıcı uyarılır (exceedsBackupLimit).
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

export const BACKUP_MIME_TYPE = 'application/json';

// Geri yüklemenin ret nedenleri; her birinin kullanıcıya görünen metni strings.ts'tedir.
// invalid-mark: kayıt yapısı geçersiz; invalid-field: puan, kiminle, nerede, tekrar ya da ziyaret sayısı geçersiz;
// invalid-goals: hedefler ya da damga eşiği geçersiz; invalid-section: gezi, liste ve kökteki öteki bölümler geçersiz.
export type BackupError =
  | 'too-large'
  | 'read-failed'
  | 'not-backup'
  | Exclude<JournalFormatErrorCode, 'not-journal'>;

// Bugünden sonraki tarih taşıyan kayıtlar: kaç kayıt (bir kayıttaki birkaç tarih bir sayılır) ve en ileri tarih.
export interface FutureDates {
  records: number;
  latestDate: string;
}

// sourceVersion: yedeğin yazıldığı biçim; bugünküden küçükse defter çevrilmiştir. future: yalnızca ileri tarihli kayıt
// varken bulunur.
export type ParsedBackup = ParsedJournalFile & { future?: FutureDates };

export type BackupParseResult = ({ ok: true } & ParsedBackup) | { ok: false; error: BackupError };

// "turkiye-atlasi-yedek-2026-12-14.json"; today yerel takvim günüdür (todayIso).
export function backupFileName(today: string): string {
  return `turkiye-atlasi-yedek-${today}.json`;
}

// Yedek dosyasının içeriği: kayıt dosyasıyla birebir aynı metin.
export function backupText(journal: Journal): string {
  return serializeJournal(journal);
}

// Yedek metni UTF-8 olarak sınırdan büyük mü: büyükse bu dosya geri yüklenirken reddedilir.
export function exceedsBackupLimit(text: string, limit = MAX_BACKUP_BYTES): boolean {
  return new TextEncoder().encode(text).length > limit;
}

const fail = (error: BackupError): BackupParseResult => ({ ok: false, error });

// Bir kaydın tarihleri: ziyaretler ve istek. Tarihi bilinmeyen ziyaret atlanır.
function recordDates({ wish, visits = [] }: JournalRecord): string[] {
  return [...(wish === undefined ? [] : [wish]), ...visits.flatMap((visit) => visit.date ?? [])];
}

// Defterdeki kayıtların bütün tarihleri (gezilerinki değil).
function allDates(journal: Journal): string[] {
  return Object.values(journal.entries).flatMap(recordDates);
}

// ISO biçiminde metin karşılaştırması tarih sırasıyla aynıdır.
function latestOf(dates: readonly string[]): string | null {
  return dates.reduce<string | null>((latest, date) => (latest === null || date > latest ? date : latest), null);
}

function futureDates(journal: Journal, today: string): FutureDates | undefined {
  const perRecord = Object.values(journal.entries)
    .map((record) => recordDates(record).filter((date) => date > today))
    .filter((dates) => dates.length > 0);
  const latestDate = latestOf(perRecord.flat());
  return latestDate === null ? undefined : { records: perRecord.length, latestDate };
}

// Yedek metnini katı biçimde doğrular. today: yerel bugün (YYYY-AA-GG); bundan sonraki tarihli kayıtlar bildirilir.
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
  const future = futureDates(parsed.journal, today);
  return { ok: true, ...parsed, ...(future && { future }) };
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
    latestDate: latestOf(allDates(journal)),
  };
}

// Onay panelinin girdileri: yedekte ne var, hangi biçimde yazılmış, şimdiki defterde kaç kayıt var.
export interface RestorePanelInputs {
  backup: BackupSummary;
  sourceVersion: JournalSourceVersion;
  currentCount: number;
  // Şimdiki defterde ya da yedekte hedef veya damga eşiği var: onlar da değişecek.
  replacesGoals: boolean;
  // İkisinden birinde gezi, liste, kendi yerin, sıralama ya da kapandı notu var.
  replacesSections: boolean;
  // İkisinden birinde kendi eklediğin yer var.
  replacesOwn: boolean;
  // Yedekte bugünden sonraki tarih taşıyan kayıtlar; yoksa alan da yoktur.
  future?: FutureDates;
}

export function restorePanelInputs(parsed: ParsedBackup, current: Journal): RestorePanelInputs {
  const both = [current, parsed.journal];
  return {
    backup: summarizeJournal(parsed.journal),
    sourceVersion: parsed.sourceVersion,
    currentCount: Object.keys(current.entries).length,
    replacesGoals: both.some(hasGoalsOrStamp),
    replacesSections: both.some(hasSections),
    replacesOwn: both.some(({ own }) => own !== undefined),
    ...(parsed.future && { future: parsed.future }),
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
