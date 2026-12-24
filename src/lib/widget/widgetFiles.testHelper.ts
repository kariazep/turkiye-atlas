// Yazıcı testlerinin ortak parçaları: bellekteki widget klasörü, her işlemin kaydı, istenen adımda kesilme ve Android
// tarafının okuyuşu.
import type { MapNames } from './summary';
import type { WidgetFiles } from './files';

export type Disk = Map<string, string | Uint8Array>;

// Resim yerine geçen baytlar; yarım yazılan resim kısadır.
export const PNG = new Uint8Array([137, 80, 78, 71]);

// Uygulama kapandı: bu adım ve sonrakiler çalışmaz.
export class Killed extends Error {}

export interface Interruption {
  // Kaçıncı işlemde (0'dan) kesilir.
  readonly at: number;
  // Kesilen işlem yazmaysa dosya yarım kalır; değilse hiç başlamamıştır.
  readonly torn?: boolean;
}

export function memoryWidgetFiles(disk: Disk = new Map(), interruption?: Interruption) {
  const log: string[] = [];
  // İşlemden hemen önce çalışır; hata fırlatırsa işlem yapılmaz.
  const hooks: { before(step: string): void | Promise<void> } = { before: () => {} };

  async function step(name: string, tear?: () => void): Promise<void> {
    const index = log.push(name) - 1;
    if (interruption && index >= interruption.at) {
      if (index === interruption.at && interruption.torn) {
        tear?.();
      }
      throw new Killed(name);
    }
    await hooks.before(name);
  }
  const existing = (name: string) => {
    const content = disk.get(name);
    if (content === undefined) {
      throw new Error(`Dosya yok: ${name}`);
    }
    return content;
  };
  async function write(name: string, content: string | Uint8Array): Promise<void> {
    await step(`yaz ${name}`, () => disk.set(name, content.slice(0, content.length / 2)));
    disk.set(name, content);
  }

  const files: WidgetFiles = {
    async list() {
      await step('listele');
      return [...disk.keys()];
    },
    async readText(name) {
      await step(`oku ${name}`);
      return String(existing(name));
    },
    writeText: write,
    writeImage: write,
    async rename(from, to) {
      await step(`adlandır ${from} → ${to}`);
      const content = existing(from);
      // Gerçek eklentinin burada ne yaptığı bilinmiyor: yazıcı bu duruma hiç düşmemeli.
      if (disk.has(to)) {
        throw new Error(`Hedef dosya var: ${to}`);
      }
      disk.set(to, content);
      disk.delete(from);
    },
    async remove(name) {
      await step(`sil ${name}`);
      existing(name);
      disk.delete(name);
    },
    async removeFolder() {
      await step('klasörü sil', () => [...disk.keys()].slice(0, disk.size / 2).forEach((name) => disk.delete(name)));
      disk.clear();
    },
  };
  return { disk, log, files, hooks, step };
}

// Android tarafı gibi: önce ozet.json, yoksa ya da bozuksa ozet.yeni.json. Hiçbiri bütün değilse null.
export function readAsWidget(disk: Disk): (MapNames & { readonly text: string }) | null {
  for (const name of ['ozet.json', 'ozet.yeni.json']) {
    try {
      const text = disk.get(name) as string;
      const { v, mapLight, mapDark } = JSON.parse(text);
      if (v === 1) {
        return { text, light: mapLight, dark: mapDark };
      }
    } catch {
      // Yok ya da bozuk: sıradaki dosyaya bakılır.
    }
  }
  return null;
}

export const isWholeImage = (disk: Disk, name: string): boolean => disk.get(name)?.length === PNG.length;
