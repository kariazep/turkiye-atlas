import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { stopIndex, stopsOf } from '../data/atlas/stops';
import { linkParts } from './itinerary';
import { CENTER, FROM_FIRST } from './itinerary.sample.testHelper';
import { MAX_STOPS_PER_LINK, buildGeoUri, buildMapsDirectionsUrl, buildMapsRouteUrl, buildMapsSearchUrl, mapsPointQuery, mapsQueryFor } from './maps';
import { MAX_ROUTE_STOPS } from './prefs/savedRoute';

describe('buildMapsSearchUrl', () => {
  it('resmî arama biçimini birebir üretir', () => {
    expect(buildMapsSearchUrl('Harput Kalesi, Elazığ')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Harput%20Kalesi%2C%20Elaz%C4%B1%C4%9F',
    );
  });

  it('Türkçe harfleri, boşlukları ve virgülleri kodlar', () => {
    const url = buildMapsSearchUrl('Çşğıöü İ, x y');
    expect(url).toBe(
      'https://www.google.com/maps/search/?api=1&query=%C3%87%C5%9F%C4%9F%C4%B1%C3%B6%C3%BC%20%C4%B0%2C%20x%20y',
    );
    expect(url).not.toContain(' ');
    expect(url).not.toContain(',');
    expect(decodeURIComponent(url.split('query=')[1])).toBe('Çşğıöü İ, x y');
  });

  it("& ve ' gibi işaretler sorguyu bölmez", () => {
    const url = buildMapsSearchUrl("Amca'nın Yeri & Co");
    expect(url.split('&')).toHaveLength(2);
    expect(decodeURIComponent(url.split('query=')[1])).toBe("Amca'nın Yeri & Co");
  });
});

describe('buildMapsDirectionsUrl', () => {
  it('resmî yol tarifi biçimini birebir üretir', () => {
    expect(buildMapsDirectionsUrl('Harput Kalesi, Elazığ')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Harput%20Kalesi%2C%20Elaz%C4%B1%C4%9F',
    );
  });

  it('taban adres dir/ ve api=1 ile başlar, tek parametre destination', () => {
    const url = buildMapsDirectionsUrl('Hazar Gölü, Sivrice, Elazığ');
    expect(url.startsWith('https://www.google.com/maps/dir/?api=1&destination=')).toBe(true);
    const params = new URL(url).searchParams;
    expect([...params.keys()]).toEqual(['api', 'destination']);
    expect(params.get('destination')).toBe('Hazar Gölü, Sivrice, Elazığ');
  });

  it('başlangıç (origin) ve ulaşım türü (travelmode) eklemez', () => {
    const url = buildMapsDirectionsUrl('Harput Kalesi, Elazığ');
    expect(url).not.toContain('origin');
    expect(url).not.toContain('travelmode');
  });

  it('Türkçe harfleri, boşlukları ve virgülleri kodlar', () => {
    const url = buildMapsDirectionsUrl('Çşğıöü İ, x y');
    expect(url).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=%C3%87%C5%9F%C4%9F%C4%B1%C3%B6%C3%BC%20%C4%B0%2C%20x%20y',
    );
    expect(url).not.toContain(' ');
    expect(url).not.toContain(',');
  });

  it("& ve ' gibi işaretler sorguyu bölmez", () => {
    const url = buildMapsDirectionsUrl("Amca'nın Yeri & Co");
    expect(url.split('&')).toHaveLength(2);
    expect(decodeURIComponent(url.split('destination=')[1])).toBe("Amca'nın Yeri & Co");
  });
});

describe('mapsQueryFor', () => {
  it('ilçe Merkez değilse sorguya yazılır', () => {
    expect(mapsQueryFor({ name: 'Hazar Gölü', district: 'Sivrice' }, 'Elazığ')).toBe('Hazar Gölü, Sivrice, Elazığ');
  });

  it('Merkez ilçesi sorgudan çıkarılır', () => {
    expect(mapsQueryFor({ name: 'Harput Kalesi', district: 'Merkez' }, 'Elazığ')).toBe('Harput Kalesi, Elazığ');
  });
});

describe('buildGeoUri', () => {
  // Adresteki etiket: dıştaki iki parantezin içi, kodlaması çözülmüş.
  const labelOf = (uri: string) => decodeURIComponent(/\(([^()]*)\)$/.exec(uri)?.[1] ?? '');

  it('ortak harita adresini birebir üretir', () => {
    expect(buildGeoUri(38.70343, 39.25764, 'Harput Kalesi')).toBe(
      'geo:38.70343,39.25764?q=38.70343,39.25764(Harput%20Kalesi)',
    );
    expect(buildGeoUri(38.70218, 39.95351, 'Palu Kalesi ve Eski Palu')).toBe(
      'geo:38.70218,39.95351?q=38.70218,39.95351(Palu%20Kalesi%20ve%20Eski%20Palu)',
    );
  });

  it.each([
    ["Amca'nın Yeri", 'Amca%27n%C4%B1n%20Yeri'],
    ['Çşğıöü İ', '%C3%87%C5%9F%C4%9F%C4%B1%C3%B6%C3%BC%20%C4%B0'],
    ['Kale (Eski Şehir)', 'Kale%20%28Eski%20%C5%9Eehir%29'],
    ['Et & Balık, No: 5', 'Et%20%26%20Bal%C4%B1k%2C%20No%3A%205'],
    ['A?b=c#d%', 'A%3Fb%3Dc%23d%25'],
  ])('ad kodlanır, etiketi saran parantezler kodlanmaz: %s', (name, encoded) => {
    const uri = buildGeoUri(38.7, 39.2, name);
    expect(uri).toBe(`geo:38.7,39.2?q=38.7,39.2(${encoded})`);
    expect(labelOf(uri)).toBe(name);
  });

  it('koordinat en çok 6 ondalıkla, üstel yazım olmadan yazılır', () => {
    expect(buildGeoUri(38.123456789, 39.9999999, 'A')).toBe('geo:38.123457,40?q=38.123457,40(A)');
    expect(buildGeoUri(0.000001, 0.0000001, 'A')).toBe('geo:0.000001,0?q=0.000001,0(A)');
    expect(buildGeoUri(-0.0000001, -39.5, 'A')).toBe('geo:0,-39.5?q=0,-39.5(A)');
  });
});

