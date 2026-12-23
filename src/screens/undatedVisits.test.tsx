// Tarihi bilinmeyen ziyaretli defterle bütün ekranlar: tarih yerine "Tarihi bilinmiyor" yazar, hiçbir yerde
// "undefined" görünmez.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MarkSheetProvider } from '../components/MarkSheet';
import type { SheetTarget } from '../components/markSheetLogic';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas, venuesForFood } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import type { Journal, JournalRecord, Visit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { IDLE_STATE } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { EMPTY_PREFS } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { SECTIONS } from '../lib/route';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { CorridorScreen } from './CorridorScreen';
import { ItineraryScreen } from './ItineraryScreen';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { SettingsScreen } from './SettingsScreen';

const elazig = provinces[22] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const PLACE = '23-harput-kalesi';
const FOOD = '23-harput-koftesi';
const [VENUE] = venuesForFood(atlas, FOOD);
const UNKNOWN = 'Tarihi bilinmiyor';

// Elazığ'ın bütün kayıtları gidilmiş; hiçbirinin tarihi bilinmiyor.
const undated = (visit: Visit = {}): JournalRecord => ({ visits: [visit] });
const journal: Journal = {
  schemaVersion: 4,
  goals: { '2026': { provinces: 10 } },
  entries: {
    ...Object.fromEntries(atlas.places.map(({ id }) => [`yer:${id}`, undated()])),
    ...Object.fromEntries(atlas.foods.map(({ id }) => [`lezzet:${id}`, undated()])),
    ...Object.fromEntries(atlas.venues.map(({ id }) => [`mekan:${id}`, undated()])),
    [`yer:${PLACE}`]: { visits: [{ rating: 4, note: 'Örnek not.' }, {}] },
    [`lezzet:${FOOD}`]: undated({ where: { venue: VENUE.id }, with: 'Ailemle' }),
  },
};

function draw(node: ReactNode, sheet?: SheetTarget): string {
  return renderToStaticMarkup(
    <JournalProvider initialState={readyState(journal)}>
      <PrefsProvider initialPrefs={EMPTY_PREFS}>
        <LocationProvider
          initialState={{ ...IDLE_STATE, status: 'ready', position: { lat: 38.67, lon: 39.22, accuracy: 12, at: Date.now() } }}
        >
          <SearchProvider store={createSearchStore({ query: 'harput' })}>
            <MarkSheetProvider initialTarget={sheet}>{node}</MarkSheetProvider>
          </SearchProvider>
        </LocationProvider>
      </PrefsProvider>
    </JournalProvider>,
  );
}

const record = (type: 'yer' | 'lezzet' | 'mekan', id: string) => <RecordScreen province={elazig} type={type} id={id} />;
const form = (type: 'yer' | 'lezzet', id: string, isNew: boolean): SheetTarget => ({ type, id, form: { index: 0, isNew } });

// dated: ekranda ziyaret tarihi yazar.
const SCREENS: [name: string, markup: string, dated: boolean][] = [
  ['Defterim', draw(<JournalScreen />), true],
  ['yer sayfası', draw(record('yer', PLACE)), true],
  ['lezzet sayfası', draw(record('lezzet', FOOD)), true],
  ['mekân sayfası (“Burada yediklerin”)', draw(record('mekan', VENUE.id)), true],
  ['işaret sayfasının özeti', draw(null, { type: 'yer', id: PLACE }), true],
  ['ziyaret formu', draw(null, form('yer', PLACE, false)), false],
  ['yeni ziyaretin formu', draw(null, form('lezzet', FOOD, true)), false],
  ['Yakınımda', draw(<NearbyScreen />), false],
  ['İller', draw(<ProvincesScreen />), false],
  ['Harita', draw(<MapScreen />), false],
  ['Ara', draw(<SearchScreen />), false],
  ['Rotam', draw(<ItineraryScreen />), false],
  ['Yol üstü', draw(<CorridorScreen />), false],
  ['Ayarlar', draw(<SettingsScreen />), false],
  ...SECTIONS.map((section): [string, string, boolean] => [
    `il sayfası, ${section}`,
    draw(<ProvinceScreen province={elazig} section={section} />),
    false,
  ]),
];

describe('tarihsiz ziyaretli defter', () => {
  it.each(SCREENS)('%s: “undefined” yok; tarih yazan yerde “Tarihi bilinmiyor”', (_name, markup, dated) => {
    expect(markup.length).toBeGreaterThan(200);
    expect(markup).not.toMatch(/undefined|\bNaN\b|Invalid/);
    expect(markup.includes(UNKNOWN)).toBe(dated);
  });

  it('Defterim satırı ve “Burada yediklerin” satırı', () => {
    expect(draw(<JournalScreen />)).toContain(`Elazığ · Gezilecek · ${UNKNOWN}`);
    expect(draw(record('mekan', VENUE.id)).split(UNKNOWN)).toHaveLength(3);
  });

  it('ziyaret satırı: yazan “Tarihi bilinmiyor”, ekran okuyucuya ayrıca “, ziyareti düzenle”', () => {
    const markup = draw(record('yer', PLACE));
    expect(markup.split(`${UNKNOWN}<span class="sr-only">, ziyareti düzenle</span>`)).toHaveLength(3);
    expect(markup).not.toContain('ziyaretini düzenle');
  });

  it('formda tarih alanı boştur ve “Bugünün tarihiyle kaydedildi” yazmaz', () => {
    const markup = draw(null, form('lezzet', FOOD, true));
    expect(/<input [^>]*type="date"[^>]*>/.exec(markup)?.[0]).toContain(' value=""');
    expect(markup).not.toContain('Bugünün tarihiyle kaydedildi');
  });
});
