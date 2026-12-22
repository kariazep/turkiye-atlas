// F1-04 ekranları: işaret düğmesi, kayıt ayrıntısındaki işaret bölümü, Defterim, ilerleme, alt gezinme, kaydetme hatası.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { countRecords, getAtlas, venuesForFood } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { LOADING_STATE, readyState, type JournalNotice, type JournalState } from '../lib/journal/controller';
import { addMark, setMarkNote } from '../lib/journal/compat';
import { EMPTY_JOURNAL, todayIso, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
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
const atlas = getAtlas(23) as AtlasFile;
// Elazığ atlasının toplam kayıt sayısı (yer, lezzet, mekân).
const ELAZIG_TOTAL = countRecords(atlas).total;

const KALE = '23-harput-kalesi';
const KOFTE = '23-harput-koftesi';
const VENUE = venuesForFood(atlas, KOFTE)[0].id;

const journal: Journal = setMarkNote(
  [
    ['yer', KALE, '2026-10-01'],
    ['lezzet', KOFTE, '2026-10-05'],
    ['mekan', VENUE, '2026-09-30'],
  ].reduce((j, [type, id, date]) => addMark(j, type as RecordType, id, date), EMPTY_JOURNAL),
  'yer',
  KALE,
  'Gün batımında çık; surlar güzel.',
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
          : `${item.name}: işaretle ya da istek listene ekle`;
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

describe('kayıt ayrıntısındaki işaret bölümü', () => {
  it('işaretsiz: tek düğme, Gittim ya da Yedim; tarih ve not yok', () => {
    const cases: [RecordType, string, string][] = [
      ['yer', '23-hazar-golu', 'Gittim'],
      ['lezzet', '23-palu-tava', 'Yedim'],
      ['mekan', atlas.venues.find((v) => v.id !== VENUE)?.id ?? '', 'Gittim'],
    ];
    for (const [type, id, word] of cases) {
      const markup = render(<RecordScreen province={elazig} type={type} id={id} />);
      expect(markup, id).toContain(`>${word}</span></button>`);
      expect(markup).not.toContain('type="date"');
      expect(markup).not.toContain('<textarea');
      expect(markup).not.toContain(esc(strings.mark.remove));
    }
  });

  it('işaretli: tarih alanı, not, kaldırma düğmesi', () => {
    const markup = render(<RecordScreen province={elazig} type="yer" id={KALE} />);
    expect(markup).toContain(`>${esc(strings.mark.word.yer)}</span></div>`);
    expect(markup).toContain(esc(strings.mark.dateLabel));
    expect(markup).toContain(esc(strings.mark.noteLabel));
    const dateInput = /<input [^>]*type="date"[^>]*>/.exec(markup)?.[0] ?? '';
    expect(dateInput).toContain('value="2026-10-01"');
    expect(dateInput).toContain(`max="${todayIso(new Date())}"`);
    const textarea = /<textarea [^>]*>([\s\S]*?)<\/textarea>/.exec(markup);
    expect(textarea?.[0]).toContain('maxLength="500"');
    expect(textarea?.[0]).toContain(`placeholder="${esc(strings.mark.notePlaceholder)}"`);
    expect(textarea?.[1]).toBe(esc('Gün batımında çık; surlar güzel.'));
    expect(markup).toContain(`>${esc(strings.mark.remove)}</button>`);
    expect(markup).not.toContain(esc(strings.mark.removeWarning));
    // Etiketler alanlara bağlı.
    const dateId = /id="([^"]+)"[^>]*type="date"/.exec(markup)?.[1];
    expect(markup).toContain(`for="${dateId}"`);
  });

  it('lezzet işaretliyse "Yedim" yazar', () => {
    const markup = render(<RecordScreen province={elazig} type="lezzet" id={KOFTE} />);
    expect(markup).toContain(`>${esc('Yedim')}</span></div>`);
    expect(markup).toContain('value="2026-10-05"');
  });

  it('yüklenirken işaret düğmesi kapalıdır', () => {
    const markup = render(<RecordScreen province={elazig} type="yer" id={KALE} />, LOADING_STATE);
    const tag = buttons(markup).find((t) => t.includes('w-full') && t.includes('gap-inline'));
    expect(tag).toContain('disabled=""');
  });
});

