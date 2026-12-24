// Özet yazıcısı: adımların sırası, aynı içerik, eşzamanlı istekler, silme ve hatalar.
import { describe, expect, it, vi } from 'vitest';
import { SAMPLE_JOURNAL, journalWith, recordKeys } from '../journal/sampleJournal.testHelper';
import { EMPTY_JOURNAL, addVisit, type Journal } from '../journal/model';
import { fakePainter } from '../share/card.testHelper';
import { widgetMaps } from './mapImage';
import { buildWidgetSummary, paintedPlates, summaryText } from './summary';
import type { WidgetRequest } from './types';
import { memoryWidgetFiles, readAsWidget, type Disk } from './widgetFiles.testHelper';
import { createWidgetWriter } from './writer';

const TODAY = '2026-12-24';
const readVariable = (name: string) => name;
const visited = (...plates: number[]): Journal => journalWith(Object.fromEntries(plates.map((plate) => [recordKeys(plate, 'yer')[0], [undefined]])));
const requestOf = (journal: Journal, rest: Partial<WidgetRequest> = {}): WidgetRequest => ({ journal, theme: 'light', today: TODAY, ...rest });
const mapsOf = ({ journal }: WidgetRequest) => {
  const { light, dark } = widgetMaps(paintedPlates(journal), fakePainter(readVariable).deps);
  return { light: light.name, dark: dark.name };
};
const textOf = (request: WidgetRequest) => summaryText(buildWidgetSummary(request, mapsOf(request)));

const [A, B, C] = [requestOf(visited(23)), requestOf(visited(23, 44)), requestOf(visited(23, 44, 62))];

function setup(disk?: Disk) {
  const memory = memoryWidgetFiles(disk);
  const painter = fakePainter(readVariable);
  const refresh = vi.fn(() => memory.step('yenile'));
  // Resmin çizimi de bir adımdır.
  const deps = { ...painter.deps, createCanvas: (...size: [number, number]) => (memory.log.push('çiz'), painter.deps.createCanvas(...size)) };
  const writer = createWidgetWriter({ files: memory.files, painter: () => deps, refresh });
  // Son bakıştan beri yapılanlar.
  const taken = () => memory.log.splice(0);
  return { ...memory, writer, refresh, taken };
}
// Diskte request'in özeti yazılı.
async function written(...requests: WidgetRequest[]) {
  const kit = setup();
  for (const request of requests) {
    await kit.writer.write(request);
  }
  kit.taken();
  return kit;
}
const WRITES = /^(?:yaz|sil|adlandır|klasörü|çiz)/;

