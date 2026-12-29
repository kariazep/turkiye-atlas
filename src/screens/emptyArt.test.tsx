// Küçük çizimler: biçimleri ve hangi boş durumda göründükleri. Çizginin kendisi föyde gözle denetlenir.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmptyArt, type ArtName } from '../components/EmptyArt';
import { createJournalController, readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JournalViewProvider, createJournalViewStore, type JournalViewStore } from '../lib/journalViewState';
import { IDLE_STATE, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { JournalScreen } from './JournalScreen';
import { NearbyScreen } from './NearbyScreen';
import { SearchScreen } from './SearchScreen';

const ART: Record<ArtName, true> = {
  journal: true,
  wishes: true,
  nearby: true,
  search: true,
  map: true,
  mark: true,
  backup: true,
};
const NAMES = Object.keys(ART) as ArtName[];
const markupOf = (name: ArtName) => renderToStaticMarkup(<EmptyArt name={name} />);

// Ekranda görünen küçük çizimlerin adları.
const artIn = (markup: string) => NAMES.filter((name) => markup.includes(markupOf(name)));
// Çizimin hemen ardından gelen başlık ve cümle.
const textAfterArt = (markup: string, name: ArtName) => {
  const rest = markup.slice(markup.indexOf(markupOf(name)) + markupOf(name).length);
  return /^<h2 [^>]*>([^<]*)<\/h2><p [^>]*>([^<]*)<\/p>/.exec(rest)?.slice(1).map((text) => text.replaceAll('&#x27;', "'"));
};

// Metinler çizimlerden önceki sürümden birebir (konum cümlesi sonradan genişledi); strings.ts'ten okunmaz ki değişiklik fark edilsin.
const JOURNAL_TEXT = ['Defterin boş', 'Gittiğin yeri ya da yediğin lezzeti işaretlediğinde burada görünür.'];
const WISHES_TEXT = ['İstek listen boş', 'Gitmek ya da tatmak istediğin kaydın dairesine dokunup listene ekle.'];
const NEARBY_TEXT = [
  'Yakındaki yerleri görmek için konumunu kullan',
  "Konumun yalnızca uygulama açıkken kullanılır: mesafeleri hesaplamak, yerini haritada göstermek, Rotam'ı sıralamak ve Yol üstü'nde başlangıç ilini seçmek için. Uygulama, konumunu hiçbir yere göndermez; konumu telefonun kendisi hesaplar, çoğunlukla Google Play hizmetleriyle. Konumun saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır.",
];
const SEARCH_TEXT = ['Sonuç yok', 'Başka bir yazımla dene.'];
const SEARCH_FILTERED_TEXT = ['Sonuç yok', 'Başka bir yazımla dene ya da süzgeçleri sıfırla.'];

const WISH: Record<string, JournalRecord> = { 'yer:23-harput-kalesi': { wish: '2026-12-01' } };
const VISIT: Record<string, JournalRecord> = { 'yer:23-harput-kalesi': { visits: [{ date: '2026-08-14' }] } };

function journalScreen(change: (view: JournalViewStore) => void = () => {}, entries: Record<string, JournalRecord> = {}) {
  const view = createJournalViewStore();
  change(view);
  const controller = createJournalController({
    storage: createJournalStorage(createMemoryAdapter()),
    initialState: readyState({ schemaVersion: 4, entries }),
  });
  return renderToStaticMarkup(
    <JournalProvider controller={controller}>
      <JournalViewProvider store={view}>
        <JournalScreen />
      </JournalViewProvider>
    </JournalProvider>,
  );
}

const inJournal = (node: ReactNode) =>
  renderToStaticMarkup(<JournalProvider initialJournal={EMPTY_JOURNAL}>{node}</JournalProvider>);

const nearbyScreen = (state: Partial<LocationState>) =>
  inJournal(
    <LocationProvider initialState={{ ...IDLE_STATE, ...state }}>
      <NearbyScreen />
    </LocationProvider>,
  );

function searchScreen(query: string, filtered = false) {
  const store = createSearchStore();
  store.setQuery(query);
  if (filtered) {
    store.setStatus('wished');
  }
  return inJournal(
    <SearchProvider store={store}>
      <SearchScreen />
    </SearchProvider>,
  );
}

// Yakınımda'daki günün kaydı tarihe bağlıdır.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('küçük çizimler', () => {
  for (const name of NAMES) {
    it(`${name}: 96×64, tek renk çizgi, ekran okuyucudan gizli, canlandırmasız`, () => {
      const markup = markupOf(name);
      const svg = /^<svg ([^>]*)>/.exec(markup)?.[1] ?? '';
      for (const attribute of [
        'width="96"',
        'height="64"',
        'viewBox="0 0 96 64"',
        'fill="none"',
        'stroke="currentColor"',
        'stroke-width="1.5"',
        'stroke-linecap="round"',
        'stroke-linejoin="round"',
        'aria-hidden="true"',
        'class="text-ink-muted"',
      ]) {
        expect(svg).toContain(attribute);
      }
      expect(markup).not.toMatch(/animate|transition|#[0-9a-f]{3,6}|rgb/i);
    });
  }

  it('yedi çizim birbirinden farklıdır', () => {
    expect(new Set(NAMES.map(markupOf)).size).toBe(7);
  });
});

