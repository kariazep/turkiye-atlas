// Önbellekte biriken eski kopyaların temizliği. Yalnızca iki kalıba uyan silinir, ikisi de 24 saatten eskiyse:
//   paylas/<an>/                          önceki bir paylaşmanın klasörü (<an>: yalnızca rakam, milisaniye)
//   turkiye-atlasi-yedek-YYYY-AA-GG.json  eski sürümlerde yedek almanın önbelleğin kökünde bıraktığı kopya
// Silinecek yol her zaman kalıba tam uyan bir addan kurulur; önbelleğin kökü ve paylas klasörünün kendisi silinmez.
// Bir günlük pay, dosyayı geç okuyan uygulamalar içindir. Temizlik her paylaşmada ve yedek almada çalışır.
import type { CacheEntry, CacheFiles } from './cacheFiles';

export const SHARE_FOLDER = 'paylas';

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

const MOMENT_NAME = /^\d+$/;
const BACKUP_COPY_NAME = /^turkiye-atlasi-yedek-\d{4}-\d{2}-\d{2}\.json$/;

// Klasörün yaşı adındaki andan, dosyanınki değişme zamanından bulunur. Gelecekteki an eski değildir (saat geri alınmış
// olabilir); 0 olan değişme zamanı "okunamadı" demektir.
const isStaleFolder = ({ name, type }: CacheEntry, now: number) =>
  type === 'directory' && MOMENT_NAME.test(name) && now - Number(name) > MAX_AGE_MS;

const isStaleBackup = ({ name, type, mtime }: CacheEntry, now: number) =>
  type === 'file' && BACKUP_COPY_NAME.test(name) && mtime > 0 && now - mtime > MAX_AGE_MS;

// Olmayan ya da okunamayan klasör boş sayılır.
async function listOrEmpty(files: CacheFiles, folder: string): Promise<CacheEntry[]> {
  try {
    return await files.list(folder);
  } catch {
    return [];
  }
}

// Hata fırlatmaz: silinemeyen kopya bir sonraki paylaşmaya ya da yedeğe kalır, ötekiler ve iş sürer.
async function attempt(removal: () => Promise<void>): Promise<void> {
  try {
    await removal();
  } catch {
    // Yapılacak bir şey yok.
  }
}

export async function cleanUpCopies(files: CacheFiles, now: number): Promise<void> {
  for (const entry of await listOrEmpty(files, SHARE_FOLDER)) {
    if (isStaleFolder(entry, now)) {
      await attempt(() => files.removeFolder(`${SHARE_FOLDER}/${entry.name}`));
    }
  }
  for (const entry of await listOrEmpty(files, '')) {
    if (isStaleBackup(entry, now)) {
      await attempt(() => files.removeFile(entry.name));
    }
  }
}
