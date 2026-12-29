// Kartın, tablonun ve harita dosyasının telefondan çıktığı yol: dosya önbellekte paylas/<an>/<ad> yoluna yazılır
// ve Android'in paylaşma menüsü açılır; nereye gideceğini kullanıcı seçer. Her paylaşmanın klasörü ayrıdır: önceki
// dosyayı geç okuyan uygulama, aynı adlı yeni dosyanın içeriğini alamaz. Yedek alma (../backup/exporter.ts) da aynı
// yere writeShareCopy ile yazar: dosya sağlayıcısı (file_paths.xml) yalnız paylas/ altını verebilir. Defteri okumaz
// ve değiştirmez.
import { loadCacheFiles, type CacheFiles, type FileContent } from './cacheFiles';
import { SHARE_FOLDER, cleanUpCopies } from './cleanup';
import { isShareFileName } from './fileName';
import { ExportError, downloadBlob, isPhone, loadShare, openShareMenu, type ExportOutcome, type ShareApi } from './shareMenu';

export type { FileContent } from './cacheFiles';
export type { ExportOutcome } from './shareMenu';

export interface ShareFile {
  // shareFileName ile kurulur; başka biçimdeki ad reddedilir.
  name: string;
  content: FileContent;
  // Paylaşma başlığı; e-postada konu olabilir.
  title: string;
  // Paylaşma menüsünün başlığı.
  dialogTitle: string;
}

export interface ShareDeps {
  native: boolean;
  // Şimdiki an (milisaniye).
  now(): number;
  loadShare: () => Promise<ShareApi>;
  loadCacheFiles: () => Promise<CacheFiles>;
  download: (name: string, content: FileContent) => void;
}

// Menüye verilecek dosyayı yazan tek yer: önce eski kopyalar temizlenir (temizlik hata fırlatmaz), sonra dosya anın
// klasörüne yazılır ve adresi döner. name önceden denetlenmiş ya da uygulamanın kurduğu bir ad olmalıdır.
export async function writeShareCopy(files: CacheFiles, now: number, name: string, content: FileContent): Promise<string> {
  await cleanUpCopies(files, now);
  return files.write(`${SHARE_FOLDER}/${now}/${name}`, content);
}

// Dosyayı verir. Hata (ad geçersiz, dosya yazılamadı, menüye verilemedi) ExportError olarak fırlar.
export async function shareFile(file: ShareFile, deps: ShareDeps): Promise<ExportOutcome> {
  if (!isShareFileName(file.name)) {
    throw new ExportError('Dosya adı geçersiz', 'file');
  }
  if (!deps.native) {
    deps.download(file.name, file.content);
    return 'downloaded';
  }
  let uri: string;
  try {
    const files = await deps.loadCacheFiles();
    uri = await writeShareCopy(files, deps.now(), file.name, file.content);
  } catch (error) {
    throw new ExportError('Dosya yazılamadı', 'file', { cause: error });
  }
  return openShareMenu({ title: file.title, files: [uri], dialogTitle: file.dialogTitle }, deps.loadShare);
}

function downloadContent(name: string, content: FileContent): void {
  // Kopya: Blob yalnızca kendi belleğindeki baytları kabul eder.
  const part = content.kind === 'text' ? content.text : new Uint8Array(content.bytes);
  downloadBlob(name, new Blob([part], { type: content.mimeType }));
}

export function platformShareDeps(): ShareDeps {
  return { native: isPhone(), now: Date.now, loadShare, loadCacheFiles, download: downloadContent };
}
