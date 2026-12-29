// Yedek alma: telefonda paylaşım sayfası, tarayıcıda (geliştirme) dosya indirme.
// Telefonda dosya önce uygulamanın önbellek klasörüne (Directory.Cache) yazılır, sonra Android'in paylaşım
// sayfası açılır; kullanıcı Drive, Dosyalar ya da başka bir yer seçer. Uygulama hiçbir sunucuya bağlanmaz;
// dosyanın nereye gideceğini paylaşım sayfasında kullanıcı seçer.
// Menüyü açan, sonucu ayıran ve indiren ortak parçalar ../share/shareMenu.ts'tedir. Yedeğin önbellekteki kopyasını
// sonraki dosya paylaşımı siler (../share/cleanup.ts); ad ya da klasör değişirse orası da değişmelidir.
import type { Journal } from '../journal/model';
import { ExportError, downloadBlob, isPhone, loadShare, openShareMenu, type ExportOutcome, type ShareApi } from '../share/shareMenu';
import { BACKUP_MIME_TYPE, backupFileName, backupText } from './backup';

export { ExportError as BackupExportError, classifyShareError, loadShare } from '../share/shareMenu';
export type { ExportOutcome, ShareRequest } from '../share/shareMenu';

// Eklenti yüzü: düz nesne (eklenti Proxy'si değil; shareMenu.ts'teki TUZAK notuna bakın).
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

// Yedeği hazırlar ve verir. Hata (dosya yazılamadı, menüye verilemedi) BackupExportError olarak fırlar.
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
    throw new ExportError('Yedek dosyası yazılamadı', 'file', { cause: error });
  }
  return openShareMenu({ title: texts.title, files: [uri], dialogTitle: texts.dialogTitle }, deps.loadShare);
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

// Tarayıcıda (geliştirme) indirme.
export function downloadInBrowser(name: string, text: string): void {
  downloadBlob(name, new Blob([text], { type: BACKUP_MIME_TYPE }));
}

export function platformExporterDeps(): BackupExporterDeps {
  return {
    native: isPhone(),
    loadShare,
    loadCacheFiles,
    download: downloadInBrowser,
  };
}
