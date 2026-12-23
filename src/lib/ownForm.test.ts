// Kendi yerin formunun hesabı: alanların birbirine etkisi, kaydedilecek bilgi, il uyuşmazlığı ve aynı adlı kayıt.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import { atlasFor } from '../data/atlas/merged';
import { provinceAt } from '../data/turkeyMap';
import { EMPTY_JOURNAL } from './journal/model';
import { EMPTY_OWN_FORM, changeForm, ownFormOf, ownInfo, pointMismatch, readPoint, sameForm, sameNamedRecord, type OwnFormValues } from './ownForm';

// Gerçek veriye bağlı beklentiler (içerik ya da il çizimi değişince burası güncellenir).
const REAL = {
  located: 1222,
  // provinceAt'in başka il dediği kayıtlar ve 3 kilometrelik payla uyarı alanlar.
  otherProvince: 37,
  warned: 15,
  // Hiçbir ile düşmeyen kayıt yoktur.
  nowhere: 0,
};

const form = (patch: Partial<OwnFormValues> = {}): OwnFormValues => ({ ...EMPTY_OWN_FORM, ...patch });

describe('kaydedilecek bilgi', () => {
  it('ad ve il zorunludur; yalnızca boşluk olan ad boştur', () => {
    expect(ownInfo(form({ name: 'Bağ', province: 23 }))).toMatchObject({ name: 'Bağ', province: 23 });
    expect(ownInfo(form({ name: 'Bağ' }))).toBeUndefined();
    expect(ownInfo(form({ name: '  ', province: 23 }))).toBeUndefined();
  });

  it('okunamayan ya da Türkiye dışındaki koordinat kaydedilmez, boş alan kaydedilir', () => {
    const base = { name: 'Bağ', province: 23 };
    for (const coordinates of ['38', 'https://maps.app.goo.gl/x', '48.85660, 2.35220']) {
      expect(ownInfo(form({ ...base, coordinates })), coordinates).toBeUndefined();
    }
    expect(ownInfo(form({ ...base, coordinates: '  ' }))).not.toHaveProperty('lat');
    expect(ownInfo(form({ ...base, coordinates: '38,5000 39,2500' }))).toMatchObject({ lat: 38.5, lon: 39.25 });
  });

  it('mekânda seçili kalmış tür kaydedilmez', () => {
    const values = form({ name: 'Fırın', province: 23, kind: 'kale' });
    expect(ownInfo(values)).toHaveProperty('kind', 'kale');
    expect(ownInfo({ ...values, type: 'mekan' })).not.toHaveProperty('kind');
  });

  it('kayıtlı yer forma ve geri çevrilince bilgi değişmez; telefondan gelmeyen noktanın doğruluğu yoktur', () => {
    const place = { name: 'Bağ', province: 23, district: 'Sivrice', kind: 'doga', lat: 38.5, lon: 39.25, note: 'Not' } as const;
    const values = ownFormOf('yer', place);
    expect(values).toMatchObject({ coordinates: '38.50000, 39.25000', accuracy: null });
    expect(ownInfo(values)).toStrictEqual(place);
    expect(sameForm(values, { ...values, accuracy: 12 })).toBe(true);
    expect(sameForm(values, { ...values, note: '' })).toBe(false);
  });
});

describe('alanların birbirine etkisi', () => {
  it('il değişince ilçe boşalır, aynı il yeniden seçilince durur', () => {
    const values = form({ province: 23, district: 'Sivrice' });
    expect(changeForm(values, { province: 44 }).district).toBe('');
    expect(changeForm(values, { province: 23 }).district).toBe('Sivrice');
    expect(changeForm(values, { name: 'Bağ' }).district).toBe('Sivrice');
  });

  it('il boşken nokta ili haritadan doldurur, doluyken değiştirmez; hiçbir ile düşmeyen nokta doldurmaz', () => {
    const coordinates = '38.70550, 39.25550';
    expect(changeForm(form(), { coordinates, accuracy: 12 })).toMatchObject({ province: 23, accuracy: 12 });
    expect(changeForm(form({ province: 44, district: 'Arguvan' }), { coordinates })).toMatchObject({ province: 44, district: 'Arguvan' });
    expect(changeForm(form(), { coordinates: '36.20000, 37.16000' }).province).toBeNull();
    expect(changeForm(form(), { coordinates: '38.7' }).province).toBeNull();
  });

  it('koordinat elle değişince telefonun doğruluğu düşer, öteki alanlar değişince durur', () => {
    const values = form({ coordinates: '38.70550, 39.25550', accuracy: 12 });
    expect(changeForm(values, { coordinates: '38.70550, 39.2555' }).accuracy).toBeNull();
    expect(changeForm(values, { name: 'Bağ' }).accuracy).toBe(12);
  });
});

