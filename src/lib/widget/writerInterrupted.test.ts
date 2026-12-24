// Yazım sırasında uygulama kapanırsa: hangi adımda, kaç kez kesilirse kesilsin widget'ın okuyacağı bütün bir özet ve
// andığı iki bütün resim vardır.
import { describe, expect, it, vi } from 'vitest';
import type { Journal } from '../journal/model';
import { journalWith, recordKeys } from '../journal/sampleJournal.testHelper';
import { fakePainter } from '../share/card.testHelper';
import { widgetMaps } from './mapImage';
import { buildWidgetSummary, paintedPlates, summaryText } from './summary';
import type { WidgetRequest, WidgetSummary } from './types';
import { Killed, isWholeImage, memoryWidgetFiles, readAsWidget, type Disk, type Interruption } from './widgetFiles.testHelper';
import { createWidgetWriter } from './writer';

// Aynı dört istek binlerce kez yazılır: içerik ve resim adları istek başına bir kez hesaplanır.
vi.mock('./summary', async (importOriginal) => {
  const original = await importOriginal<typeof import('./summary')>();
  const known = new Map<WidgetRequest, WidgetSummary>();
  return {
    ...original,
    buildWidgetSummary: (...[request, maps]: Parameters<typeof original.buildWidgetSummary>) => {
      const summary = known.get(request) ?? original.buildWidgetSummary(request, maps);
      known.set(request, summary);
      return summary;
    },
  };
});
vi.mock('./mapImage', async (importOriginal) => {
  const original = await importOriginal<typeof import('./mapImage')>();
  const known = new Map<string, ReturnType<typeof original.widgetMaps>>();
  return {
    ...original,
    widgetMaps: (...[plates, deps]: Parameters<typeof original.widgetMaps>) => {
      const maps = known.get(plates.join()) ?? original.widgetMaps(plates, deps);
      known.set(plates.join(), maps);
      return maps;
    },
  };
});

const painter = fakePainter((name) => name).deps;
const requestOf = (plates: readonly number[], theme: WidgetRequest['theme'] = 'light'): WidgetRequest => {
  const journal: Journal = journalWith(Object.fromEntries(plates.map((plate) => [recordKeys(plate, 'yer')[0], [undefined]])));
  return { journal, theme, today: '2026-12-24' };
};
const textOf = (request: WidgetRequest) => {
  const { light, dark } = widgetMaps(paintedPlates(request.journal), painter);
  return summaryText(buildWidgetSummary(request, { light: light.name, dark: dark.name }));
};

const REQUESTS = {
  önceki: requestOf([23]),
  yeni: requestOf([23, 44]),
  // İlleri aynı, teması değişik: resimler ortaktır.
  'yeninin koyusu': requestOf([23, 44], 'dark'),
  sonraki: requestOf([62]),
} as const;
type Name = keyof typeof REQUESTS;
const NAMES = Object.keys(REQUESTS) as Name[];
const TEXTS = Object.fromEntries(NAMES.map((name) => [name, textOf(REQUESTS[name])])) as Record<Name, string>;

// Uygulamanın bir açılışı: diskteki hâlden başlar, tek özet yazar.
async function launch(disk: Disk, name: Name, interruption?: Interruption): Promise<{ finished: boolean; log: string[] }> {
  const { files, step, log } = memoryWidgetFiles(disk, interruption);
  const writer = createWidgetWriter({ files, painter: () => painter, refresh: () => step('yenile') });
  try {
    await writer.write(REQUESTS[name]);
  } catch (error) {
    if (!(error instanceof Killed)) {
      throw error;
    }
  }
  // Yazıcı bazı hataları yutar (okuma, eski resmin silinmesi): kesilmeyi işlemlerin kaydı söyler.
  return { finished: interruption === undefined || log.length <= interruption.at, log };
}

// Widget'ın gördüğü özet; bütün değilse ya da resmi eksikse hata.
function shownIn(disk: Disk, at: string): string {
  const shown = readAsWidget(disk);
  if (!shown || !isWholeImage(disk, shown.light) || !isWholeImage(disk, shown.dark)) {
    throw new Error(`Okunacak özet yok: ${at}`);
  }
  return shown.text;
}

// Her adımda kesilme; adımlar bitene kadar.
async function eachInterruption(from: Disk, name: Name, visit: (disk: Disk, at: string) => void | Promise<void>): Promise<number> {
  for (let at = 0; ; at += 1) {
    const disk = new Map(from);
    const { finished, log } = await launch(disk, name, { at });
    if (finished) {
      return at;
    }
    await visit(disk, `${name}, ${log[at]}`);
    if (log[at].startsWith('yaz')) {
      const half = new Map(from);
      await launch(half, name, { at, torn: true });
      await visit(half, `${name}, ${log[at]} (yarım)`);
    }
  }
}

