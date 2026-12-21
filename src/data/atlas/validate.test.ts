import { describe, expect, it } from 'vitest';
import { provinces } from '../provinces';
import { atlasByPlate, atlasFilesByPath } from './index';
import { validateAtlas } from './validate';

const PLATES = provinces.map((p) => p.plate);

// Uydurma, test amaçlı küçük ve geçerli bir dosya; gerçek içerik değildir.
function fixture() {
  return {
    schemaVersion: 1,
    province: 23,
    updatedOn: '2026-12-12',
    places: [
      {
        id: '23-ornek-kale',
        name: 'Örnek Kale',
        district: 'Merkez',
        kind: 'kale',
        lat: 38.7,
        lon: 39.2,
        why: 'Test için yazılmış örnek not.',
        sources: ['Kaynak A', 'Kaynak B'],
        verifiedOn: '2026-12-01',
      },
    ],
    foods: [
      {
        id: '23-ornek-yemek',
        name: 'Örnek yemek',
        category: 'yemek',
        registered: true,
        registrationType: 'mahreç',
        description: 'Test için yazılmış örnek açıklama.',
        sources: ['Kaynak A', 'Kaynak B'],
        verifiedOn: '2026-12-01',
      },
    ],
    venues: [
      {
        id: '23-ornek-lokanta',
        name: 'Örnek Lokanta',
        district: 'Merkez',
        address: '',
        lat: 38.68,
        lon: 39.22,
        foods: ['23-ornek-yemek'],
        why: 'Test için yazılmış örnek not.',
        sources: ['Kaynak A', 'Kaynak B'],
        verifiedOn: '2026-12-01',
      },
    ],
  };
}

type Fixture = ReturnType<typeof fixture>;

// Fixture'ı değiştirip doğrular.
function run(change: (f: Fixture) => void) {
  const f = fixture();
  change(f);
  return validateAtlas(f, PLATES);
}

// Belirli bir alan için tam bir hata çıktığını doğrular.
function expectError(change: (f: Fixture) => void, fragment: string) {
  const result = run(change);
  expect(result.errors.some((e) => e.includes(fragment)), `"${fragment}" beklendi: ${result.errors.join(' | ')}`).toBe(
    true,
  );
}

// Fixture alanlarına türden bağımsız değer yazmak için.
function set(obj: object, key: string, value: unknown) {
  (obj as Record<string, unknown>)[key] = value;
}

describe('atlas doğrulayıcı: geçerli veri', () => {
  it('geçerli dosya hatasız ve uyarısız geçer', () => {
    const result = validateAtlas(fixture(), PLATES);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.counts).toEqual({ places: 1, foods: 1, venues: 1, venuesWithoutCoords: 0 });
  });

  it('tescilsiz lezzet registrationType null ile geçer; boş adres kabul edilir', () => {
    const result = run((f) => {
      f.foods[0].registered = false;
      set(f.foods[0], 'registrationType', null);
    });
    expect(result.errors).toEqual([]);
  });
});

