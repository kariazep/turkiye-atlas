// Yalnızca testlerin kullandığı sahte dosya sistemi: @capacitor/filesystem 9.0.0'ın Android'deki davranışı.
// Kaynaktan alınanlar: klasörü olmayan yola "recursive" verilmeden yazılamaz; kodlama verilmezse içerik base64'tür;
// rmdir ve deleteFile aynı silme işlevine gider, yani rmdir dosyayı, deleteFile boş klasörü de siler; dolu klasör
// "recursive" olmadan silinmez. Yollar gerçek dosya sistemindeki gibi çözülür: ".." önbellekten çıkabilir.
// Kaynaktan bilinmeyen: hedefi var olan ad değiştirme. Sahtesi hata verir; kullanan o duruma düşmemelidir.
// Her çağrı, sonucu ne olursa olsun, kayda geçer.
const ROOTS: Record<string, string> = { CACHE: '/data/user/0/app/cache', DATA: '/data/user/0/app/files' };

export type FakeMethod = 'writeFile' | 'readFile' | 'readdir' | 'rename' | 'rmdir' | 'deleteFile' | 'getUri';

export interface FakeCall {
  method: FakeMethod;
  directory: string;
  path: string;
}

interface CallOptions {
  path: string;
  directory: string;
}

function pluginError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code: `OS-PLUG-FILE-${code}` });
}

function resolvePath(directory: string, path: string): string {
  const parts: string[] = [];
  for (const part of `${ROOTS[directory]}/${path}`.split('/')) {
    if (part === '..') {
      parts.pop();
    } else if (part !== '' && part !== '.') {
      parts.push(part);
    }
  }
  return `/${parts.join('/')}`;
}

const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'));

// Eklenti gibi: geçersiz base64 hatadır.
function decodeBase64(data: string): Uint8Array {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data) || data.length % 4 !== 0) {
    throw pluginError('0013', "'writeFile' failed with: bad base-64");
  }
  return Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
}

