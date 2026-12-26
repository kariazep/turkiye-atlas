// Liste satırının etiketleri ve lezzetin ek satırı (Faz 12 tasarımı, 9.3).
import { describe, expect, it } from 'vitest';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from '../data/atlas/types';
import { foodListMeta, foodVenuesLine, listTags, venueDetailMeta, venueListMeta } from './recordText';

const TODAY = '2026-12-22';
const BASE = { sources: ['Kaynak A', 'Kaynak B'], verifiedOn: '2026-12-01' };

const place: AtlasPlace = {
  ...BASE,
  id: '23-yer',
  name: 'Örnek Yer',
  district: 'Merkez',
  kind: 'kale',
  lat: 38.7,
  lon: 39.2,
  why: 'Yerin notu.',
};
const food: AtlasFood = {
  ...BASE,
  id: '23-lezzet',
  name: 'Örnek Lezzet',
  category: 'tatli',
  registered: false,
  registrationType: null,
  description: 'Lezzetin notu.',
};
const venue: AtlasVenue = {
  ...BASE,
  id: '23-mekan',
  name: 'Örnek Mekân',
  district: 'Merkez',
  address: 'Örnek Cadde No:1',
  lat: null,
  lon: null,
  foods: [food.id],
  why: 'Mekânın notu.',
};

const placeTags = (patch: Partial<AtlasPlace>) => listTags({ type: 'yer', record: { ...place, ...patch } }, TODAY);
const foodTags = (patch: Partial<AtlasFood>) => listTags({ type: 'lezzet', record: { ...food, ...patch } }, TODAY);
const venueTags = (patch: Partial<AtlasVenue>) => listTags({ type: 'mekan', record: { ...venue, ...patch } }, TODAY);

// Verilen mekânlara bağlı lezzetin ek satırı; her mekânın kimliği adından gelir.
function line(...venues: Partial<AtlasVenue>[]): string | undefined {
  const atlas: AtlasFile = {
    schemaVersion: 2,
    province: 23,
    contentLevel: 1,
    updatedOn: '2026-12-01',
    places: [],
    foods: [food],
    venues: venues.map((patch) => ({ ...venue, id: `23-${patch.name}`, ...patch })),
  };
  return foodVenuesLine(atlas, food.id);
}

describe('liste etiketleri: yer', () => {
  it('yalnızca "Mutlaka" önceliği etiket olur; öteki öncelikler ve sade kayıt etiketsizdir', () => {
    expect(placeTags({ priority: 'mutlaka' })).toEqual([{ text: 'Mutlaka' }]);
    expect(placeTags({ priority: 'vakit-varsa' })).toEqual([]);
    expect(placeTags({ priority: 'meraklisina' })).toEqual([]);
    expect(placeTags({})).toEqual([]);
  });

  it('durum vurgu tonunda ve öncelikten sonradır', () => {
    expect(placeTags({ status: 'kapandi' })).toEqual([{ text: 'Kapandı', tone: 'accent' }]);
    expect(placeTags({ priority: 'mutlaka', status: 'gecici-kapali' })).toEqual([
      { text: 'Mutlaka' },
      { text: 'Geçici olarak kapalı', tone: 'accent' },
    ]);
  });
});

describe('liste etiketleri: lezzet', () => {
  it('ek bilgi yalnızca kategoridir; tescil etikettedir ve öncelikten sonra gelir', () => {
    expect(foodListMeta({ ...food, registered: true, registrationType: 'menşe' })).toBe('Tatlı');
    expect(foodTags({ registered: true, priority: 'mutlaka' })).toEqual([{ text: 'Mutlaka' }, { text: 'Coğrafi işaretli' }]);
    expect(foodTags({ registered: true, priority: 'vakit-varsa' })).toEqual([{ text: 'Coğrafi işaretli' }]);
    expect(foodTags({})).toEqual([]);
  });
});

describe('liste etiketleri: mekân', () => {
  it('yüz yılını dolduran mekân "Asırlık"tır; öncelik etiketi yoktur, durum en sondadır', () => {
    expect(venueTags({ founded: 1926 })).toEqual([{ text: 'Asırlık' }]);
    expect(venueTags({ founded: 1927 })).toEqual([]);
    expect(venueTags({ priority: 'mutlaka' })).toEqual([]);
    expect(venueTags({ founded: 1900, priority: 'mutlaka', status: 'kapandi' })).toEqual([
      { text: 'Asırlık' },
      { text: 'Kapandı', tone: 'accent' },
    ]);
  });
});

describe('mekânın ek bilgisi', () => {
  it('türü yazılmışsa tür adıyla başlar: listede ilçe ve lezzetler, ayrıntıda ilçe ve kuruluş yılı', () => {
    const kebab: AtlasVenue = { ...venue, kind: 'kebap' };
    expect(venueListMeta(kebab, [food])).toBe('Kebapçı · Merkez · Örnek Lezzet');
    expect(venueListMeta({ ...kebab, foods: [] }, [])).toBe('Kebapçı · Merkez');
    expect(venueDetailMeta(kebab)).toBe('Kebapçı · Merkez');
    expect(venueDetailMeta({ ...kebab, founded: 1950 })).toMatch(/^Kebapçı · Merkez · 1950/);
  });

  it('türü yazılmamış mekânda satır değişmez', () => {
    expect(venueListMeta(venue, [food])).toBe('Merkez · Örnek Lezzet');
    expect(venueListMeta(venue, [])).toBe('Merkez');
    expect(venueDetailMeta({ ...venue, role: 'satis' })).toBe('Merkez');
  });
});

describe('lezzetin ek satırı', () => {
  it('yeme içme mekânlarını ada göre, virgülle yazar; satış yerini onlara katmaz', () => {
    expect(line({ name: 'Çınar' }, { name: 'Bahçe', role: 'yeme-icme' }, { name: 'Ada', role: 'satis' })).toBe(
      'Nerede yenir: Bahçe, Çınar',
    );
  });

  it('yeme içme mekânı yoksa satış yerlerini yazar; bağlı mekân yoksa satır yoktur', () => {
    expect(line({ name: 'Çarşı', role: 'satis' }, { name: 'Ada', role: 'satis' })).toBe('Nereden alınır: Ada, Çarşı');
    expect(line()).toBeUndefined();
    expect(line({ name: 'Başka', foods: ['23-baska'] })).toBeUndefined();
  });

  it('kapanan mekân seçimden önce çıkarılır, geçici kapalı olan yazılır', () => {
    expect(line({ name: 'Ada', status: 'kapandi' }, { name: 'Çarşı', role: 'satis' })).toBe('Nereden alınır: Çarşı');
    expect(line({ name: 'Ada', status: 'kapandi' }, { name: 'Bahçe', status: 'gecici-kapali' })).toBe('Nerede yenir: Bahçe');
    expect(line({ name: 'Ada', status: 'kapandi' })).toBeUndefined();
  });
});
