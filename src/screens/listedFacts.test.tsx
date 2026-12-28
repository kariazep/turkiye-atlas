// Resmî listelerden okunan ücret, Müzekart ve “geçici kapalı” bilgisi, gerçek atlasın kayıt sayfalarında. Parçaların
// kendisi ve sırası record.test.tsx'te örnek kayıtlarla denenir.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import type { AtlasPlace } from '../data/atlas/types';
import { provinces } from '../data/provinces';
import { strings } from '../strings';
import { descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { RecordScreen } from './RecordScreen';

const files = Object.values(atlasByPlate);
const placesWith = (matches: (place: AtlasPlace) => boolean) =>
  files.flatMap(({ province, places }) => places.filter(matches).map((place) => ({ province, place })));

const pageOf = (province: number, { id }: AtlasPlace) =>
  parseMarkup(renderToStaticMarkup(<RecordScreen province={provinces[province - 1]} type="yer" id={id} />));

// Kaydın kendi başlığı: yakındaki kayıtların etiketleri burada yoktur.
const headerOf = (page: Element) => textOf(descendants(page).find(({ tag }) => tag === 'header') as Element);

// Künye şeridinin görünen yazıları.
function factsOf(page: Element): string[] {
  const strip = descendants(page).find(({ attrs }) => attrs['aria-label'] === strings.record.factsLabel);
  return strip ? descendants(strip).filter(({ tag, attrs }) => tag === 'span' && attrs['aria-hidden'] === 'true').map(textOf) : [];
}

describe('geçici kapalı yer', () => {
  it('durumu yazılı her yerin sayfasında “Geçici olarak kapalı” görünür; yazılmayanda görünmez', () => {
    const closed = placesWith(({ status }) => status === 'gecici-kapali');
    expect(closed.length).toBeGreaterThan(0);
    for (const { province, place } of closed) {
      expect(headerOf(pageOf(province, place)), place.id).toContain('Geçici olarak kapalı');
    }
    const open = closed.map(({ province }) => ({ province, place: atlasByPlate[province].places.find(({ status }) => status === undefined) as AtlasPlace }));
    for (const { province, place } of open) {
      expect(headerOf(pageOf(province, place)), place.id).not.toContain('Geçici olarak kapalı');
    }
  });
});

describe('ücret ve Müzekart', () => {
  // Çizim işlemciye bağlı; makine yüklüyken varsayılan 5 saniyenin aşıldığı ölçüldü, sınır bu yüzden verilir.
  it('yazılı her yerin künye şeridinde görünür', () => {
    const listed = placesWith(({ fee, museumCard }) => fee !== undefined || museumCard !== undefined);
    // İçeriği tamamlanan ille sınırlı değildir.
    expect(new Set(listed.map(({ province }) => province)).size).toBeGreaterThan(1);
    const { fees, museumCardAccepted, museumCardRejected } = strings.record;
    for (const { province, place } of listed) {
      const expected = [
        ...(place.fee === undefined ? [] : [fees[place.fee].text]),
        ...(place.museumCard === undefined ? [] : [(place.museumCard ? museumCardAccepted : museumCardRejected).text]),
      ];
      expect(factsOf(pageOf(province, place)), place.id).toEqual(expect.arrayContaining(expected));
    }
  }, 30_000);
});
