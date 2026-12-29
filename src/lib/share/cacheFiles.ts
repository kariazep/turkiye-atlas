// Önbellek klasörünün paylaşmaya yetecek kadarı. Bütün çağrılar Directory.Cache'edir, defterin durduğu klasöre
// (Directory.Data) çağrı yapılmaz; dosya sağlayıcısı (file_paths.xml) da yalnız önbellekteki paylas/ klasörünün
// altını verebilir. Yolu kuranlar (shareFile.ts, cleanup.ts) adı kalıpla denetler ya da uygulamanın kurduğu adı alır.
export type FileContent =
  | { kind: 'text'; text: string; mimeType: string }
  | { kind: 'binary'; bytes: Uint8Array; mimeType: string };

export interface CacheEntry {
  name: string;
  type: 'directory' | 'file';
  // Son değişme zamanı (milisaniye).
  mtime: number;
}

// Eklenti yüzü: düz nesne (eklenti Proxy'si değil; shareMenu.ts'teki TUZAK notuna bakın).
export interface CacheFiles {
  // Klasörün içindekiler; '' önbelleğin köküdür. Klasör yoksa hata fırlatır.
  list(folder: string): Promise<CacheEntry[]>;
  // Eksik klasörleri açıp dosyayı yazar ve file:// adresini döndürür.
  write(path: string, content: FileContent): Promise<string>;
  // Klasörü içindekilerle siler. Eklenti burada dosyayı da siler: tür önceden denetlenmelidir.
  removeFolder(path: string): Promise<void>;
  removeFile(path: string): Promise<void>;
}

// Baytlar parça parça çevrilir: uzun dizi tek çağrının bağımsız değişkeni olamaz.
const CHUNK_LENGTH = 0x8000;

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < bytes.length; start += CHUNK_LENGTH) {
    binary += String.fromCharCode(...bytes.subarray(start, start + CHUNK_LENGTH));
  }
  return btoa(binary);
}

export async function loadCacheFiles(): Promise<CacheFiles> {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
  const directory = Directory.Cache;
  return {
    async list(folder) {
      const { files } = await Filesystem.readdir({ path: folder, directory });
      return files;
    },
    async write(path, content) {
      // Kodlama verilmezse eklenti base64 bekler ve baytları yazar.
      const data =
        content.kind === 'text' ? { data: content.text, encoding: Encoding.UTF8 } : { data: toBase64(content.bytes) };
      // Eklenti eksik klasörü kendiliğinden açmaz.
      await Filesystem.writeFile({ path, directory, recursive: true, ...data });
      const { uri } = await Filesystem.getUri({ path, directory });
      return uri;
    },
    removeFolder: (path) => Filesystem.rmdir({ path, directory, recursive: true }),
    removeFile: (path) => Filesystem.deleteFile({ path, directory }),
  };
}