async function diskWith(...names: Name[]): Promise<Disk> {
  const disk: Disk = new Map();
  for (const name of names) {
    await launch(disk, name);
  }
  return disk;
}

describe('önceki özet varken', () => {
  it('her adımda kesilme: widget önceki ya da yeni özeti bütün okur; sonraki açılış yeniyi yazar', async () => {
    const from = await diskWith('sonraki', 'önceki');
    const steps = await eachInterruption(from, 'yeni', async (disk, at) => {
      expect([TEXTS.önceki, TEXTS.yeni], at).toContain(shownIn(disk, at));
      await launch(disk, 'yeni');
      expect(disk.get('ozet.json'), at).toBe(TEXTS.yeni);
      expect(disk.has('ozet.yeni.json'), at).toBe(false);
      shownIn(disk, at);
    });
    expect(steps).toBeGreaterThanOrEqual(8);
  });

  it.each(NAMES)('art arda iki kesilme, ikinci istek “%s”: yine bütün bir özet vardır, üçüncü açılış düzeltir', async (second) => {
    const from = await diskWith('önceki');
    await eachInterruption(from, 'yeni', async (once, first) => {
      await eachInterruption(once, second, async (twice, then) => {
        const at = `${first}; ${then}`;
        expect([TEXTS.önceki, TEXTS.yeni, TEXTS[second]], at).toContain(shownIn(twice, at));
        await launch(twice, 'sonraki');
        expect(shownIn(twice, at), at).toBe(TEXTS.sonraki);
        expect(twice.has('ozet.json'), at).toBe(true);
      });
    });
  });

  it('yarım kalan ad değiştirme yeni resim ve özet yazılmadan önce tamamlanır', async () => {
    const stops: string[] = [];
    await eachInterruption(await diskWith('önceki'), 'yeni', async (stopped, at) => {
      if (stopped.has('ozet.json')) {
        return;
      }
      stops.push(at);
      const { log } = await launch(stopped, 'sonraki');
      const writes = log.filter((step) => /^(?:yaz|sil|adlandır)/.test(step));
      expect(writes[0]).toBe('adlandır ozet.yeni.json → ozet.json');
      // Tamamlanan özet artık öncekidir: resimleri bir yazım daha durur.
      expect(shownIn(stopped, at)).toBe(TEXTS.sonraki);
      const { mapLight, mapDark } = JSON.parse(TEXTS.yeni) as WidgetSummary;
      expect([mapLight, mapDark].every((name) => isWholeImage(stopped, name))).toBe(true);
    });
    expect(stops).toEqual(['yeni, adlandır ozet.yeni.json → ozet.json']);
  });
});

it('bozuk ozet.json ile bütün ozet.yeni.json varken yeni olan asıl yapılır; bir an bile ikisi birden bozuk kalmaz', async () => {
  const whole = await diskWith('yeni');
  const from: Disk = new Map([...whole, ['ozet.json', '{"v":1'], ['ozet.yeni.json', TEXTS.yeni]]);
  for (const name of NAMES) {
    await eachInterruption(from, name, (disk, at) => {
      shownIn(disk, at);
    });
    const disk = new Map(from);
    await launch(disk, name);
    expect(disk.get('ozet.json'), name).toBe(TEXTS[name]);
  }
});

it('ilk yazım yarıda kalırsa widget ya hiçbir şey ya bütün bir özet okur; sonraki açılış düzeltir', async () => {
  await eachInterruption(new Map(), 'yeni', async (disk, at) => {
    const shown = readAsWidget(disk);
    if (shown) {
      expect(shownIn(disk, at), at).toBe(TEXTS.yeni);
    }
    // Yarım resim, adı doğru diye bütün sayılmaz.
    await launch(disk, 'yeni');
    expect(shownIn(disk, at), at).toBe(TEXTS.yeni);
  });
});

it('klasörün silinmesi yarıda kalırsa sonraki yazım eksikleri tamamlar', async () => {
  const from = await diskWith('önceki', 'yeni');
  const { files } = memoryWidgetFiles(from, { at: 0, torn: true });
  await expect(files.removeFolder()).rejects.toThrow(Killed);
  expect(from.size).toBeGreaterThan(0);
  for (const name of NAMES) {
    const disk = new Map(from);
    await launch(disk, name);
    expect(shownIn(disk, name), name).toBe(TEXTS[name]);
  }
});
