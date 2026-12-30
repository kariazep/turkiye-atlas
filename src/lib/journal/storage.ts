// Defterin dosyada güvenli saklanması. Dosya sistemi bir bağdaştırıcı (FileAdapter) arkasındadır;
// telefonda Capacitor Filesystem, tarayıcıda ve testlerde bellek kullanılır.
//
// Kaydetme sırası (her adımda en az bir okunabilir, geçerli dosya kalır):
//   1. Yeni içerik defter.yeni.json'a yazılır, geri okunup doğrulanır ve diske zorlanır (sync; telefonda). Zorlanamazsa
//      kayıt hata verir, öteki dosyalara dokunulmaz. Klasör ve ayrı kopyalar zorlanmaz. Klasör zorlanmadığı için güç
//      kesintisinde son ad değişiklikleri kaybolabilir ve eski defter.json'un yanında daha yeni defter.yeni.json
//      kalabilir; açılış yarım kalan kaydı tamamlar (aşağıda). Açılışta yarım kalan kayıt tamamlanırken yeni dosya
//      taşınmadan önce zorlanır; defter.json yokken ya da bozukken açılışta yapılan taşıma zorlanmaz (o taşıma
//      açılışta bitirilemezse ilk kayıttaki yeniden deneme zorlar).
//   2. defter.json varsa: eski defter.onceki.json silinir, defter.json → defter.onceki.json.
//   3. defter.yeni.json → defter.json.
// Hedef dosya her taşımadan önce boşaltıldığı için eklentinin "hedef varsa" davranışına güvenilmez.
//
// Açılış sırası: defter.json; yoksa ya da bozuksa defter.yeni.json (geçerliyse defter.json yapılır);
// sonra defter.onceki.json; hiçbiri yoksa boş defter.
// Yarım kalan kayıt: defter.json geçerliyken yanında geçerli, içeriği farklı ve biçim sürümü daha eski olmayan
// defter.yeni.json duruyorsa o daha sonra yazılmıştır: 2. ve 3. adım tamamlanır, defter ondan yüklenir. Tamamlanamazsa
// defter yine ondan yüklenir ve ilk kayıt, defter.yeni.json'a yazmadan önce yeniden dener. Aynı oturumda son adımları
// düşen kayıttan sonraki kayıt yeni dosyanın üzerine yazar (bellekteki defter daha yenidir); o yazma da yarıda
// kesilirse önceki denemenin içeriği kaybolabilir.
// Bozuk: içeriği okundu ama biçimi doğrulanamadı. defter.json bozuksa asla üzerine yazılmaz ya da silinmez:
// defter.bozuk-<zaman>.json adıyla kenara alınır.
// Var ama okunamayan dosya bozuk sayılmaz (sorun geçici olabilir): sırası gelen üç dosyadan biri okunamazsa açılış
// hata verir, hiçbir dosya yazılmaz, taşınmaz ya da kenara alınmaz; çağıran kaydetmeyi kapatır. Bu yüzden bozuk
// dosya ancak gereken öteki dosyalar okunduktan sonra kenara alınır.
//
// Eski biçimli (sürüm 1 – 3) dosya: üç dosya da bütün sürümlerde okunur. Eski biçimli dosya yüklenirse, başka
// hiçbir dosya yazılmadan ya da taşınmadan önce metni olduğu gibi, dosyanın sürümünü taşıyan adla (defter.s1-<zaman>.json,
// defter.s3-<zaman>.json) yazılır ve geri okunup karşılaştırılır; bu kopyanın üzerine hiçbir zaman yazılmaz ve
// uygulama onu kendiliğinden silmez. Kopya doğrulanamazsa var olan dosyalara dokunulmaz; çağıran kaydetmeyi kapatır (migration: 'copy-failed').
// defter.json eski biçimdeyse yanında duran defter.yeni.json geçerli ve içeriği farklıysa onun da birebir kopyası kalır
// (yarım kalan kayıt tamamlanmıyorsa ilk kayıt üstüne yazacaktır). Okunamazsa hiçbir dosya yazılmaz, sonuç yine
// 'copy-failed'dır; defter.json'un kayıtları görünür. defter.json bugünkü biçimdeyken okunamazsa açılış hata verir.
// İstisna: bu kural okunabilir dosyalar içindir. Bozuk defter.json, eski biçimin kopyası yazılmadan önce
// defter.bozuk-<zaman>.json adıyla kenara alınabilir; içeriği silinmez, yalnızca adı değişir.
//
// Yedekten geri yüklemeden önce (keepCopy) o anki defter aynı klasöre onceki-kayit-<zaman>.json adıyla ayrıca
// yazılır ve geri okunup doğrulanır; bu kopyanın üzerine hiçbir zaman yazılmaz ve uygulama onu kendiliğinden silmez.
//
// Silme: uygulama hiçbir kopyayı (eski biçim, geri yükleme öncesi, bozuk) kendiliğinden silmez; bir kopya yalnızca
// kullanıcının “Eski kopyalar” ekranındaki açık eylemiyle (removeCopy) silinir.
import { corruptFileName, keptCopyFileName, olderCopyFileName, parseCopyName, type CopyName } from './copies';
import {
  EMPTY_JOURNAL,
  JOURNAL_SCHEMA_VERSION,
  journalContentText,
  parseJournalFile,
  serializeJournal,
  type Journal,
  type ParsedJournalFile,
} from './model';

