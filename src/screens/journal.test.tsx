// F1-04 ekranları: işaret düğmesi, Defterim, ilerleme, alt gezinme, kaydetme hatası.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ELAZIG_COUNT } from '../data/atlas/elazigCount.testHelper';
import { atlasByPlate } from '../data/atlas/index.ts';
import { countRecords, getAtlas, venuesForFood } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { LOADING_STATE, createJournalController, readyState, type JournalNotice, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, serializeJournal, updateVisit, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { CURRENT_FILE, NEW_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import type { RecordType } from '../lib/route';
import { strings } from '../strings';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { RecordScreen } from './RecordScreen';

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

const elazig = provinces[22] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
// Elazığ atlasının toplam kayıt sayısı (yer, lezzet, mekân).
const ELAZIG_TOTAL = countRecords(atlas).total;

const KALE = '23-harput-kalesi';
const KOFTE = '23-harput-koftesi';
const VENUE = venuesForFood(atlas, KOFTE)[0].id;

const journal: Journal = updateVisit(
  [
    ['yer', KALE, '2026-10-01'],
    ['lezzet', KOFTE, '2026-10-05'],
    ['mekan', VENUE, '2026-09-30'],
  ].reduce((j, [type, id, date]) => addVisit(j, type as RecordType, id, date), EMPTY_JOURNAL),
  'yer',
  KALE,
  0,
  { note: 'Gün batımında çık; surlar güzel.' },
  '2026-10-05',
);

function render(node: ReactNode, state: JournalState = readyState(journal)): string {
  return renderToStaticMarkup(<JournalProvider initialState={state}>{node}</JournalProvider>);
}

function buttons(markup: string): string[] {
  return [...markup.matchAll(/<button [^>]*>/g)].map((m) => m[0]);
}

function buttonWithLabel(markup: string, label: string): string | undefined {
  return buttons(markup).find((tag) => tag.includes(`aria-label="${esc(label)}"`));
}

function recordName(type: RecordType, id: string): string {
  const list = type === 'yer' ? atlas.places : type === 'lezzet' ? atlas.foods : atlas.venues;
  return list.find((item) => item.id === id)?.name ?? '';
}

// Ekranın kendi içeriği (<main>); alt gezinme dışarıda kalır.
function mainRegion(markup: string): string {
  const start = markup.indexOf('<main');
  const end = markup.indexOf('</main>');
  expect(start).toBeGreaterThanOrEqual(0);
  return markup.slice(start, end);
}

function bottomNav(markup: string): string {
  const match = /<nav data-bottom-nav=""[^>]*>[\s\S]*?<\/nav>/.exec(markup);
  expect(match).not.toBeNull();
  return match?.[0] ?? '';
}

function activeNavHref(markup: string): string[] {
  return [...bottomNav(markup).matchAll(/<a [^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => tag.includes('aria-current="page"'))
    .map((tag) => /href="([^"]*)"/.exec(tag)?.[1] ?? '');
}

// Yakınımda'daki günün kaydı tarihe bağlıdır.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('liste satırındaki işaret düğmesi', () => {
  const cases: { section: 'gezilecek' | 'lezzetler' | 'mekanlar'; type: RecordType; items: { id: string; name: string }[]; verb: string }[] = [
    { section: 'gezilecek', type: 'yer', items: atlas.places, verb: 'gittim' },
    { section: 'lezzetler', type: 'lezzet', items: atlas.foods, verb: 'yedim' },
    { section: 'mekanlar', type: 'mekan', items: atlas.venues, verb: 'gittim' },
  ];

  for (const { section, type, items, verb } of cases) {
    it(`${section}: her satırda düğme; işaretli ve işaretsiz adlar; dokununca işaret sayfası açılır`, () => {
      const markup = render(<ProvinceScreen province={elazig} section={section} />);
      const marked = items.filter((item) => journal.entries[`${type}:${item.id}`]);
      expect(marked).toHaveLength(1);
      for (const item of items) {
        const isMarked = marked.includes(item);
        const label = isMarked
          ? `${item.name}: ${verb} olarak işaretli, seçenekleri aç`
          : `${item.name}: işaretle ya da İstediklerine ekle`;
        expect(label).toBe(isMarked ? strings.mark.markedLabel(item.name, type) : strings.mark.markLabel(item.name));
        const tag = buttonWithLabel(markup, label);
        expect(tag, item.id).toBeDefined();
        expect(tag).toContain('aria-haspopup="dialog"');
        expect(tag).not.toContain('aria-pressed');
        expect(tag).not.toContain('disabled');
        expect(tag).toContain(isMarked ? 'bg-accent' : 'border-ink');
      }
      expect(buttons(markup).filter((tag) => tag.includes('aria-haspopup="dialog"'))).toHaveLength(items.length);
    });
  }

  it('düğme bağlantının içinde değildir; metin bölümü tek bağlantıdır', () => {
    const markup = render(<ProvinceScreen province={elazig} section="gezilecek" />);
    const anchors = [...markup.matchAll(/<a [^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
    expect(anchors.length).toBeGreaterThan(0);
    for (const anchor of anchors) {
      expect(anchor).not.toContain('<button');
    }
    // İşaretli satırda onay simgesi var.
    expect(markup).toContain('M5 12.5l4.5 4.5L19 7.5');
  });

  it('defter yüklenirken düğmeler kapalıdır', () => {
    const markup = render(<ProvinceScreen province={elazig} section="gezilecek" />, LOADING_STATE);
    const markButtons = buttons(markup).filter((tag) => tag.includes('aria-haspopup="dialog"'));
    expect(markButtons).toHaveLength(atlas.places.length);
    for (const tag of markButtons) {
      expect(tag).toContain('disabled=""');
    }
  });

  it('"Nerede yenir" mekân satırlarında da düğme vardır (gittim)', () => {
    const markup = render(<RecordScreen province={elazig} type="lezzet" id={KOFTE} />);
    for (const venue of venuesForFood(atlas, KOFTE)) {
      const label = venue.id === VENUE ? strings.mark.markedLabel(venue.name, 'mekan') : strings.mark.markLabel(venue.name);
      expect(buttonWithLabel(markup, label), venue.id).toBeDefined();
    }
  });
});

describe('Defterim ekranı', () => {
  it('boş defter: başlık, açıklama ve iller bağlantısı', () => {
    const markup = render(<JournalScreen />, readyState(EMPTY_JOURNAL));
    expect(markup).toContain('>0 İŞARET · 0 İSTEK</p>');
    expect(markup).toContain(`>${esc(strings.journal.title)}</h1>`);
    expect(markup).toContain(esc(strings.journal.emptyTitle));
    expect(markup).toContain(esc(strings.journal.emptyBody));
    expect(mainRegion(markup)).toContain(`href="#/iller"`);
    expect(markup).toContain(esc(strings.journal.goToProvinces));
    // Geri düğmesi yok.
    expect(markup).not.toContain(`aria-label="${esc(strings.nav.back)}"`);
  });

  it('işaretler: sayaçlar ve en yeni önce liste; tarih GG.AA.YYYY, not görünür, düğme yok', () => {
    const ghost = addVisit(journal, 'yer', '23-kaldirilan-yer', '2026-12-01');
    const markup = render(<JournalScreen />, readyState(ghost));
    expect(markup).toContain('>3 İŞARET · 0 İSTEK</p>');
    for (const label of Object.values(strings.journal.counters)) {
      expect(markup).toContain(`>${esc(label)}</dt>`);
    }
    const values = [...markup.matchAll(/<dd [^>]*>(\d+)<\/dd>/g)].map((m) => m[1]);
    expect(values).toEqual(['1', '1', '1', '1', '0']);
    const listMatch = /<ul aria-label="İşaretlediklerin"[^>]*>([\s\S]*?)<\/ul>/.exec(markup);
    const list = listMatch?.[1] ?? '';
    const links = [...list.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(links).toEqual([
      `#/il/23/lezzet/${KOFTE}`,
      `#/il/23/yer/${KALE}`,
      `#/il/23/mekan/${VENUE}`,
    ]);
    expect(list).toContain(esc(`Elazığ · Lezzetler · 05.10.2026`));
    expect(list).toContain(esc(`Elazığ · Gezilecek · 01.10.2026`));
    expect(list).toContain(esc(`Elazığ · Mekânlar · 30.09.2026`));
    expect(list).toContain(esc('Gün batımında çık; surlar güzel.'));
    expect(list).toContain(esc(recordName('mekan', VENUE)));
    expect(list).not.toContain('<button');
    expect(markup).not.toContain(esc(strings.journal.emptyTitle));
  });

  it('yüklenirken yalnızca başlık: boş defter görünmez', () => {
    const markup = render(<JournalScreen />, LOADING_STATE);
    expect(markup).toContain(`>${esc(strings.journal.title)}</h1>`);
    expect(markup).not.toContain(esc(strings.journal.emptyTitle));
    expect(markup).not.toContain('İŞARET');
    expect(markup).not.toContain('<dl');
  });

  const notices: JournalNotice[] = ['from-new', 'from-previous', 'corrupt-set-aside', 'load-failed', 'migration-blocked'];
  for (const notice of notices) {
    it(`kurtarma bildirimi: ${notice}`, () => {
      const markup = render(<JournalScreen />, readyState(EMPTY_JOURNAL, notice));
      expect(markup).toContain(esc(strings.journal.notices[notice]));
    });
  }

  it('asıl dosyanın yanında daha yeni dosya kalmışsa açılışta yeni dosyadan yükleme uyarısı çıkar', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(EMPTY_JOURNAL), [NEW_FILE]: serializeJournal(journal) });
    const controller = createJournalController({ storage: createJournalStorage(memory) });
    await controller.load();
    const markup = render(<JournalScreen />, controller.getState());
    controller.dispose();
    expect(markup).toContain(esc(strings.journal.notices['from-new']));
    expect(markup).toContain('>3 İŞARET · 0 İSTEK</p>');
  });

  it('bildirim metinleri kart metniyle aynı', () => {
    expect(strings.journal.notices['from-new']).toBe(
      'Son kayıt yarıda kesilmiş; yazılan son kopya yüklendi.',
    );
    expect(strings.journal.notices['from-previous']).toBe(
      'Kayıt dosyası son açılışta tam yazılamamış; bir önceki sağlam kopya yüklendi.',
    );
    expect(strings.journal.notices['from-new']).not.toBe(strings.journal.notices['from-previous']);
    expect(strings.journal.notices['corrupt-set-aside']).toBe(
      'Kayıt dosyası okunamadı. Eski dosya silinmedi; Ayarlar’daki “Eski kopyalar” ekranında duruyor. Defter boş başlatıldı.',
    );
    expect(strings.journal.notices['migration-blocked']).toBe(
      'Defter yeni biçime geçirilemedi: eski dosyanın kopyası yazılamadı. Kayıtların duruyor ama değişiklikler kaydedilmiyor. Uygulamayı kapatıp yeniden aç.',
    );
  });

  it('istekli kayıt listede istek dairesiyle görünür; Defterim\'de işaretsiz sayılır, istek olarak listelenir', () => {
    const wished: Journal = { ...EMPTY_JOURNAL, entries: { [`yer:${KALE}`]: { wish: '2026-12-01' } } };
    const province = render(<ProvinceScreen province={elazig} section="gezilecek" />, readyState(wished));
    expect(buttonWithLabel(province, strings.mark.wishedLabel(recordName('yer', KALE)))).toContain('border-accent');
    expect(province).toContain(esc('Gezilen 0/27'));
    const screen = render(<JournalScreen />, readyState(wished));
    expect(screen).toContain('>0 İŞARET · 1 İSTEK</p>');
    expect(screen).not.toContain('<ul aria-label="İşaretlediklerin"');
    expect(screen).toContain('<ul aria-label="İstediklerim"');
  });

  // En yeni ziyaret dizinin başında da sonunda da olabilir.
  const newest = { date: '2026-08-14', note: 'yeni not' };
  const oldest = { date: '2025-05-03', note: 'eski not' };
  for (const [order, visits] of [['başta', [newest, oldest]], ['sonda', [oldest, newest]]] as const) {
    it(`çok ziyaretli kayıtta en yeni ziyaretin tarihi ve notu görünür (dizide ${order})`, () => {
      const many: Journal = { ...EMPTY_JOURNAL, entries: { [`yer:${KALE}`]: { visits } } };
      const markup = render(<JournalScreen />, readyState(many));
      expect(markup).toContain('yeni not');
      expect(markup).not.toContain('eski not');
      expect(markup).toContain('14.08.2026');
    });
  }
});

describe('ilerleme', () => {
  it('il sayfası gerçek sayıları ve çubuğu gösterir', () => {
    const markup = render(<ProvinceScreen province={elazig} section="gezilecek" />);
    const { places, foods, venues } = ELAZIG_COUNT;
    expect(markup).toContain(esc(`Gezilen 1/${places} · Tadılan 1/${foods} · Mekân 1/${venues}`));
    // Bir yer ve bir lezzetin payı, en yakın tam yüzde; mekân katılmaz.
    const percent = Math.round(200 / (places + foods));
    expect(markup).toContain(`aria-valuenow="${percent}"`);
    expect(markup).toContain(`width:${percent}%`);
  });

  it('il sayfasının çubuğu: yalnızca mekân işaretliyse 0, yer ve lezzetlerin hepsi işaretliyse 100; mekân sayısı yazar', () => {
    const { places, foods, venues } = atlas;
    const page = (keys: string[]) =>
      render(
        <ProvinceScreen province={elazig} section="gezilecek" />,
        readyState({ ...EMPTY_JOURNAL, entries: Object.fromEntries(keys.map((key) => [key, { visits: [{ date: '2026-08-14' }] }])) }),
      );
    const onlyVenues = page(venues.map(({ id }) => `mekan:${id}`));
    expect(onlyVenues).toContain('aria-valuenow="0"');
    expect(onlyVenues).toContain(`Mekân ${venues.length}/${venues.length}`);
    const withoutVenues = page([...places.map(({ id }) => `yer:${id}`), ...foods.map(({ id }) => `lezzet:${id}`)]);
    expect(withoutVenues).toContain('aria-valuenow="100"');
    expect(withoutVenues).toContain(`Mekân 0/${venues.length}`);
  });

  it('iller listesi: işaret varsa "6/56" biçimi, yoksa kayıt sayısı', () => {
    expect(render(<ProvincesScreen />)).toContain(esc(`Doğu Anadolu · 3/${ELAZIG_TOTAL}`));
    const empty = render(<ProvincesScreen />, readyState(EMPTY_JOURNAL));
    expect(empty).toContain(esc(`Doğu Anadolu · ${ELAZIG_TOTAL} kayıt`));
    expect(empty).not.toContain(esc(`Doğu Anadolu · 0/${ELAZIG_TOTAL}`));
  });
});

describe('alt gezinme', () => {
  it('her ekranda var; dört öğe; Yakınımda, İller, Harita ya da Defterim etkin', () => {
    const screens: [string, string][] = [
      [render(<NearbyScreen />), '#/'],
      [render(<ProvincesScreen />), '#/iller'],
      [render(<ProvinceScreen province={elazig} section="lezzetler" />), '#/iller'],
      [render(<RecordScreen province={elazig} type="yer" id={KALE} />), '#/iller'],
      [render(<RecordScreen province={elazig} type="yer" id="olmayan" />), '#/iller'],
      [render(<JournalScreen />), '#/defterim'],
      [render(<MapScreen />), '#/harita'],
    ];
    for (const [markup, active] of screens) {
      const nav = bottomNav(markup);
      expect(nav).toContain(`aria-label="${esc(strings.nav.mainLabel)}"`);
      expect(nav).toContain('grid-cols-4');
      expect([...nav.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual(['#/', '#/iller', '#/harita', '#/defterim']);
      // Tasarım belgesindeki sıra: Yakınımda · İller · Harita · Defterim.
      expect([...nav.matchAll(/<\/svg>([^<]*)<\/a>/g)].map((m) => m[1])).toEqual(
        [strings.nav.nearby, strings.nav.provinces, strings.nav.map, strings.nav.journal].map(esc),
      );
      expect(nav).toContain(`>${esc(strings.nav.nearby)}</a>`);
      expect(nav).toContain(`>${esc(strings.nav.provinces)}</a>`);
      expect(nav).toContain(`>${esc(strings.nav.map)}</a>`);
      expect(nav).toContain(`>${esc(strings.nav.journal)}</a>`);
      expect(activeNavHref(markup)).toEqual([active]);
    }
  });

  it('içerik alt gezinmenin arkasında kalmasın diye ekran gövdesi alttan boşluk bırakır', () => {
    for (const markup of [render(<ProvincesScreen />), render(<JournalScreen />)]) {
      expect(/<main [^>]*class="[^"]*pb-\[calc\(var\(--spacing-bottom-nav\)\+env\(safe-area-inset-bottom\)\)\]/.test(markup)).toBe(true);
    }
  });
});

describe('kaydetme hatası çubuğu', () => {
  it('hata durumunda görünür, yeniden dene düğmesiyle', () => {
    const markup = render(<ProvincesScreen />, { ...readyState(journal), saveState: 'error' });
    expect(markup).toContain('role="alert"');
    expect(markup).toContain(esc(strings.journal.saveFailed));
    expect(markup).toContain(`>${esc(strings.journal.retrySave)}</button>`);
  });

  it('hata yokken görünmez', () => {
    for (const saveState of ['idle', 'saving'] as const) {
      const markup = render(<JournalScreen />, { ...readyState(journal), saveState });
      expect(markup).not.toContain('role="alert"');
      expect(markup).not.toContain(esc(strings.journal.saveFailed));
    }
  });
});