describe('atlas doğrulayıcı: hatalar', () => {
  it('kök değer nesne değilse', () => {
    expect(validateAtlas([], PLATES).errors).toHaveLength(1);
    expect(validateAtlas(null, PLATES).errors[0]).toContain('nesne');
  });

  it('şema sürümü yanlışsa', () => {
    expectError((f) => set(f, 'schemaVersion', 2), 'Dosya.schemaVersion');
  });

  it('bölüm dizi değilse', () => {
    expectError((f) => set(f, 'venues', {}), 'Dosya.venues');
  });

  it('eksik alan', () => {
    expectError((f) => delete (f.places[0] as Partial<Fixture['places'][0]>).name, 'places[0] (23-ornek-kale).name');
  });

  it('yanlış tür', () => {
    expectError((f) => set(f.foods[0], 'registered', 'evet'), 'foods[0] (23-ornek-yemek).registered');
  });

  it('bilinmeyen yer türü', () => {
    expectError((f) => (f.places[0].kind = 'saray'), 'places[0] (23-ornek-kale).kind');
  });

  it('bilinmeyen lezzet kategorisi', () => {
    expectError((f) => (f.foods[0].category = 'kebap'), 'foods[0] (23-ornek-yemek).category');
  });

  it('bozuk kimlik biçimi', () => {
    expectError((f) => (f.places[0].id = '23-Örnek_Kale'), '.id: yalnızca küçük ASCII');
  });

  it('kimlik bölümler arasında tekrarlanırsa', () => {
    expectError((f) => (f.foods[0].id = '23-ornek-kale'), 'foods[0] (23-ornek-kale).id: kimlik dosyada birden fazla');
  });

  it('kimlik plaka ile başlamazsa', () => {
    expectError((f) => (f.places[0].id = '24-ornek-kale'), 'places[0] (24-ornek-kale).id: "23-" ile başlamalı');
  });

  it('plaka il listesinde yoksa', () => {
    expectError((f) => (f.province = 82), 'Dosya.province: 82');
    expectError((f) => set(f, 'province', '23'), 'Dosya.province: tam sayı');
  });

  it('lat ve lon biri sayı biri null ise', () => {
    expectError((f) => set(f.venues[0], 'lon', null), 'venues[0] (23-ornek-lokanta).lat: lat ve lon ikisi birlikte');
  });

  it('enlem Türkiye kutusu dışındaysa', () => {
    expectError((f) => (f.places[0].lat = 34.9), 'places[0] (23-ornek-kale).lat: 34.9');
  });

  it('boylam Türkiye kutusu dışındaysa', () => {
    expectError((f) => (f.places[0].lon = 45.5), 'places[0] (23-ornek-kale).lon: 45.5');
  });

  it('boş why, description, name, district', () => {
    expectError((f) => (f.places[0].why = '  '), 'places[0] (23-ornek-kale).why: boş olmamalı');
    expectError((f) => (f.foods[0].description = ''), 'foods[0] (23-ornek-yemek).description: boş olmamalı');
    expectError((f) => (f.venues[0].name = ''), 'venues[0] (23-ornek-lokanta).name: boş olmamalı');
    expectError((f) => (f.venues[0].district = ''), 'venues[0] (23-ornek-lokanta).district: boş olmamalı');
  });

  it('280 karakterden uzun metin', () => {
    expectError((f) => (f.places[0].why = 'a'.repeat(281)), 'places[0] (23-ornek-kale).why: en fazla 280');
    expect(run((f) => (f.places[0].why = 'a'.repeat(280))).errors).toEqual([]);
  });

  it('kaynak listesi boşsa ya da boş kaynak adı varsa', () => {
    expectError((f) => (f.foods[0].sources = []), 'foods[0] (23-ornek-yemek).sources: en az bir');
    expectError((f) => (f.foods[0].sources = ['Kaynak A', ' ']), 'foods[0] (23-ornek-yemek).sources[1]');
  });

  it('ISO olmayan ya da geçersiz tarih', () => {
    expectError((f) => (f.updatedOn = '2026-13-01'), 'Dosya.updatedOn');
    expectError((f) => (f.places[0].verifiedOn = '12.12.2026'), 'places[0] (23-ornek-kale).verifiedOn');
    expectError((f) => (f.places[0].verifiedOn = '2026-02-30'), 'places[0] (23-ornek-kale).verifiedOn');
  });

  it('mekânın lezzet kimliği yoksa ya da liste boşsa', () => {
    expectError((f) => (f.venues[0].foods = ['23-yok']), 'venues[0] (23-ornek-lokanta).foods[0]: "23-yok"');
    expectError((f) => (f.venues[0].foods = []), 'venues[0] (23-ornek-lokanta).foods: en az bir');
  });

  it('registered false iken registrationType doluysa', () => {
    expectError((f) => (f.foods[0].registered = false), 'foods[0] (23-ornek-yemek).registrationType: registered false');
  });

  it('registrationType izinli değerlerden değilse', () => {
    expectError((f) => (f.foods[0].registrationType = 'menşei'), 'foods[0] (23-ornek-yemek).registrationType');
  });

  it('yerin koordinatı yoksa', () => {
    expectError((f) => {
      set(f.places[0], 'lat', null);
      set(f.places[0], 'lon', null);
    }, 'places[0] (23-ornek-kale).lat: koordinat zorunlu');
  });
});

describe('atlas doğrulayıcı: uyarılar', () => {
  it('koordinatsız mekân uyarı verir ve sayılır', () => {
    const result = run((f) => {
      set(f.venues[0], 'lat', null);
      set(f.venues[0], 'lon', null);
    });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual(['venues[0] (23-ornek-lokanta).lat: mekânın koordinatı yok']);
    expect(result.counts.venuesWithoutCoords).toBe(1);
  });

  it('tek kaynaklı kayıt uyarı verir', () => {
    const result = run((f) => (f.foods[0].sources = ['Kaynak A']));
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual(['foods[0] (23-ornek-yemek).sources: yalnızca bir kaynak var']);
  });

  it('365 günden eski doğrulama uyarı verir; tam 365 gün vermez', () => {
    const stale = run((f) => (f.places[0].verifiedOn = '2025-12-11'));
    expect(stale.errors).toEqual([]);
    expect(stale.warnings).toEqual(['places[0] (23-ornek-kale).verifiedOn: güncelleme tarihinden 365 günden daha eski']);
    expect(run((f) => (f.places[0].verifiedOn = '2025-12-12')).warnings).toEqual([]);
  });
});

describe('gerçek atlas dosyaları', () => {
  it('src/data/atlas altındaki her dosya hatasız geçer (dosya yoksa da geçer)', () => {
    for (const [path, file] of Object.entries(atlasFilesByPath)) {
      const result = validateAtlas(file, PLATES);
      expect(result.errors, path).toEqual([]);
      // Dosya adı "<plaka>-" ile başlamalı.
      expect(path.startsWith(`./${file.province}-`), path).toBe(true);
    }
    expect(Object.keys(atlasByPlate)).toHaveLength(Object.keys(atlasFilesByPath).length);
  });
});