export { corruptFileName, keptCopyFileName, olderCopyFileName };

export const CURRENT_FILE = 'defter.json';
export const NEW_FILE = 'defter.yeni.json';
export const PREVIOUS_FILE = 'defter.onceki.json';

// Klasördeki bir dosya; size bayttır.
export interface FileInfo {
  name: string;
  size: number;
}

export type CopyEntry = CopyName & FileInfo;

export interface FileAdapter {
  // Defter klasöründeki dosyalar; alt klasörler ve içleri girmez.
  listFiles(): Promise<FileInfo[]>;
  // Dosya yoksa hata fırlatır.
  readText(name: string): Promise<string>;
  // Dosyayı baştan yazar (varsa üzerine).
  writeText(name: string, text: string): Promise<void>;
  // Dosyanın içeriğini diske zorlar; yöntem yoksa adım atlanır.
  sync?(name: string): Promise<void>;
  // Hedef dosyanın olmadığı durumda çağrılır.
  rename(from: string, to: string): Promise<void>;
  remove(name: string): Promise<void>;
  // Dosya yoksa false; başka bir okuma hatasında hata fırlatır (yok sanıp üzerine yazmamak için).
  exists(name: string): Promise<boolean>;
}

// from-new: yarıda kalan kaydın yeni dosyası yüklendi (defter.json yoktu, bozuktu ya da ondan eskiydi); içerik en son
// yazılandır.
// from-previous: defter.json yoktu ya da bozuktu, bir önceki kopya yüklendi; son değişiklikler eksik olabilir.
// corrupt-set-aside: defter.json bozuktu, kenara alındı, sağlam kopya bulunamadı; defter boş başladı.
export type Recovery = 'from-new' | 'from-previous' | 'corrupt-set-aside';

// Yüklenen dosya eski biçimdeyse. done: birebir kopyası yazıldı ve doğrulandı, defter yeni biçimde kaydedilmeli.
// copy-failed: kopya yazılamadı ya da kopyası gerekebilecek dosya okunamadı; diskteki dosya eski biçimde duruyor ve
// üzerine yazılmamalı.
export type Migration = 'done' | 'copy-failed';

export interface LoadResult {
  journal: Journal;
  recovered?: Recovery;
  // Bozuk defter.json'un kenara alındığı ad.
  setAsideAs?: string;
  // Yalnızca eski biçimli dosya yüklendiyse.
  migration?: Migration;
}