describe('Defterim ekranı', () => {
  it('boş defter: başlık, açıklama ve iller bağlantısı', () => {
    const markup = render(<JournalScreen />, readyState(EMPTY_JOURNAL));
    expect(markup).toContain('0 İŞARET');
    expect(markup).toContain(`>${esc(strings.journal.title)}</h1>`);
    expect(markup).toContain(esc(strings.journal.emptyTitle));
    expect(markup).toContain(esc(strings.journal.emptyBody));
    expect(mainRegion(markup)).toContain(`href="#/iller"`);
    expect(markup).toContain(esc(strings.journal.goToProvinces));
    // Geri düğmesi yok.
    expect(markup).not.toContain(`aria-label="${esc(strings.nav.back)}"`);
  });

  it('işaretler: sayaçlar ve en yeni önce liste; tarih GG.AA.YYYY, not görünür, düğme yok', () => {
    const ghost = addMark(journal, 'yer', '23-kaldirilan-yer', '2026-12-01');
    const markup = render(<JournalScreen />, readyState(ghost));
    expect(markup).toContain('3 İŞARET');
    for (const label of Object.values(strings.journal.counters)) {
      expect(markup).toContain(`>${esc(label)}</dt>`);
    }
    const values = [...markup.matchAll(/<dd [^>]*>(\d+)<\/dd>/g)].map((m) => m[1]);
    expect(values).toEqual(['1', '1', '1', '1']);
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

  it('bildirim metinleri kart metniyle aynı', () => {
    expect(strings.journal.notices['from-new']).toBe(
      'Kayıt dosyası son açılışta tam yazılamamış; bir önceki sağlam kopya yüklendi.',
    );
    expect(strings.journal.notices['corrupt-set-aside']).toBe(
      'Kayıt dosyası okunamadı. Eski dosya silinmedi, ayrı bir adla saklandı; defter boş başlatıldı.',
    );
    expect(strings.journal.notices['migration-blocked']).toBe(
      'Defter yeni biçime geçirilemedi: eski dosyanın kopyası yazılamadı. Kayıtların duruyor ama değişiklikler kaydedilmiyor. Uygulamayı kapatıp yeniden aç.',
    );
  });

  it('istekli kayıt listede istek dairesiyle görünür; ayrıntıda ve Defterim\'de işaretsiz sayılır, listelenmez', () => {
    const wished: Journal = { ...EMPTY_JOURNAL, entries: { [`yer:${KALE}`]: { wish: '2026-12-01' } } };
    expect(render(<RecordScreen province={elazig} type="yer" id={KALE} />, readyState(wished))).toBe(
      render(<RecordScreen province={elazig} type="yer" id={KALE} />, readyState(EMPTY_JOURNAL)),
    );
    const province = render(<ProvinceScreen province={elazig} section="gezilecek" />, readyState(wished));
    expect(buttonWithLabel(province, strings.mark.wishedLabel(recordName('yer', KALE)))).toContain('border-accent');
    expect(province).toContain(esc('Gezilen 0/27'));
    expect(render(<JournalScreen />, readyState(wished))).toBe(render(<JournalScreen />, readyState(EMPTY_JOURNAL)));
  });

  // En yeni ziyaret dizinin başında da sonunda da olabilir.
  const newest = { date: '2026-08-14', note: 'yeni not' };
  const oldest = { date: '2025-05-03', note: 'eski not' };
  for (const [order, visits] of [['başta', [newest, oldest]], ['sonda', [oldest, newest]]] as const) {
    it(`çok ziyaretli kayıtta en yeni ziyaretin tarihi ve notu görünür (dizide ${order})`, () => {
      const many: Journal = { ...EMPTY_JOURNAL, entries: { [`yer:${KALE}`]: { visits } } };
      for (const node of [<JournalScreen />, <RecordScreen province={elazig} type="yer" id={KALE} />]) {
        const markup = render(node, readyState(many));
        expect(markup).toContain('yeni not');
        expect(markup).not.toContain('eski not');
      }
      expect(render(<JournalScreen />, readyState(many))).toContain('14.08.2026');
      expect(render(<RecordScreen province={elazig} type="yer" id={KALE} />, readyState(many))).toContain('value="2026-08-14"');
    });
  }
});

describe('ilerleme', () => {
  it('il sayfası gerçek sayıları ve çubuğu gösterir', () => {
    const markup = render(<ProvinceScreen province={elazig} section="gezilecek" />);
    expect(markup).toContain(esc('Gezilen 1/27 · Tadılan 1/19 · Mekân 1/10'));
    // 3 / 56 = %5
    expect(markup).toContain('aria-valuenow="5"');
    expect(markup).toContain('width:5%');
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