describe('buildMapsRouteUrl', () => {
  const stops = stopsOf(FROM_FIRST, atlasByPlate);
  const BASE = 'https://www.google.com/maps/dir/?api=1&destination=38.99365%2C39.88887&waypoints=';
  const BETWEEN = '38.73611%2C39.28276%7C38.80803%2C38.7567%7C38.48508%2C39.4043%7C38.70218%2C39.95351';

  it('bulunulan yerden: başlangıç yazılmaz, son durak varıştır, ötekiler sırayla ara duraktır', () => {
    expect(buildMapsRouteUrl(stops, false)).toBe(`${BASE}38.70343%2C39.25764%7C${BETWEEN}`);
  });

  it('ilk duraktan: ilk durak ara duraklardan çıkar, başlangıç olur', () => {
    expect(buildMapsRouteUrl(stops, true)).toBe(`${BASE}${BETWEEN}&origin=38.70343%2C39.25764`);
  });

  it('tek durakta yalnızca varış, iki durakta ilk duraktan yalnızca varış ve başlangıç vardır', () => {
    const paramsOf = (count: number, fromFirst: boolean) => [...new URL(buildMapsRouteUrl(stops.slice(0, count), fromFirst)).searchParams.keys()];
    expect(paramsOf(1, false)).toEqual(['api', 'destination']);
    expect(paramsOf(1, true)).toEqual(['api', 'destination']);
    expect(paramsOf(2, true)).toEqual(['api', 'destination', 'origin']);
    expect(paramsOf(2, false)).toEqual(['api', 'destination', 'waypoints']);
  });

  it('en uzun rotanın hiçbir bölümü 9 ara durağı ve 2.048 karakteri geçmez; durakların hepsi bir kez yazılır', () => {
    // En uzun yazılan koordinatlar (6 ondalık).
    const long = [...stopIndex(atlasByPlate).values()].slice(0, MAX_ROUTE_STOPS).map((stop, index) => ({ ...stop, lat: 38.123451 + index / 1000, lon: 39.654321 + index / 1000 }));
    for (const fromFirst of [false, true]) {
      const urls = linkParts(long).map((part, index) => buildMapsRouteUrl(part.stops, fromFirst && index === 0));
      expect(urls).toHaveLength(Math.ceil(MAX_ROUTE_STOPS / MAX_STOPS_PER_LINK));
      const points = urls.flatMap((url) => {
        const params = new URL(url).searchParams;
        const waypoints = params.get('waypoints')?.split('|') ?? [];
        expect(waypoints.length).toBeLessThanOrEqual(9);
        expect(url.length).toBeLessThanOrEqual(2048);
        return [params.get('origin') ?? [], waypoints, params.get('destination') ?? []].flat();
      });
      expect(points).toEqual(long.map(({ lat, lon }) => `${Number(lat.toFixed(6))},${Number(lon.toFixed(6))}`));
      expect(urls.filter((url) => url.includes('origin='))).toHaveLength(fromFirst ? 1 : 0);
    }
  });

  it('yalnızca verilen durakların koordinatı geçer; konum yazılmaz', () => {
    for (const fromFirst of [false, true]) {
      const url = buildMapsRouteUrl(stops, fromFirst);
      const numbers = decodeURIComponent(url).match(/\d+\.\d+/g) ?? [];
      expect(new Set(numbers.map(Number))).toEqual(new Set(stops.flatMap(({ lat, lon }) => [lat, lon])));
      expect(url).not.toContain(String(CENTER.lat));
      expect(url).not.toContain(String(CENTER.lon));
      expect(url).not.toContain('travelmode');
    }
  });
});

describe('kendi eklediğin yer', () => {
  it('Google bağlantıları yalnızca koordinat taşır; en çok 6 ondalık yazılır', () => {
    expect(mapsPointQuery({ lat: 38.5, lon: 39.25 })).toBe('38.5,39.25');
    expect(mapsPointQuery({ lat: 38.12345678, lon: 39 })).toBe('38.123457,39');
    expect(buildMapsSearchUrl(mapsPointQuery({ lat: 38.5, lon: 39.25 }))).toBe('https://www.google.com/maps/search/?api=1&query=38.5%2C39.25');
    expect(buildMapsDirectionsUrl(mapsPointQuery({ lat: 38.5, lon: 39.25 }))).toBe('https://www.google.com/maps/dir/?api=1&destination=38.5%2C39.25');
  });

  it('elle yazılmış ad konum adresini bozmaz: emoji, &, parantez, kesme, yarım kalmış emoji', () => {
    const labelOf = (name: string) => /^geo:38\.5,39\.25\?q=38\.5,39\.25\(([^()&'#?\s]*)\)$/.exec(buildGeoUri(38.5, 39.25, name))?.[1];
    for (const name of ['Çay 🍵 & simit', "Ali'nin yeri (yeni) #2?", '100% ev']) {
      expect(decodeURIComponent(labelOf(name) ?? ''), name).toBe(name);
    }
    expect(decodeURIComponent(labelOf('Çay \ud83c') ?? '')).toBe('Çay \ufffd');
  });
});