export interface JournalStorage {
  load(): Promise<LoadResult>;
  save(journal: Journal): Promise<void>;
  // Defterin ayrı, tarihli bir kopyasını yazar ve adını döndürür; yazılamaz ya da doğrulanamazsa hata fırlatır.
  keepCopy(journal: Journal): Promise<string>;
  // Ayrı saklanan kopyalar, yeniden eskiye. Hiçbir dosyayı değiştirmez.
  listCopies(): Promise<CopyEntry[]>;
  // Kopya adı olmayan ad ikisinde de reddedilir: defter ve ayar dosyaları bu yoldan okunamaz ve silinemez.
  readCopy(name: string): Promise<string>;
  removeCopy(name: string): Promise<void>;
}

function assertCopyName(name: string): void {
  if (parseCopyName(name) === null) {
    throw new Error(`Kopya adı değil: ${name}`);
  }
}

export const byteLength = (text: string): number => new TextEncoder().encode(text).length;

// invalid: içerik okundu, biçimi geçersiz. Okuma hatası bir sonuç değildir, yukarı fırlatılır.
// text: dosyanın diskten okunan metni (eski biçimin kopyası bununla yazılır, yeniden serileştirilerek değil).
type ValidFile = { state: 'valid'; text: string } & ParsedJournalFile;
type ReadOutcome = { state: 'missing' } | { state: 'invalid' } | ValidFile;

async function tryRead(adapter: FileAdapter, name: string): Promise<ReadOutcome> {
  if (!(await adapter.exists(name))) {
    return { state: 'missing' };
  }
  const text = await adapter.readText(name);
  try {
    return { state: 'valid', text, ...parseJournalFile(text) };
  } catch {
    return { state: 'invalid' };
  }
}

