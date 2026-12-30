// Kurtarma ekranının "Yedek al" eylemi. React bağlamına güvenmez: defter doğrudan saklama katmanından okunur ve
// diske hiçbir şey yazılmaz.
import { Capacitor } from '@capacitor/core';
import { createCapacitorAdapter } from '../journal/capacitorStorage';
import { isEmptyJournal } from '../journal/model';
import { byteLength, createJournalStorage, createMemoryAdapter, type FileAdapter, type LoadResult } from '../journal/storage';
import { takeBackup } from '../prefs/backupActions';
import type { PrefsController } from '../prefs/controller';
import { BackupExportError, type BackupExporterDeps, type ExportOutcome, type ShareTexts } from './exporter';

// empty: yedeklenecek kayıt yok. read-failed: defter okunamadı. export-failed: dosya hazırlanamadı ya da indirilemedi.
// menu-failed: hazır dosya paylaşma menüsüne verilemedi.
export type RescueOutcome = ExportOutcome | 'empty' | 'read-failed' | 'export-failed' | 'menu-failed';

export interface RescueResult {
  outcome: RescueOutcome;
  // Verilen dosya bir önceki kopyadan alındı; son değişiklikler eksik olabilir.
  fromCopy: boolean;
}

// Telefonda defterin özel klasörü, başka her yerde bellek.
export function rescueAdapter(): FileAdapter {
  const native = typeof window !== 'undefined' && Capacitor.isNativePlatform();
  return native ? createCapacitorAdapter() : createMemoryAdapter();
}

// Açılış okuması bozuk dosyayı kenara alır, yarım kaydı tamamlar ve eski biçimin kopyasını yazar. Burada o yazmalar
// yalnızca bellekteki gölgede olur: okuma normal açılıştaki yolu izler, diskteki dosyalar değişmez. Gerçek
// bağdaştırıcının yalnızca okuyan yöntemleri çağrılır.
export function shadowAdapter(real: FileAdapter): FileAdapter {
  // Ad → gölgedeki metin; null: gölgede silinmiş ya da taşınmış.
  const shadow = new Map<string, string | null>();
  const readText = async (name: string) => {
    const text = shadow.get(name);
    if (text === null) {
      throw new Error(`Dosya yok: ${name}`);
    }
    return text ?? real.readText(name);
  };
  return {
    listFiles: async () => {
      const sizes = new Map((await real.listFiles()).map(({ name, size }) => [name, size]));
      for (const [name, text] of shadow) {
        if (text === null) {
          sizes.delete(name);
        } else {
          sizes.set(name, byteLength(text));
        }
      }
      return [...sizes].map(([name, size]) => ({ name, size }));
    },
    readText,
    exists: async (name) => (shadow.has(name) ? shadow.get(name) !== null : real.exists(name)),
    writeText: async (name, text) => {
      shadow.set(name, text);
    },
    rename: async (from, to) => {
      shadow.set(to, await readText(from));
      shadow.set(from, null);
    },
    remove: async (name) => {
      shadow.set(name, null);
    },
  };
}

export async function rescueBackup(
  adapter: FileAdapter,
  today: string,
  texts: ShareTexts,
  deps: BackupExporterDeps,
  recordBackup: PrefsController['recordBackup'],
): Promise<RescueResult> {
  const failure = (outcome: RescueOutcome): RescueResult => ({ outcome, fromCopy: false });
  let loaded: LoadResult;
  try {
    loaded = await createJournalStorage(shadowAdapter(adapter)).load();
  } catch {
    return failure('read-failed');
  }
  const { journal, recovered, setAsideAs } = loaded;
  if (isEmptyJournal(journal)) {
    // Asıl dosya bozuksa boş sonuç "kayıt yok" demek değildir.
    return failure(setAsideAs === undefined ? 'empty' : 'read-failed');
  }
  try {
    const outcome = await takeBackup(journal, today, texts, deps, recordBackup);
    const delivered = outcome !== 'cancelled';
    // Yeni dosyadan yüklenen içerik diske yazılan son içeriktir; "eksik olabilir" notu yalnız önceki kopyadan alınan yedekte gösterilir.
    return { outcome, fromCopy: delivered && recovered === 'from-previous' };
  } catch (error) {
    return failure(error instanceof BackupExportError && error.stage === 'menu' ? 'menu-failed' : 'export-failed');
  }
}
