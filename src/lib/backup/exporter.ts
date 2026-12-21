// Yedek alma: telefonda paylaşım sayfası, tarayıcıda (geliştirme) dosya indirme.
// Telefonda dosya önce uygulamanın önbellek klasörüne (Directory.Cache) yazılır, sonra Android'in paylaşım
// sayfası açılır; kullanıcı Drive, Dosyalar ya da başka bir yer seçer. Uygulama hiçbir sunucuya bağlanmaz;
// dosyanın nereye gideceğini paylaşım sayfasında kullanıcı seçer.
import { Capacitor } from '@capacitor/core';
import type { Journal } from '../journal/model';
import { BACKUP_MIME_TYPE, backupFileName, backupText } from './backup';

// shared: paylaşım sayfasında bir hedef seçildi; downloaded: tarayıcıda indirildi; cancelled: paylaşım kapatıldı.
export type ExportOutcome = 'shared' | 'downloaded' | 'cancelled';

// Paylaşım sayfasına verilen seçenekler (eklentinin ShareOptions'ının kullandığımız kısmı).
export interface ShareRequest {
  title: string;
  files: string[];
  dialogTitle: string;
}

// Eklenti yüzleri: düz nesneler (eklenti Proxy'si değil; aşağıdaki TUZAK notuna bakın).
export interface ShareApi {
  share(request: ShareRequest): Promise<unknown>;
}

export interface CacheFileApi {
  // Önbellek klasörüne UTF-8 metin yazar ve dosyanın file:// adresini döndürür.
  writeText(name: string, text: string): Promise<string>;
}

export interface BackupExporterDeps {
  native: boolean;
  loadShare: () => Promise<ShareApi>;
  loadCacheFiles: () => Promise<CacheFileApi>;
  download: (name: string, text: string) => void;
}

export interface ShareTexts {
  title: string;
  dialogTitle: string;
}

// Eklentinin iptal iletisi (Android SharePlugin: "Share canceled"; iOS: "Share canceled").
const CANCEL_PATTERN = /cancel/i;

// Eklentinin iptal dışındaki, tanınan hata iletileri (Android SharePlugin kaynağından, 9.0.2).
const KNOWN_FAILURES = [
  /must provide a url or message or files/i,
  /unsupported url/i,
  /only file urls are supported/i,
  /while sharing is in progress/i,
  /not available/i,
  /not implemented/i,
];

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (error !== null && typeof error === 'object' && 'message' in error) {
    const message = (error as { message: unknown }).message;
    return typeof message === 'string' ? message : '';
  }
  return typeof error === 'string' ? error : '';
}

// Paylaşımın reddedilmesini sınıflandırır: iptal mi, gerçek hata mı.
// İptal iletisi tanınırsa iptal; tanınan bir hata iletisiyse hata; ayırt edilemiyorsa iptal sayılır (sessiz kalınır).
export function classifyShareError(error: unknown): 'cancelled' | 'failed' {
  const message = errorMessage(error);
  if (CANCEL_PATTERN.test(message)) {
    return 'cancelled';
  }
  if (KNOWN_FAILURES.some((pattern) => pattern.test(message))) {
    return 'failed';
  }
  return 'cancelled';
}

export class BackupExportError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'BackupExportError';
  }
}

// Yedeği hazırlar ve verir. Hata (dosya yazılamadı, paylaşım açılamadı) BackupExportError olarak fırlar.
export async function exportBackup(
  journal: Journal,
  today: string,
  texts: ShareTexts,
  deps: BackupExporterDeps,
): Promise<ExportOutcome> {
  const name = backupFileName(today);
  const text = backupText(journal);
  if (!deps.native) {
    deps.download(name, text);
    return 'downloaded';
  }
  let uri: string;
  try {
    const files = await deps.loadCacheFiles();
    uri = await files.writeText(name, text);
  } catch (error) {
    throw new BackupExportError('Yedek dosyası yazılamadı', { cause: error });
  }
  let share: ShareApi;
  try {
    share = await deps.loadShare();
  } catch (error) {
    throw new BackupExportError('Paylaşım açılamadı', { cause: error });
  }
  try {
    await share.share({ title: texts.title, files: [uri], dialogTitle: texts.dialogTitle });
    return 'shared';
  } catch (error) {
    if (classifyShareError(error) === 'cancelled') {
      return 'cancelled';
    }
    throw new BackupExportError('Paylaşım açılamadı', { cause: error });
  }
}

// TUZAK: Capacitor eklenti nesnesi (registerPlugin'in Proxy'si) her özellik adı için bir yöntem döndürür,
// "then" için de. Bu yüzden eklenti hiçbir zaman bir promise'in çözüm değeri olmamalı: JavaScript onu
// "thenable" sanıp proxy.then(...) çağırır ve promise sonsuza dek askıda kalır. Yükleyiciler, eklentinin
// yalnızca gereken yöntemlerini saran düz nesneler döndürür (src/lib/location/capacitor.ts ile aynı biçim).
let sharePromise: Promise<ShareApi> | undefined;

export function loadShare(): Promise<ShareApi> {
  sharePromise ??= import('@capacitor/share').then(
    ({ Share }): ShareApi => ({
      share: (request) => Share.share(request),
    }),
  );
  return sharePromise;
}

let cacheFilesPromise: Promise<CacheFileApi> | undefined;

export function loadCacheFiles(): Promise<CacheFileApi> {
  cacheFilesPromise ??= import('@capacitor/filesystem').then(
    ({ Filesystem, Directory, Encoding }): CacheFileApi => ({
      async writeText(name, text) {
        await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
        const result = await Filesystem.getUri({ path: name, directory: Directory.Cache });
        return result.uri;
      },
    }),
  );
  return cacheFilesPromise;
}

// Tarayıcıda (geliştirme) indirme: geçici bağlantı. Tarayıcı depolamasına hiçbir şey yazılmaz.
export function downloadInBrowser(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: BACKUP_MIME_TYPE }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // İndirme başladıktan sonra geçici adres bırakılır.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function platformExporterDeps(): BackupExporterDeps {
  return {
    native: typeof window !== 'undefined' && Capacitor.isNativePlatform(),
    loadShare,
    loadCacheFiles,
    download: downloadInBrowser,
  };
}
