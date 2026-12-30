// Telefonda defter dosyası: Capacitor Filesystem, uygulamanın özel klasörü (Directory.Data; Android'de
// Context.getFilesDir()). Bu klasör için izin gerekmez; dosyalar uygulama silinince silinir, güncellemede kalır.
// Tarayıcıda (geliştirme, testler) eklenti hiç yüklenmez: eklentinin web sürümü IndexedDB kullanır, kişisel
// kayıt tarayıcı depolamasında tutulmaz. Onun yerine bellek kullanılır ve hiçbir şey kalıcı olmaz.
import { Capacitor } from '@capacitor/core';
import { platformFileSync } from './fileSync';
import { createJournalStorage, createMemoryAdapter, type FileAdapter, type JournalStorage } from './storage';

// Eklentinin "dosya yok" hata kodu (Android ve iOS).
const DOES_NOT_EXIST = 'OS-PLUG-FILE-0008';

type FilesystemModule = typeof import('@capacitor/filesystem');

let modulePromise: Promise<FilesystemModule> | undefined;

// Eklenti yalnızca telefonda, ilk dosya işleminde yüklenir.
function loadFilesystem(): Promise<FilesystemModule> {
  modulePromise ??= import('@capacitor/filesystem');
  return modulePromise;
}

function errorCode(error: unknown): unknown {
  return error !== null && typeof error === 'object' && 'code' in error ? (error as { code: unknown }).code : undefined;
}

// Eklenti dosyayı ya da klasörü bulamadı mı.
export const isMissing = (error: unknown): boolean => errorCode(error) === DOES_NOT_EXIST;

export function createCapacitorAdapter(): FileAdapter {
  return {
    async listFiles() {
      const { Filesystem, Directory } = await loadFilesystem();
      const { files } = await Filesystem.readdir({ path: '', directory: Directory.Data });
      return files.filter((file) => file.type === 'file').map(({ name, size }) => ({ name, size }));
    },
    async readText(name) {
      const { Filesystem, Directory, Encoding } = await loadFilesystem();
      const result = await Filesystem.readFile({ path: name, directory: Directory.Data, encoding: Encoding.UTF8 });
      if (typeof result.data !== 'string') {
        throw new Error('Defter dosyası metin olarak okunamadı');
      }
      return result.data;
    },
    async writeText(name, text) {
      const { Filesystem, Directory, Encoding } = await loadFilesystem();
      await Filesystem.writeFile({ path: name, data: text, directory: Directory.Data, encoding: Encoding.UTF8 });
    },
    async sync(name) {
      await platformFileSync()?.sync(name);
    },
    async rename(from, to) {
      const { Filesystem, Directory } = await loadFilesystem();
      await Filesystem.rename({ from, to, directory: Directory.Data, toDirectory: Directory.Data });
    },
    async remove(name) {
      const { Filesystem, Directory } = await loadFilesystem();
      await Filesystem.deleteFile({ path: name, directory: Directory.Data });
    },
    async exists(name) {
      const { Filesystem, Directory } = await loadFilesystem();
      try {
        await Filesystem.stat({ path: name, directory: Directory.Data });
        return true;
      } catch (error) {
        if (isMissing(error)) {
          return false;
        }
        // Başka bir hata "yok" sayılmaz; yoksa var olan dosyanın üzerine yazılabilirdi.
        throw error;
      }
    },
  };
}

// Platforma göre defter deposu: telefonda dosya, başka her yerde bellek.
export function createPlatformJournalStorage(): JournalStorage {
  const native = typeof window !== 'undefined' && Capacitor.isNativePlatform();
  return createJournalStorage(native ? createCapacitorAdapter() : createMemoryAdapter());
}
