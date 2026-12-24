// Widget'ın klasörü: uygulamanın özel klasöründe (Directory.Data) widget/. Defterin ve ayarların dosyaları bir üsttedir;
// yalnızca aşağıdaki adlar kabul edilir, başka ad hiçbir dosyaya dokunmadan hata verir. Android tarafı bu klasörü yalnızca
// okur.
import { isMissing } from '../journal/capacitorStorage';

const FOLDER = 'widget';
export const SUMMARY_FILE = 'ozet.json';
export const NEW_SUMMARY_FILE = 'ozet.yeni.json';

const MAP_NAME = /^harita-(?:acik|koyu)-[0-9a-z]+\.png$/;
export const isMapFile = (name: unknown): name is string => typeof name === 'string' && MAP_NAME.test(name);
const isWidgetFile = (name: string) => name === SUMMARY_FILE || name === NEW_SUMMARY_FILE || isMapFile(name);

export interface WidgetFiles {
  // Klasördeki, adı bize ait dosyalar; klasör yoksa boş.
  list(): Promise<string[]>;
  readText(name: string): Promise<string>;
  // Klasör yoksa açılır; dosya varsa üstüne yazılır.
  writeText(name: string, text: string): Promise<void>;
  writeImage(name: string, png: Uint8Array): Promise<void>;
  // Hedef dosyanın olmadığı durumda çağrılır (eklentinin "hedef varsa" davranışına güvenilmez).
  rename(from: string, to: string): Promise<void>;
  remove(name: string): Promise<void>;
  // Klasörü içindekilerle siler; klasör yoksa bir şey yapmaz.
  removeFolder(): Promise<void>;
}

function pathOf(name: string): string {
  if (!isWidgetFile(name)) {
    throw new Error(`Widget dosyası değil: ${name}`);
  }
  return `${FOLDER}/${name}`;
}

// Baytlar parça parça çevrilir: uzun dizi tek çağrının bağımsız değişkeni olamaz. Dizi yayılmadan (…) verilir; her yeni ilde
// iki resim çevrildiği için fark ana iş parçacığında görülür.
const CHUNK_LENGTH = 0x8000;

function imageToBase64(png: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < png.length; start += CHUNK_LENGTH) {
    binary += Reflect.apply(String.fromCharCode, null, png.subarray(start, start + CHUNK_LENGTH));
  }
  return btoa(binary);
}

// Eklenti ilk işlemde yüklenir. Yalnızca telefonda çağrılır: eklentinin web sürümü tarayıcı deposunu kullanır.
const load = () => import('@capacitor/filesystem');

// Üst klasöre yalnızca "widget klasörü var mı" diye bakılır; oradaki dosyalara dokunulmaz. Bakılamıyorsa yok denmez.
async function isFolderAbsent(): Promise<boolean> {
  try {
    const { Filesystem, Directory } = await load();
    const { files } = await Filesystem.readdir({ path: '', directory: Directory.Data });
    return files.every(({ name }) => name !== FOLDER);
  } catch {
    return false;
  }
}

// Klasörün olmaması hata sayılmaz. Eklentinin "yok" kodu klasör işlemlerinde telefonda görülmedi: hata başka kodla gelirse
// yokluğu üst klasörün listesi söyler. Yalnızca koda güvenilseydi ve kod farklı olsaydı ilk özet hiç yazılamazdı.
async function unlessAbsent<T>(call: Promise<T>, absent: T): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (isMissing(error) || (await isFolderAbsent())) {
      return absent;
    }
    throw error;
  }
}

export const phoneWidgetFiles: WidgetFiles = {
  async list() {
    const { Filesystem, Directory } = await load();
    const { files } = await unlessAbsent(Filesystem.readdir({ path: FOLDER, directory: Directory.Data }), { files: [] });
    return files.map(({ name }) => name).filter(isWidgetFile);
  },
  async readText(name) {
    const path = pathOf(name);
    const { Filesystem, Directory, Encoding } = await load();
    const { data } = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 });
    if (typeof data !== 'string') {
      throw new Error('Widget özeti metin olarak okunamadı');
    }
    return data;
  },
  async writeText(name, text) {
    const path = pathOf(name);
    const { Filesystem, Directory, Encoding } = await load();
    await Filesystem.writeFile({ path, data: text, directory: Directory.Data, encoding: Encoding.UTF8, recursive: true });
  },
  async writeImage(name, png) {
    const path = pathOf(name);
    const { Filesystem, Directory } = await load();
    // Kodlama verilmezse eklenti base64 bekler ve baytları yazar.
    await Filesystem.writeFile({ path, data: imageToBase64(png), directory: Directory.Data, recursive: true });
  },
  async rename(from, to) {
    const paths = { from: pathOf(from), to: pathOf(to) };
    const { Filesystem, Directory } = await load();
    await Filesystem.rename({ ...paths, directory: Directory.Data, toDirectory: Directory.Data });
  },
  async remove(name) {
    const path = pathOf(name);
    const { Filesystem, Directory } = await load();
    await Filesystem.deleteFile({ path, directory: Directory.Data });
  },
  async removeFolder() {
    const { Filesystem, Directory } = await load();
    await unlessAbsent(Filesystem.rmdir({ path: FOLDER, directory: Directory.Data, recursive: true }), undefined);
  },
};
