// Yedek alma: telefonda paylaşım sayfası, tarayıcıda (geliştirme) dosya indirme.
// Telefonda dosya önce uygulamanın önbellek klasöründe paylas/<an>/<ad> yoluna yazılır, sonra Android'in paylaşım
// sayfası açılır; kullanıcı Drive, Dosyalar ya da başka bir yer seçer. Uygulama hiçbir sunucuya bağlanmaz;
// dosyanın nereye gideceğini paylaşım sayfasında kullanıcı seçer.
// Menüyü açan, sonucu ayıran ve indiren ortak parçalar ../share/shareMenu.ts'te, dosyayı yazan ../share/shareFile.ts'tedir.
// Yedek alırken de eski kopyalar temizlenir (../share/cleanup.ts): yedeğin önbellekteki kopyasını, 24 saati geçince,
// sonraki yedek alma ya da dosya paylaşımı siler.
import type { Journal } from '../journal/model';
import { loadCacheFiles, type CacheFiles } from '../share/cacheFiles';
import { writeShareCopy } from '../share/shareFile';
import { ExportError, downloadBlob, isPhone, loadShare, openShareMenu, type ExportOutcome, type ShareApi } from '../share/shareMenu';
import { BACKUP_MIME_TYPE, backupFileName, backupText } from './backup';

export { ExportError as BackupExportError, classifyShareError, loadShare } from '../share/shareMenu';
export type { ExportOutcome, ShareRequest } from '../share/shareMenu';

export interface BackupExporterDeps {
  native: boolean;
  // Şimdiki an (milisaniye); kopyanın klasörü ve eskilerin yaşı bundan bulunur.
  now(): number;
  loadShare: () => Promise<ShareApi>;
  loadCacheFiles: () => Promise<CacheFiles>;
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
    uri = await writeShareCopy(files, deps.now(), name, { kind: 'text', text, mimeType: BACKUP_MIME_TYPE });
  } catch (error) {
    throw new ExportError('Yedek dosyası yazılamadı', 'file', { cause: error });
  }
  return openShareMenu({ title: texts.title, files: [uri], dialogTitle: texts.dialogTitle }, deps.loadShare);
}

// Tarayıcıda (geliştirme) indirme.
export function downloadInBrowser(name: string, text: string): void {
  downloadBlob(name, new Blob([text], { type: BACKUP_MIME_TYPE }));
}

export function platformExporterDeps(): BackupExporterDeps {
  return {
    native: isPhone(),
    now: Date.now,
    loadShare,
    loadCacheFiles,
    download: downloadInBrowser,
  };
}