describe('noktanın ili', () => {
  it('seçili ilden uzak nokta haritada göründüğü ili söyler; il seçilmemişse ve tutuyorsa söylemez', () => {
    const malatya = { lat: 38.35, lon: 38.31 };
    expect(pointMismatch(23, malatya)).toBe(44);
    expect(pointMismatch(44, malatya)).toBeNull();
    expect(pointMismatch(null, malatya)).toBeNull();
  });

  it('kutunun içinde ama illerin dışındaki nokta, il seçili olsa da olmasa da “hiçbir il”dir ve kaydedilebilir', () => {
    for (const [city, lat, lon] of [['Halep', 36.2, 37.16], ['Lefkoşa', 35.17, 33.36], ['Tiflis', 41.72, 44.79]] as const) {
      expect(pointMismatch(null, { lat, lon }), city).toBe('none');
      expect(pointMismatch(23, { lat, lon }), city).toBe('none');
      expect(ownInfo(form({ name: city, province: 23, coordinates: `${lat.toFixed(2)}, ${lon.toFixed(2)}` })), city).toMatchObject({ lat, lon });
    }
  });

  it('sınırdan 3 kilometreden az taşan ve adadaki nokta uyarı almaz; atlasın konumlu kayıtlarında uyarı sayısı', () => {
    const located = Object.values(atlasByPlate).flatMap(({ province, places, venues }) =>
      [...places, ...venues].flatMap(({ name, district, lat, lon }) => (lat === null || lon === null ? [] : [{ province, name, district, lat, lon }])),
    );
    const results = located.map((item) => ({ ...item, mismatch: pointMismatch(item.province, item) }));
    expect({
      located: located.length,
      otherProvince: located.filter(({ province, lat, lon }) => ![province, null].includes(provinceAt(lat, lon))).length,
      warned: results.filter(({ mismatch }) => typeof mismatch === 'number').length,
      nowhere: results.filter(({ mismatch }) => mismatch === 'none').length,
    }).toEqual(REAL);
    const islands = results.filter(({ province, district }) => province === 34 && district === 'Adalar');
    expect(islands.length).toBeGreaterThan(0);
    expect(islands.map(({ mismatch }) => mismatch)).toEqual(islands.map(() => null));
  });
});

describe('koordinat alanı', () => {
  it('boş alan okunmaz; hata türü ya da nokta döner', () => {
    expect(readPoint({ coordinates: ' ' })).toBeNull();
    expect(readPoint({ coordinates: '38.5, 39.25' })).toEqual({ point: { lat: 38.5, lon: 39.25 } });
    expect(readPoint({ coordinates: 'maps.google.com' })).toEqual({ error: 'link' });
  });
});

describe('aynı adlı kayıt', () => {
  const key = 'yer:kmja3kb12';
  const source = atlasFor({ ...EMPTY_JOURNAL, own: { [key]: { name: 'Dedemin Bağı', province: 23 } } });

  it('ad katlanarak aranır: atlasın yeri, lezzeti ve kendi eklediğin; başka ilde ve boş adda aranmaz', () => {
    expect(sameNamedRecord(source, { name: ' HARPUT KALESI ', province: 23 }, null)).toEqual({ type: 'yer', id: '23-harput-kalesi', name: 'Harput Kalesi' });
    expect(sameNamedRecord(source, { name: 'harput köftesi', province: 23 }, null)?.type).toBe('lezzet');
    expect(sameNamedRecord(source, { name: 'dedemin bağı', province: 23 }, null)?.id).toBe('kmja3kb12');
    expect(sameNamedRecord(source, { name: 'Harput Kalesi', province: 44 }, null)).toBeUndefined();
    expect(sameNamedRecord(source, { name: 'Harput Kalesi', province: null }, null)).toBeUndefined();
    expect(sameNamedRecord(source, { name: '', province: 23 }, null)).toBeUndefined();
  });

  it('düzenlenen kayıt kendisiyle karşılaştırılmaz', () => {
    expect(sameNamedRecord(source, { name: 'Dedemin bağı', province: 23 }, key)).toBeUndefined();
  });
});