export function createJournalStorage(adapter: FileAdapter, now: () => Date = () => new Date()): JournalStorage {
  // Açılışta defter.yeni.json defter.json yapılamadı: en yeni içerik yalnız oradadır, tamamlanmadan o dosyanın
  // üzerine yazılmaz.
  let newFileNotPromoted = false;

  // Kaydın son adımları: asıl dosya önceki kopya olur, yeni dosya asıl olur.
  async function promoteNewFile(): Promise<void> {
    if (await adapter.exists(CURRENT_FILE)) {
      if (await adapter.exists(PREVIOUS_FILE)) {
        await adapter.remove(PREVIOUS_FILE);
      }
      await adapter.rename(CURRENT_FILE, PREVIOUS_FILE);
    }
    await adapter.rename(NEW_FILE, CURRENT_FILE);
  }

  // Bozuk dosyayı mevcut hiçbir dosyanın üzerine gelmeyecek bir ada taşır.
  async function setAsideCorrupt(): Promise<string> {
    const time = now().getTime();
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const name = corruptFileName(time, attempt);
      if (!(await adapter.exists(name))) {
        await adapter.rename(CURRENT_FILE, name);
        return name;
      }
    }
    throw new Error('Bozuk defter dosyası için boş ad bulunamadı');
  }

  // Dosyanın birebir kopyasını boş bir ada yazar ve geri okuyup karşılaştırır.
  async function keepOlderCopy({ text, sourceVersion }: ValidFile): Promise<Migration> {
    const time = now().getTime();
    try {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const name = olderCopyFileName(sourceVersion, time, attempt);
        if (!(await adapter.exists(name))) {
          await adapter.writeText(name, text);
          return (await adapter.readText(name)) === text ? 'done' : 'copy-failed';
        }
      }
    } catch {
      // Yarım yazılmış kopya da silinmez; sonraki açılış başka bir ada yazar.
    }
    return 'copy-failed';
  }

  // Yüklenen dosya eski biçimdeyse önce kopyası alınır; bugünkü biçimdeyse sonuç boştur.
  async function migrationOf(file: ValidFile): Promise<{ migration?: Migration }> {
    return file.sourceVersion === JOURNAL_SCHEMA_VERSION ? {} : { migration: await keepOlderCopy(file) };
  }

  const hasSameContent = (a: ValidFile, b: ValidFile) => journalContentText(a.journal) === journalContentText(b.journal);

  // Eski biçimli asıl dosyanın ve varsa farklı içerikli yeni dosyanın kopyaları.
  async function migrationOfCurrent(current: ValidFile, unfinished: ReadOutcome): Promise<{ migration?: Migration }> {
    if (current.sourceVersion === JOURNAL_SCHEMA_VERSION) {
      return {};
    }
    const migration = await keepOlderCopy(current);
    if (migration === 'copy-failed' || unfinished.state !== 'valid') {
      return { migration };
    }
    return { migration: hasSameContent(unfinished, current) ? migration : await keepOlderCopy(unfinished) };
  }

  // defter.json geçerli. Yanındaki yeni dosya yazmadan ya da taşımadan önce okunur: okunamıyorsa hiçbir şey değişmez.
  async function loadBesideCurrent(current: ValidFile): Promise<LoadResult> {
    let fromNew: ReadOutcome;
    try {
      fromNew = await tryRead(adapter, NEW_FILE);
    } catch (error) {
      // Bugünkü biçimde kaydetme açık kalırdı ve ilk kayıt, belki en yeni içeriğin üzerine yazardı.
      if (current.sourceVersion === JOURNAL_SCHEMA_VERSION) {
        throw error;
      }
      return { journal: current.journal, migration: 'copy-failed' };
    }
    // Uygulama eski biçimde yazmaz: sürümü daha eski olan yeni dosya daha yeni olamaz.
    const isUnfinishedSave =
      fromNew.state === 'valid' && fromNew.sourceVersion >= current.sourceVersion && !hasSameContent(fromNew, current);
    const migrated = await migrationOfCurrent(current, fromNew);
    if (fromNew.state !== 'valid' || !isUnfinishedSave) {
      return { journal: current.journal, ...migrated };
    }
    // Eski biçimin kopyası alınamadıysa hiçbir dosya taşınmaz.
    if (migrated.migration !== 'copy-failed') {
      try {
        // Süreç zorlamadan önce ölmüş olabilir: önbellekten geçerli okunan dosya zorlanmadan asıl yapılmaz.
        await adapter.sync?.(NEW_FILE);
        await promoteNewFile();
      } catch {
        newFileNotPromoted = true;
      }
    }
    // Yüklenen dosya bugünkü biçimdeyse yeniden kaydetmeye gerek yoktur; kopyanın alınamadığı yine bildirilir.
    const resaveNeeded = fromNew.sourceVersion !== JOURNAL_SCHEMA_VERSION;
    return {
      journal: fromNew.journal,
      recovered: 'from-new',
      ...(migrated.migration === 'copy-failed' || resaveNeeded ? migrated : {}),
    };
  }

  return {
    async load() {
      const current = await tryRead(adapter, CURRENT_FILE);
      if (current.state === 'valid') {
        return loadBesideCurrent(current);
      }
      // Dosyalara dokunmadan önce gerekenlerin hepsi okunur; biri okunamazsa hiçbir şey değişmemiş olur.
      const fromNew = await tryRead(adapter, NEW_FILE);
      const previous: ReadOutcome =
        fromNew.state === 'valid' ? { state: 'missing' } : await tryRead(adapter, PREVIOUS_FILE);
      // Kenara alma başarısız olursa hata yukarı çıkar; çağıran kaydetmeyi kapatır ki bozuk dosyanın üzerine yazılmasın.
      const setAsideAs = current.state === 'invalid' ? await setAsideCorrupt() : undefined;
      const extra = setAsideAs === undefined ? {} : { setAsideAs };
      if (fromNew.state === 'valid') {
        const migrated = await migrationOf(fromNew);
        // Yarım kalan kaydın son adımı tamamlanır: defter.json yok (ya da kenara alındı), yeni kopya asıl olur.
        // Böylece sonraki kayıt, tek sağlam kopyanın üzerine yazmak yerine olağan sırayla ilerler.
        // Eski biçimin kopyası alınamadıysa hiçbir dosya taşınmaz.
        if (migrated.migration !== 'copy-failed') {
          try {
            await adapter.rename(NEW_FILE, CURRENT_FILE);
          } catch {
            // Taşınamazsa yeni kopya yerinde kalır; açılış yine ondan yapılır, ilk kayıt önce taşımayı yeniden dener.
            newFileNotPromoted = true;
          }
        }
        return { journal: fromNew.journal, recovered: 'from-new', ...extra, ...migrated };
      }
      if (previous.state === 'valid') {
        return { journal: previous.journal, recovered: 'from-previous', ...extra, ...(await migrationOf(previous)) };
      }
      if (setAsideAs !== undefined) {
        return { journal: EMPTY_JOURNAL, recovered: 'corrupt-set-aside', setAsideAs };
      }
      return { journal: EMPTY_JOURNAL };
    },

    async save(journal) {
      if (newFileNotPromoted) {
        // Açılıştaki taşıma hata bildirdiği hâlde gerçekleşmiş olabilir; o zaman yeniden denenmez.
        const alreadyMoved = !(await adapter.exists(NEW_FILE)) && (await adapter.exists(CURRENT_FILE));
        if (!alreadyMoved) {
          await adapter.sync?.(NEW_FILE);
          await promoteNewFile();
        }
        newFileNotPromoted = false;
      }
      const text = serializeJournal(journal);
      await adapter.writeText(NEW_FILE, text);
      // Yazılan dosya geri okunup doğrulanmadan eski kopyalara dokunulmaz.
      const written = await adapter.readText(NEW_FILE);
      if (written !== text) {
        throw new Error('Yazılan defter dosyası doğrulanamadı');
      }
      parseJournalFile(written);
      // Geri okuma önbellekten gelebilir: ad değişmeden önce içerik diske indirilir.
      await adapter.sync?.(NEW_FILE);
      await promoteNewFile();
    },

    async keepCopy(journal) {
      const text = serializeJournal(journal);
      const time = now().getTime();
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const name = keptCopyFileName(time, attempt);
        if (await adapter.exists(name)) {
          continue;
        }
        await adapter.writeText(name, text);
        // Kopya geri okunup doğrulanmadan geri yüklemeye geçilmez.
        const written = await adapter.readText(name);
        if (written !== text) {
          throw new Error('Önceki kayıt kopyası doğrulanamadı');
        }
        parseJournalFile(written);
        return name;
      }
      throw new Error('Önceki kayıt kopyası için boş ad bulunamadı');
    },

    async listCopies() {
      const files = await adapter.listFiles();
      return files
        .flatMap(({ name, size }): CopyEntry[] => {
          const parsed = parseCopyName(name);
          return parsed ? [{ ...parsed, name, size }] : [];
        })
        .sort((a, b) => b.time - a.time || (a.name < b.name ? -1 : 1));
    },

    async readCopy(name) {
      assertCopyName(name);
      return adapter.readText(name);
    },

    async removeCopy(name) {
      assertCopyName(name);
      await adapter.remove(name);
    },
  };
}

