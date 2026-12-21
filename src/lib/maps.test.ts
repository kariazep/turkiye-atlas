import { describe, expect, it } from 'vitest';
import { buildMapsDirectionsUrl, buildMapsSearchUrl, mapsQueryFor } from './maps';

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