// scheme: adreslerin başı. Eklenti file şemasını kullanır; çevrimdışı denetim o şemayı yalnızca test dosyalarında kabul
// ettiği için adresi gereken test verir.
export function createFakeFilesystem(scheme = '') {
  // bytes yoksa klasördür.
  const entries = new Map<string, { bytes?: Uint8Array; mtime: number }>(
    Object.values(ROOTS).map((root) => [root, { mtime: 0 }]),
  );
  const calls: FakeCall[] = [];
  let failing: (call: FakeCall) => boolean = () => false;

  const childrenOf = (path: string) => [...entries.keys()].filter((key) => parentOf(key) === path);

  function begin(method: FakeMethod, { directory, path }: CallOptions): string {
    const call = { method, directory, path };
    calls.push(call);
    if (failing(call)) {
      throw pluginError('0013', `'${method}' failed with: sahte hata`);
    }
    return resolvePath(directory, path);
  }

  function addFolders(path: string) {
    if (path !== '' && !entries.has(path)) {
      addFolders(parentOf(path));
      entries.set(path, { mtime: 0 });
    }
  }

  function remove(method: FakeMethod, target: string, recursive: boolean) {
    if (!entries.has(target)) {
      throw pluginError('0008', `'${method}' failed because file at '${target}' does not exist.`);
    }
    if (childrenOf(target).length > 0 && !recursive) {
      throw pluginError('0012', 'Cannot delete directory with children; received recursive=false but directory has contents.');
    }
    [...entries.keys()].filter((key) => key === target || key.startsWith(`${target}/`)).forEach((key) => entries.delete(key));
  }

  const plugin = {
    async writeFile(options: CallOptions & { data: string; encoding?: string; recursive?: boolean }) {
      const target = begin('writeFile', options);
      if (!entries.has(parentOf(target))) {
        if (options.recursive !== true) {
          throw pluginError('0011', 'Missing parent directory – possibly recursive=false was passed or parent directory creation failed.');
        }
        addFolders(parentOf(target));
      }
      const bytes = options.encoding === 'utf8' ? new TextEncoder().encode(options.data) : decodeBase64(options.data);
      entries.set(target, { bytes, mtime: 0 });
      return { uri: `${scheme}${target}` };
    },
    async readFile(options: CallOptions & { encoding?: string }) {
      const target = begin('readFile', options);
      const bytes = entries.get(target)?.bytes;
      if (!bytes) {
        throw pluginError('0008', `'readFile' failed because file at '${target}' does not exist.`);
      }
      return { data: options.encoding === 'utf8' ? new TextDecoder().decode(bytes) : btoa(String.fromCharCode(...bytes)) };
    },
    // Kayda iki yol da girer.
    async rename({ from, to, directory, toDirectory }: { from: string; to: string; directory: string; toDirectory: string }) {
      const source = begin('rename', { path: from, directory });
      const target = begin('rename', { path: to, directory: toDirectory });
      const entry = entries.get(source);
      if (!entry) {
        throw pluginError('0008', `'rename' failed because file at '${source}' does not exist.`);
      }
      if (entries.has(target)) {
        throw pluginError('0013', `'rename' failed with: '${target}' exists`);
      }
      entries.delete(source);
      entries.set(target, entry);
    },
    async readdir(options: CallOptions) {
      const target = begin('readdir', options);
      if (!entries.has(target)) {
        throw pluginError('0008', `'readdir' failed because file at '${target}' does not exist.`);
      }
      return {
        files: childrenOf(target).map((key) => {
          const { bytes, mtime } = entries.get(key) ?? { mtime: 0 };
          return {
            name: key.slice(target.length + 1),
            type: bytes === undefined ? 'directory' : 'file',
            size: bytes?.length ?? 0,
            mtime,
            ctime: mtime,
            uri: `${scheme}${key}`,
          };
        }),
      };
    },
    async rmdir(options: CallOptions & { recursive?: boolean }) {
      remove('rmdir', begin('rmdir', options), options.recursive === true);
    },
    async deleteFile(options: CallOptions) {
      remove('deleteFile', begin('deleteFile', options), false);
    },
    async getUri(options: CallOptions) {
      return { uri: `${scheme}${begin('getUri', options)}` };
    },
  };

  return {
    plugin,
    calls,
    // Verilen koşula uyan çağrılar hata verir.
    failWhen(condition: (call: FakeCall) => boolean) {
      failing = condition;
    },
    // Testin başlangıç durumu; çağrı kaydına girmez.
    seedFile(directory: 'CACHE' | 'DATA', path: string, mtime = 0) {
      const target = resolvePath(directory, path);
      addFolders(parentOf(target));
      entries.set(target, { bytes: new TextEncoder().encode(path), mtime });
    },
    seedFolder(directory: 'CACHE' | 'DATA', path: string, mtime = 0) {
      addFolders(resolvePath(directory, path));
      entries.set(resolvePath(directory, path), { mtime });
    },
    // Bütün dosya ve klasörler, sıralı.
    paths: () => [...entries.keys()].sort(),
    has: (directory: 'CACHE' | 'DATA', path: string) => entries.has(resolvePath(directory, path)),
    // Paylaşma menüsünün aldığı adresteki dosyanın baytları.
    bytesAt: (uri: string) => entries.get(uri.slice(scheme.length))?.bytes,
  };
}

export type FakeFilesystem = ReturnType<typeof createFakeFilesystem>;

// Eklenti nesnesi gibi davranan Proxy: her ada, "then" için de, bir yöntem döndürür. Bir promise'in çözüm değeri
// olursa o promise hiç bitmez.
export function asPlugin(target: () => object): object {
  return new Proxy({}, {
    get: (_, name) => (target() as Record<string | symbol, unknown>)[name] ?? (() => new Promise(() => {})),
  });
}