// Bellekte çalışan bağdaştırıcı: tarayıcıda (geliştirme) ve testlerde. Hiçbir şey kalıcı değildir;
// tarayıcı depolamasına (localStorage, IndexedDB vb.) dokunulmaz.
export function createMemoryAdapter(initial: Readonly<Record<string, string>> = {}): FileAdapter & {
  files: Map<string, string>;
} {
  const files = new Map<string, string>(Object.entries(initial));
  const missing = (name: string) => new Error(`Dosya yok: ${name}`);
  return {
    files,
    // Adında "/" olan, alt klasördeki dosyadır.
    async listFiles() {
      return [...files]
        .filter(([name]) => !name.includes('/'))
        .map(([name, text]) => ({ name, size: byteLength(text) }));
    },
    async readText(name) {
      const text = files.get(name);
      if (text === undefined) {
        throw missing(name);
      }
      return text;
    },
    async writeText(name, text) {
      files.set(name, text);
    },
    async rename(from, to) {
      const text = files.get(from);
      if (text === undefined) {
        throw missing(from);
      }
      files.set(to, text);
      files.delete(from);
    },
    async remove(name) {
      if (!files.delete(name)) {
        throw missing(name);
      }
    },
    async exists(name) {
      return files.has(name);
    },
  };
}
