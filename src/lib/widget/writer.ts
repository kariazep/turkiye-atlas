// Özetin güvenli yazılması. Android tarafı önce ozet.json'u, yoksa ya da bozuksa ozet.yeni.json'u okur; önceki özet varken
// hangi adımda kesilirse kesilsin ikisinden biri bütündür ve andığı resimler vardır. Sıra:
//   1. Yarıda kalmış bir ad değiştirme varsa tamamlanır.
//   2. Yeni resimler → ozet.yeni.json → eski ozet.json'un silinmesi → yeninin adının ozet.json yapılması.
//   3. Ana ekrandaki widget'ların yenilenmesi.
//   4. Ne yeni ne bir önceki özetin andığı resimlerin silinmesi: o sırada eski özeti okumuş widget resmini bulur.
// Hiçbir dosya defterden okunmaz ya da deftere yazılmaz; özet her zaman yeniden üretilebilir.
import type { PainterDeps } from '../share/cardPainter';
import { NEW_SUMMARY_FILE, SUMMARY_FILE, isMapFile, type WidgetFiles } from './files';
import { widgetMaps } from './mapImage';
import { buildWidgetSummary, paintedPlates, summaryText } from './summary';
import type { WidgetRequest, WidgetWriter } from './types';

export interface WriterDeps {
  readonly files: WidgetFiles;
  painter(): PainterDeps;
  // Ana ekrandaki widget'ları özetten yeniden çizdirir.
  refresh(): Promise<void>;
}

// Diskteki bütün bir özet: metni ve andığı resimler.
interface StoredSummary {
  readonly text: string;
  readonly maps: readonly string[];
}

// Yarım yazılmış ya da başka biçimdeki metin null'dır.
function parseStored(text: string): StoredSummary | null {
  try {
    const { v, mapLight, mapDark } = JSON.parse(text);
    const maps = [mapLight, mapDark];
    return v === 1 && maps.every(isMapFile) ? { text, maps } : null;
  } catch {
    return null;
  }
}

interface WaitingWrite {
  request: WidgetRequest;
  readonly done: Promise<void>;
}

export function createWidgetWriter({ files, painter, refresh }: WriterDeps): WidgetWriter {
  // Bu açılışta yazılıp widget'lara yansıtılan son metin; null iken disk okunur ve widget'lar yenilenir (önceki açılış
  // yenileyemeden kapanmış olabilir).
  let shown: string | null = null;
  // Son işin bitişi: yazım ve silme hiç üst üste binmez.
  let last: Promise<unknown> = Promise.resolve();
  // Sırada bekleyen, henüz başlamamış yazım; sonradan gelen istek onunla birleşir.
  let waiting: WaitingWrite | null = null;

  function enqueue(job: () => Promise<void>): Promise<void> {
    const done = last.then(job);
    last = done.catch(() => undefined);
    return done;
  }

  // Okunamayan dosya da bozuk sayılır: özet baştan yazılabilir.
  async function read(name: string, onDisk: ReadonlySet<string>): Promise<StoredSummary | null> {
    try {
      return onDisk.has(name) ? parseStored(await files.readText(name)) : null;
    } catch {
      return null;
    }
  }

  // ozet.yeni.json bütün olmalıdır. Var olan dosyanın üstüne ad değiştirilmez.
  async function replaceSummary(onDisk: Set<string>): Promise<void> {
    if (onDisk.has(SUMMARY_FILE)) {
      await files.remove(SUMMARY_FILE);
    }
    await files.rename(NEW_SUMMARY_FILE, SUMMARY_FILE);
    onDisk.add(SUMMARY_FILE);
  }

  async function currentSummary(onDisk: Set<string>): Promise<StoredSummary | null> {
    const current = await read(SUMMARY_FILE, onDisk);
    if (current) {
      return current;
    }
    const unfinished = await read(NEW_SUMMARY_FILE, onDisk);
    if (unfinished) {
      await replaceSummary(onDisk);
    }
    return unfinished;
  }

  async function removeImage(name: string): Promise<void> {
    try {
      await files.remove(name);
    } catch {
      // Özet yazıldı; kalan resim sonraki yazımda silinir.
    }
  }

  async function run(request: WidgetRequest): Promise<void> {
    const { light, dark } = widgetMaps(paintedPlates(request.journal), painter());
    const text = summaryText(buildWidgetSummary(request, { light: light.name, dark: dark.name }));
    if (text === shown) {
      return;
    }
    // Adımlardan biri hata verirse sonraki istek diskteki hâlden başlar.
    shown = null;
    const onDisk = new Set(await files.list());
    const previous = await currentSummary(onDisk);
    // Yalnızca bütün bir özetin andığı resme güvenilir: adı doğru olan başka resim yarım yazılmış olabilir.
    const drawn = previous?.maps.filter((name) => onDisk.has(name)) ?? [];
    const missing = [light, dark].filter(({ name }) => !drawn.includes(name));
    if (previous?.text === text && missing.length === 0) {
      await refresh();
    } else {
      for (const { name, paint } of missing) {
        await files.writeImage(name, await paint());
      }
      await files.writeText(NEW_SUMMARY_FILE, text);
      await replaceSummary(onDisk);
      await refresh();
      const kept = [light.name, dark.name, ...(previous?.maps ?? [])];
      for (const name of [...onDisk].filter((item) => isMapFile(item) && !kept.includes(item))) {
        await removeImage(name);
      }
    }
    shown = text;
  }

  return {
    write(request) {
      if (waiting) {
        waiting.request = request;
        return waiting.done;
      }
      const job: WaitingWrite = {
        request,
        done: enqueue(() => {
          if (waiting === job) {
            waiting = null;
          }
          return run(job.request);
        }),
      };
      waiting = job;
      return job.done;
    },
    clear() {
      // Bundan sonraki istek, silmeden önce bekleyenle birleşmez.
      waiting = null;
      return enqueue(async () => {
        shown = null;
        await files.removeFolder();
      });
    },
  };
}
