// F1-09: ekran durumları ve küçük ekran (360 CSS piksel). Sunucu tarafı çizimle; görünüm telefonda ayrıca denenir.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SECTIONS, type Section } from '../lib/route';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen, SectionList } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { BackupButton, SettingsScreen } from './SettingsScreen';
import { SourcesScreen } from './SourcesScreen';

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
const marked = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');

function render(node: ReactNode, state: JournalState = readyState(marked)): string {
  return renderToStaticMarkup(
    <JournalProvider initialState={state}>
      <SearchProvider store={createSearchStore()}>{node}</SearchProvider>
    </JournalProvider>,
  );
}

function mainTag(markup: string): string {
  return /<main [^>]*>/.exec(markup)?.[0] ?? '';
}

function classesOf(tag: string): string[] {
  return (/class="([^"]*)"/.exec(tag)?.[1] ?? '').split(/\s+/);
}

// İçeriği olmayan il ("hazırlanıyor") bu listede yok; aynı beklentiler preparing.test.tsx'te, atlas modülü
// taklit edilerek denenir.
const SCREENS: [string, ReactNode][] = [
  ['Yakınımda', <NearbyScreen />],
  ['İller', <ProvincesScreen />],
  ['İl sayfası', <ProvinceScreen province={elazig} section="gezilecek" />],
  ['Kayıt ayrıntısı', <RecordScreen province={elazig} type="yer" id="23-harput-kalesi" />],
  ['Kayıt bulunamadı', <RecordScreen province={elazig} type="yer" id="yok" />],
  ['Harita', <MapScreen />],
  ['Defterim', <JournalScreen />],
  ['Ara', <SearchScreen />],
  ['Ayarlar', <SettingsScreen />],
  ['Kaynaklar', <SourcesScreen />],
];

// Yakınımda'daki günün kaydı tarihe bağlıdır.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('küçük ekran: uzun kelime ekranı yana taşırmaz', () => {
  it.each(SCREENS)('%s: ekran gövdesi satıra sığmayan kelimeyi böler', (_name, node) => {
    const classes = classesOf(mainTag(render(node)));
    expect(classes).toContain('wrap-break-word');
  });

  it('kayıt ve il adları liste satırında ve başlıkta her yerden bölünebilir', () => {
    const province = render(<ProvinceScreen province={elazig} section="gezilecek" />);
    expect(province).toMatch(/<h1 class="[^"]*wrap-anywhere[^"]*"[^>]*>Elazığ<\/h1>/);
    const record = render(<RecordScreen province={elazig} type="yer" id="23-harput-kalesi" />);
    expect(record).toMatch(/<h1 class="[^"]*wrap-anywhere[^"]*">Harput Kalesi<\/h1>/);
  });
});

describe('küçük ekran: il sayfasının bölüm sekmeleri', () => {
  it('sekmeler sığmazsa yalnızca sekme satırı yana kayar; sekme adları bölünmez', () => {
    const markup = render(<ProvinceScreen province={elazig} section="lezzetler" />);
    const nav = /<nav aria-label="Bölümler"[^>]*>[\s\S]*?<\/nav>/.exec(markup)?.[0] ?? '';
    expect(classesOf(/<nav [^>]*>/.exec(nav)?.[0] ?? '')).toEqual(expect.arrayContaining(['sticky', 'overflow-x-auto']));
    const buttons = [...nav.matchAll(/<button [^>]*>/g)].map((match) => classesOf(match[0]));
    // Elazığ'da "Ne alınır" ile dört sekme vardır (F10-06).
    expect(buttons).toHaveLength(4);
    for (const classes of buttons) {
      expect(classes).toEqual(expect.arrayContaining(['shrink-0', 'whitespace-nowrap']));
    }
  });
});

describe('küçük ekran: arama ekranının il süzgeci', () => {
  it('açılır liste satırdan geniş olamaz', () => {
    const select = /<select [^>]*>/.exec(render(<SearchScreen />))?.[0] ?? '';
    expect(classesOf(select)).toContain('max-w-full');
  });
});