function deferred() {
  let release: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { opened, release: () => release() };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('yazım', () => {
  it('ilk yazımda önce resimler, sonra özet yazılır; en son widget yenilenir', async () => {
    const { writer, disk, taken } = setup();
    await writer.write(A);
    const { light, dark } = mapsOf(A);
    expect(taken()).toEqual(['listele', 'çiz', `yaz ${light}`, 'çiz', `yaz ${dark}`, 'yaz ozet.yeni.json', 'adlandır ozet.yeni.json → ozet.json', 'yenile']);
    expect([...disk.keys()].sort()).toEqual([light, dark, 'ozet.json'].sort());
    expect(disk.get('ozet.json')).toBe(textOf(A));
  });

  it('iller değişince yeni resimler → yeni özet → eskinin silinmesi → ad → yenileme; eski ozet.json’un üstüne ad değiştirilmez', async () => {
    const { writer, taken } = await written(A);
    await writer.write(B);
    const { light, dark } = mapsOf(B);
    expect(taken()).toEqual([
      'listele', 'oku ozet.json', 'çiz', `yaz ${light}`, 'çiz', `yaz ${dark}`,
      'yaz ozet.yeni.json', 'sil ozet.json', 'adlandır ozet.yeni.json → ozet.json', 'yenile',
    ]);
  });

  it('bir önceki özetin resimleri bir yazım boyunca durur, daha eskiler yenilemeden sonra silinir', async () => {
    const { writer, disk, taken } = await written(A, B);
    const images = () => [...disk.keys()].filter((name) => name.endsWith('.png')).sort();
    const namesOf = (...requests: WidgetRequest[]) => requests.flatMap((request) => Object.values(mapsOf(request))).sort();
    expect(images()).toEqual(namesOf(A, B));
    await writer.write(C);
    expect(images()).toEqual(namesOf(B, C));
    const log = taken();
    expect(log.slice(log.indexOf('yenile') + 1).sort()).toEqual(namesOf(A).map((name) => `sil ${name}`));
  });

  it('il kümesi aynıysa resim çizilmez: yalnızca özet yenilenir', async () => {
    const { writer, disk, taken } = await written(A);
    for (const request of [requestOf(A.journal, { theme: 'dark' }), requestOf(A.journal, { today: '2026-12-25' })]) {
      await writer.write(request);
      expect(taken()).toEqual(['listele', 'oku ozet.json', 'yaz ozet.yeni.json', 'sil ozet.json', 'adlandır ozet.yeni.json → ozet.json', 'yenile']);
      expect(disk.get('ozet.json')).toBe(textOf(request));
    }
  });
});

describe('aynı içerik', () => {
  it('ikinci istek hiçbir işlem yapmaz; defterin widget’ta görünmeyen değişikliği de', async () => {
    const { writer, taken } = await written(A);
    await writer.write(A);
    await writer.write(requestOf(addVisit(A.journal, 'yer', recordKeys(23, 'yer')[1].slice('yer:'.length), '2026-12-20')));
    expect(taken()).toEqual([]);
  });

  it('uygulama yeniden açılınca var olan özet okunup karşılaştırılır: dosya yazılmaz, resim çizilmez, widget bir kez yenilenir', async () => {
    const { disk } = await written(A);
    const { writer, taken } = setup(disk);
    await writer.write(A);
    expect(taken()).toEqual(['listele', 'oku ozet.json', 'yenile']);
    await writer.write(A);
    expect(taken()).toEqual([]);
  });

  it.each(['light', 'dark'] as const)('%s resim yoksa yalnızca o çizilir ve özet yeniden yazılır', async (missing) => {
    const { disk } = await written(A);
    const names = mapsOf(A);
    disk.delete(names[missing]);
    const { writer, log } = setup(disk);
    await writer.write(A);
    expect(log.filter((step) => WRITES.test(step))).toEqual([
      'çiz', `yaz ${names[missing]}`, 'yaz ozet.yeni.json', 'sil ozet.json', 'adlandır ozet.yeni.json → ozet.json',
    ]);
    expect(disk.has(names[missing])).toBe(true);
  });

  it.each([
    ['boş', ''],
    ['yarım', '{"v":1,"theme":"li'],
    ['başka sürüm', '{"v":2,"mapLight":"harita-acik-1.png","mapDark":"harita-koyu-1.png"}'],
    ['başka dosyayı anan', '{"v":1,"mapLight":"../defter.json","mapDark":"harita-koyu-1.png"}'],
    ['nesne olmayan', 'null'],
  ])('%s ozet.json yok sayılır ve baştan yazılır', async (_, text) => {
    const { writer, disk, log } = setup(new Map([['ozet.json', text]]));
    await writer.write(A);
    expect(disk.get('ozet.json')).toBe(textOf(A));
    expect(log).toContain('sil ozet.json');
    expect([...disk.keys()].sort()).toEqual([...Object.values(mapsOf(A)), 'ozet.json'].sort());
  });
});

describe('eşzamanlı istekler', () => {
  it('yazım sürerken gelenler bitince tek yazımda, en son istekle yazılır; her istek kendi işi bitince çözülür', async () => {
    const { writer, hooks, refresh, disk } = setup();
    const gates = [deferred(), deferred()];
    hooks.before = (step) => (step === 'yenile' ? gates[refresh.mock.calls.length - 1].opened : undefined);
    const done: string[] = [];
    const first = writer.write(A).then(() => done.push('A'));
    await settle();
    const second = writer.write(B).then(() => done.push('B'));
    const third = writer.write(C).then(() => done.push('C'));
    await settle();
    expect(done).toEqual([]);
    expect(disk.get('ozet.json')).toBe(textOf(A));
    gates[0].release();
    await first;
    await settle();
    expect(done).toEqual(['A']);
    expect(disk.get('ozet.json')).toBe(textOf(C));
    gates[1].release();
    await Promise.all([second, third]);
    expect(done).toEqual(['A', 'B', 'C']);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(Object.values(mapsOf(B)).some((name) => disk.has(name))).toBe(false);
  });

  it('aynı anda gelen iki eş istek tek yazım olur', async () => {
    const { writer, log, refresh } = setup();
    await Promise.all([writer.write(A), writer.write(A)]);
    const afterStart = writer.write(B);
    await Promise.resolve();
    await Promise.all([afterStart, writer.write(B)]);
    expect(log.filter((step) => step === 'yaz ozet.yeni.json')).toHaveLength(2);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('süren yazımın hatası yalnızca onu isteyene döner; bekleyen istek yine yazılır', async () => {
    const { writer, hooks, disk } = setup();
    hooks.before = (step) => {
      if (step === 'yaz ozet.yeni.json') {
        hooks.before = () => {};
        throw new Error('yer yok');
      }
    };
    const first = writer.write(A);
    const outcome = expect(first).rejects.toThrow('yer yok');
    await settle();
    const second = writer.write(B);
    await outcome;
    await expect(second).resolves.toBeUndefined();
    expect(disk.get('ozet.json')).toBe(textOf(B));
  });
});

describe('hatalar', () => {
  const STEPS = [
    'listele', `yaz ${mapsOf(B).light}`, `yaz ${mapsOf(B).dark}`, 'yaz ozet.yeni.json', 'sil ozet.json', 'adlandır ozet.yeni.json → ozet.json', 'yenile',
  ];

  it.each(STEPS)('%s: hata isteyene döner, sonraki istek yeniden dener', async (failing) => {
    const { writer, hooks, disk, refresh } = await written(A);
    hooks.before = (step) => {
      if (step === failing) {
        throw new Error('sahte hata');
      }
    };
    await expect(writer.write(B)).rejects.toThrow('sahte hata');
    const shown = readAsWidget(disk);
    expect([textOf(A), textOf(B)]).toContain(shown?.text);
    refresh.mockClear();
    hooks.before = () => {};
    await writer.write(B);
    expect(disk.get('ozet.json')).toBe(textOf(B));
    expect(disk.has('ozet.yeni.json')).toBe(false);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('yalnızca yenileme hata verdiyse aynı istek dosya yazmadan yeniden yeniler', async () => {
    const { writer, refresh, taken } = setup();
    refresh.mockRejectedValueOnce(new Error('eklenti'));
    await expect(writer.write(A)).rejects.toThrow('eklenti');
    taken();
    await writer.write(A);
    expect(taken()).toEqual(['listele', 'oku ozet.json', 'yenile']);
  });

  it('eski resim silinemezse yazım yine başarılıdır; kalan resim sonraki yazımda silinir', async () => {
    const { writer, hooks, disk } = await written(A, B);
    hooks.before = (step) => {
      if (step.startsWith('sil harita-')) {
        throw new Error('silinemedi');
      }
    };
    await expect(writer.write(C)).resolves.toBeUndefined();
    expect(disk.has(mapsOf(A).light)).toBe(true);
    hooks.before = () => {};
    await writer.write(requestOf(EMPTY_JOURNAL));
    expect(disk.has(mapsOf(A).light)).toBe(false);
  });

  it('okunamayan ozet.json baştan yazılır', async () => {
    const { disk } = await written(A);
    const { writer, hooks } = setup(disk);
    hooks.before = (step) => {
      if (step === 'oku ozet.json') {
        throw new Error('okunamadı');
      }
    };
    await writer.write(B);
    expect(disk.get('ozet.json')).toBe(textOf(B));
  });
});

describe('silme', () => {
  it('klasörü siler; sonraki aynı istek baştan yazar', async () => {
    const { writer, disk, taken } = await written(A);
    await writer.clear();
    expect(taken()).toEqual(['klasörü sil']);
    expect(disk.size).toBe(0);
    await writer.write(A);
    expect(disk.get('ozet.json')).toBe(textOf(A));
    expect(Object.values(mapsOf(A)).every((name) => disk.has(name))).toBe(true);
  });

  it('süren yazımla çakışmaz: önce yazım biter, sonra silinir', async () => {
    const { writer, hooks, disk, log } = setup();
    const gate = deferred();
    hooks.before = (step) => (step === 'yaz ozet.yeni.json' ? gate.opened : undefined);
    const write = writer.write(A);
    await settle();
    const clear = writer.clear();
    await settle();
    expect(log).not.toContain('klasörü sil');
    gate.release();
    await Promise.all([write, clear]);
    expect(log.slice(-2)).toEqual(['yenile', 'klasörü sil']);
    expect(disk.size).toBe(0);
  });

  it('silmeden sonra gelen istek, silmeden önce bekleyenle birleşmez: dosyalar silmenin ardından yazılır', async () => {
    const { writer, hooks, disk } = setup();
    const gate = deferred();
    hooks.before = (step) => (step === 'yenile' ? gate.opened : undefined);
    const requests = [writer.write(A)];
    await settle();
    requests.push(writer.write(B), writer.clear(), writer.write(C));
    gate.release();
    await Promise.all(requests);
    expect(disk.get('ozet.json')).toBe(textOf(C));
    expect(Object.values(mapsOf(C)).every((name) => disk.has(name))).toBe(true);
  });

  it('silme hata verirse isteyene döner; sonraki yazım diskteki hâlden sürer', async () => {
    const { writer, hooks, disk } = await written(A);
    hooks.before = (step) => {
      if (step === 'klasörü sil') {
        throw new Error('silinemedi');
      }
    };
    await expect(writer.clear()).rejects.toThrow('silinemedi');
    await writer.write(B);
    expect(disk.get('ozet.json')).toBe(textOf(B));
  });
});

it('örnek defterin özeti ve iki resmi yazılır', async () => {
  const { writer, disk } = setup();
  await writer.write(requestOf(SAMPLE_JOURNAL));
  expect(readAsWidget(disk)?.text).toBe(textOf(requestOf(SAMPLE_JOURNAL)));
  expect(disk.size).toBe(3);
});