describe('boş durumda çizim başlığın üstündedir, metinler eskisi gibidir', () => {
  it('Defterim, Gittiklerim boş', () => {
    const markup = journalScreen();
    expect(artIn(markup)).toEqual(['journal']);
    expect(textAfterArt(markup, 'journal')).toEqual(JOURNAL_TEXT);
  });

  it('Defterim, İstediklerim boş', () => {
    const markup = journalScreen((view) => view.setSection('wished'));
    expect(artIn(markup)).toEqual(['wishes']);
    expect(textAfterArt(markup, 'wishes')).toEqual(WISHES_TEXT);
  });

  it('Yakınımda, konum daha istenmemiş', () => {
    const markup = nearbyScreen({ status: 'prompt' });
    expect(artIn(markup)).toEqual(['nearby']);
    expect(textAfterArt(markup, 'nearby')).toEqual(NEARBY_TEXT);
    expect(markup).toContain('>Konumu kullan</button>');
  });

  it('Ara, sonuç yok; süzgeç seçiliyken de', () => {
    const plain = searchScreen('zzzzqqq');
    expect(artIn(plain)).toEqual(['search']);
    expect(textAfterArt(plain, 'search')).toEqual(SEARCH_TEXT);
    const filtered = searchScreen('harput', true);
    expect(artIn(filtered)).toEqual(['search']);
    expect(textAfterArt(filtered, 'search')).toEqual(SEARCH_FILTERED_TEXT);
  });
});

describe('çizimsiz kalan durumlar', () => {
  it('Defterim: dolu liste ve tür süzgeciyle boşalan liste', () => {
    expect(artIn(journalScreen(undefined, VISIT))).toEqual([]);
    const visited = journalScreen((view) => view.setKind('lezzet'), VISIT);
    expect(visited).toContain('Bu türde kayıt yok');
    expect(artIn(visited)).toEqual([]);
    const wished = journalScreen((view) => {
      view.setSection('wished');
      view.setKind('lezzet');
    }, WISH);
    expect(wished).toContain('Bu türde kayıt yok');
    expect(artIn(wished)).toEqual([]);
  });

  it('Yakınımda: konum hataları, süzgeçle ve yarıçapla boşalan liste', () => {
    for (const status of ['idle', 'locating', 'denied', 'off', 'error'] as const) {
      expect(artIn(nearbyScreen({ status })), status).toEqual([]);
    }
    const position = { lat: 38.6748, lon: 39.2225, accuracy: 12, at: Date.now() };
    const filtered = nearbyScreen({ status: 'ready', position, filters: { kind: 'all', status: 'wished' } });
    expect(filtered).toContain('Bu süzgeçle sonuç yok');
    expect(artIn(filtered)).toEqual([]);
    expect(artIn(nearbyScreen({ status: 'ready', position: { ...position, lat: 0, lon: 0 } }))).toEqual([]);
  });

  it('Ara: sonuç varken', () => {
    expect(artIn(searchScreen('harput'))).toEqual([]);
  });
});