describe('küçük ekran: sabit genişlikler', () => {
  // Test dosyaları dışındaki bileşenler; ekran 360, kenar boşlukları 2 × 24: içerik genişliği 312.
  const sources = import.meta.glob<string>(['/src/**/*.tsx', '!/src/**/*.test.tsx'], {
    query: '?raw',
    import: 'default',
    eager: true,
  });

  it('hiçbir bileşende 312 pikselden geniş sabit genişlik yok', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    const wide: string[] = [];
    for (const [path, code] of Object.entries(sources)) {
      for (const match of code.matchAll(/\b(?:min-)?w-\[(\d+)px\]|\bwidth="(\d+)"/g)) {
        const value = Number(match[1] ?? match[2]);
        if (value > 312) {
          wide.push(`${path}: ${match[0]}`);
        }
      }
    }
    expect(wide).toEqual([]);
  });
});

describe('durumlar: il sayfasında boş bölüm', () => {
  const sections: [Section, Partial<AtlasFile>][] = [
    ['gezilecek', { places: [] }],
    ['lezzetler', { foods: [] }],
    ['mekanlar', { venues: [] }],
    ['alinir', { buys: undefined }],
  ];

  it.each(sections)('%s boşsa “henüz kayıt yok” yazar, boş liste çizilmez', (section, patch) => {
    const markup = render(<SectionList plate={23} atlas={{ ...atlas, ...patch }} section={section} />);
    expect(markup).toContain(esc(strings.province.emptySection));
    expect(markup).not.toContain('<ul');
    expect(markup).not.toContain(strings.sortOrder.byName);
    expect(markup).not.toContain('<select');
  });

  it('dolu bölümde boş durum metni yok', () => {
    for (const section of SECTIONS) {
      const markup = render(<SectionList plate={23} atlas={atlas} section={section} />);
      expect(markup).not.toContain(esc(strings.province.emptySection));
      expect(markup).toContain('<ul');
    }
  });
});

describe('durumlar: Ayarlar yüklenirken', () => {
  it('defter yüklenirken "Yedeklenecek kayıt yok." yazmaz, düğmeler pasif', () => {
    const markup = render(<SettingsScreen />, LOADING_STATE);
    expect(markup).not.toContain(esc(strings.settings.backupEmpty));
    const backup = [...markup.matchAll(/<button [^>]*>[^<]*<\/button>/g)]
      .map((match) => match[0])
      .find((button) => button.includes(`>${esc(strings.settings.backup)}<`));
    expect(backup).toContain('disabled=""');
  });

  it('yüklenmiş boş defterde metin görünür', () => {
    expect(render(<SettingsScreen />, readyState(EMPTY_JOURNAL))).toContain(esc(strings.settings.backupEmpty));
  });

  it('BackupButton: yüklenirken metin yok, yüklenmiş boş defterde var, dolu defterde yok', () => {
    const noop = () => {};
    const loading = renderToStaticMarkup(<BackupButton empty loading disabled working={false} onBackup={noop} />);
    expect(loading).not.toContain(esc(strings.settings.backupEmpty));
    const empty = renderToStaticMarkup(<BackupButton empty disabled={false} working={false} onBackup={noop} />);
    expect(empty).toContain(esc(strings.settings.backupEmpty));
    const full = renderToStaticMarkup(<BackupButton empty={false} disabled={false} working={false} onBackup={noop} />);
    expect(full).not.toContain(esc(strings.settings.backupEmpty));
  });
});

describe('durumlar: yüklenirken ve boşken (denetim kaydı)', () => {
  it('Harita ve Defterim yüklenirken yalnızca başlık çizilir', () => {
    for (const [node, title] of [
      [<MapScreen />, strings.map.title],
      [<JournalScreen />, strings.journal.title],
    ] as const) {
      const markup = render(node, LOADING_STATE);
      expect(markup).toContain(`>${esc(title)}</h1>`);
      expect(markup).not.toContain('<svg viewBox');
      expect(markup).not.toContain(esc(strings.journal.emptyTitle));
    }
  });

  it('boş defter, boş harita ve boş arama yönlendirmesi', () => {
    const empty = readyState(EMPTY_JOURNAL);
    expect(render(<MapScreen />, empty)).toContain('<svg viewBox');
    expect(render(<JournalScreen />, empty)).toContain(esc(strings.journal.emptyTitle));
    expect(render(<MapScreen />, empty)).toContain(esc(strings.map.empty));
    expect(render(<SearchScreen />, empty)).toContain(esc(strings.search.hint));
  });

  it('bilinmeyen kayıt "bulunamadı" der', () => {
    expect(render(<RecordScreen province={elazig} type="mekan" id="yok" />)).toContain(esc(strings.record.notFoundTitle));
  });
});
