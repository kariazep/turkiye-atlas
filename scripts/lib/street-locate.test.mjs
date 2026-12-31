import { describe, expect, it } from 'vitest';
import { distanceKm, KM_PER_DEGREE } from '../../src/lib/distance.ts';
import {
  assess,
  clusterWays,
  compareMahalle,
  densify,
  hasStreetWord,
  locateStreet,
  mahalleOfAddress,
  selectStreetRecords,
  streetOfName,
  streetsOfAddress,
} from './street-locate.ts';

// Elle hesap için: verilen noktanın kuzeyine ve doğusuna metre.
const BASE = { lat: 39, lon: 32 };
const LAT_M = 1 / (KM_PER_DEGREE * 1000);
const LON_M = LAT_M / Math.cos((BASE.lat * Math.PI) / 180);
const at = (north, east) => [BASE.lat + north * LAT_M, BASE.lon + east * LON_M];
const meters = (a, b) => distanceKm(a, b) * 1000;
const inside = () => 'icinde';

const way = (id, name, points, extra = {}) => ({ id: `way/${id}`, highway: 'residential', name, points, ...extra });
const data = (roots, ways) => ({ roots: roots.map(([root, family, rootOnly = 0]) => ({ root, family, rootOnly })), ways });
const street = (root, family) => ({ root, family });
const primaryOf = (address) => streetsOfAddress(address).primary;

describe('adresten sokak', () => {
  it('mahalleli ve mahallesiz adres', () => {
    expect(primaryOf('Reşatbey Mahallesi Atatürk Caddesi No:12, Seyhan')).toEqual(street('ataturk', 'cadde'));
    expect(primaryOf('Atatürk Caddesi 12')).toEqual(street('ataturk', 'cadde'));
  });

  it('mahalle sözcüğünü tür sözcüğü izliyorsa ad sokağın adıdır', () => {
    expect(primaryOf('Yeni Mahalle Caddesi No 3')).toEqual(street('yeni mahalle', 'cadde'));
  });

  it('iki sokaklı adreste sonuncusu asıldır', () => {
    expect(primaryOf('Cumhuriyet Caddesi, 5. Sokak No:1')).toEqual(street('5', 'sokak'));
  });

  it('parantez içindeki yedektir; dışarıda sokak yoksa asıl olur', () => {
    const found = streetsOfAddress('Gül Sokak (Lale Caddesi girişi) No:2');
    expect(found.primary).toEqual(street('gul', 'sokak'));
    expect(found.backups).toEqual([street('lale', 'cadde')]);
    expect(streetsOfAddress('Çarşı içi (Lale Caddesi)')).toEqual({ primary: street('lale', 'cadde'), backups: [] });
  });

  it('noktalı virgül de böler', () => {
    expect(primaryOf('Cumhuriyet Caddesi; Lale Sokak')).toEqual(street('lale', 'sokak'));
  });

  it('numaralı sokak ve art arda tür sözcüğü', () => {
    expect(primaryOf('1466. Sokak No:5')).toEqual(street('1466', 'sokak'));
    expect(primaryOf('Ahlat Yolu Caddesi')).toEqual(street('ahlat yolu', 'cadde'));
  });

  it('kısaltmalar ve "nolu"', () => {
    expect(primaryOf('İnönü Cad. No:1')).toEqual(street('inonu', 'cadde'));
    expect(primaryOf('Lale Sk. 4')).toEqual(street('lale', 'sokak'));
    expect(primaryOf('Mimar Sinan Blv.')).toEqual(street('mimar sinan', 'bulvar'));
    expect(primaryOf('12 Nolu Sokak')).toEqual(street('12', 'sokak'));
  });

  it('sokak sözcüğü olmayan adres', () => {
    expect(primaryOf('Alsancak, Konak')).toBeNull();
    expect(hasStreetWord('Alsancak, Konak')).toBe(false);
    expect(hasStreetWord('Kordon Yolu')).toBe(true);
  });

  it('yol adı: tür sözcüğü yoksa aile boştur', () => {
    expect(streetOfName('Kurtuluş Caddesi')).toEqual(street('kurtulus', 'cadde'));
    expect(streetOfName('Kurtuluş')).toEqual({ root: 'kurtulus', family: null });
  });
});

describe('adresten mahalle', () => {
  const find = (address, district = 'Seyhan', province = 'Adana') => mahalleOfAddress(address, district, province);

  it('açık ve örtük biçim; sondaki köyü atılır', () => {
    expect(find('Reşatbey Mahallesi, Atatürk Caddesi')).toBe('resatbey');
    expect(find('Alsancak, 1466. Sokak')).toBe('alsancak');
    expect(find('Cumalıkızık Köyü, Saray Sokak')).toBe('cumalikizik');
  });

  it('tanımlayıcı sözcüklü, rakamlı ve uzun bölüm elenir', () => {
    expect(find('Dünya Kavşağı, Atatürk Caddesi')).toBeNull();
    expect(find('Kat 2, Atatürk Caddesi')).toBeNull();
    expect(find('Eski Büyük Taş Han, Atatürk Caddesi')).toBeNull();
  });

  it('açık biçim örtükten önce gelir; ilk uyan alınır', () => {
    expect(find('Cunda, Mithatpaşa Mahallesi, Lale Sokak, Barbaros Mahallesi')).toBe('mithatpasa');
    expect(find('Cunda, Sahil, Lale Sokak')).toBe('cunda');
  });

  it('iki nokta böler, parantez içi atılır', () => {
    expect(find('Adres: Alsancak, Lale Sokak')).toBe('alsancak');
    expect(find('Lale Sokak: Alsancak')).toBe('alsancak');
    expect(find('(Göztepe Mahallesi) Lale Sokak, Alsancak')).toBe('alsancak');
  });

  it('ilçe ya da il adına eşit örtük aday atlanır; açık ad atlanmaz', () => {
    expect(find('Odunpazarı, Lale Sokak, Akarbaşı', 'Odunpazarı', 'Eskişehir')).toBe('akarbasi');
    expect(find('Lale Sokak, Odunpazarı, Eskişehir', 'Odunpazarı', 'Eskişehir')).toBeNull();
    expect(find('Yenişehir Mahallesi, Lale Sokak', 'Yenişehir', 'Diyarbakır')).toBe('yenisehir');
  });
});

describe('mahalle karşılaştırması', () => {
  it('Türkçe harf, "Mahallesi" eki, bitişik ve ayrı yazım', () => {
    expect(compareMahalle('resatbey', { city_district: 'Reşatbey Mahallesi' })).toBe('uyuyor');
    expect(compareMahalle('asmalimescit', { quarter: 'Asmalı Mescit' })).toBe('uyuyor');
    expect(compareMahalle('cumalikizik', { village: 'Cumalıkızık Köyü' })).toBe('uyuyor');
    expect(compareMahalle('yayla', { hamlet: 'Yayla' })).toBe('uyuyor');
    expect(compareMahalle('moda', { borough: 'Moda' })).toBe('uyuyor');
  });

  it('uymuyor ve yanitta-yok; town ve city sayılmaz', () => {
    expect(compareMahalle('toros', { suburb: 'Güzelyalı' })).toBe('uymuyor');
    expect(compareMahalle('seyhan', { town: 'Seyhan', city: 'Adana' })).toBe('yanitta-yok');
    expect(compareMahalle('seyhan', { suburb: 'Reşatbey', town: 'Seyhan' })).toBe('uymuyor');
  });
});

describe('yol çizgisi', () => {
  it('25 m adımla sıklaştırır; köşeler kalır', () => {
    const points = densify([at(0, 0), at(0, 60)]);
    expect(points).toHaveLength(4);
    expect(meters(points[0], points[1])).toBeCloseTo(25, 1);
    expect(meters(points[0], points[3])).toBeCloseTo(60, 1);
  });

  it('kümeleme: 150 m tek, 300 m iki, tam 200 m iki küme', () => {
    const line = (north) => densify([at(north, 0), at(north, 100)]);
    expect(clusterWays([line(0), line(150)])).toHaveLength(1);
    expect(clusterWays([line(0), line(300)])).toHaveLength(2);
    expect(clusterWays([line(0), line(200)])).toHaveLength(2);
    expect(clusterWays([line(0), line(150), line(300)])).toHaveLength(1);
  });
});

describe('sokağın sınıfı ve noktası', () => {
  const lale = street('lale', 'sokak');
  const roots = [['lale', 'sokak']];

  it('kök aynı, aile farklı eşleşmez; yalnız kökü tutan sayısı dosyadan gelir', () => {
    const result = locateStreet(street('kurtulus', 'cadde'), data([['kurtulus', 'cadde', 1]], [way(1, 'Kurtuluş Sokağı', [at(0, 0), at(0, 50)])]), inside);
    expect(result).toEqual({ class: 'bulunamadi', rootOnly: 1 });
  });

  it('alt_name ve old_name üzerinden eşleşir; yapım halindeki yol sayılmaz', () => {
    const points = [at(0, 0), at(0, 100)];
    for (const extra of [{ alt_name: 'Gül Sokak;Lale Sokak' }, { old_name: 'Lale Sokak' }]) {
      expect(locateStreet(lale, data(roots, [way(1, 'Menekşe Sokak', points, extra)]), inside).class).toBe('tek');
    }
    for (const highway of ['construction', 'proposed', 'platform', 'busway', 'corridor']) {
      expect(locateStreet(lale, data(roots, [way(1, 'Lale Sokak', points, { highway })]), inside).class).toBe('bulunamadi');
    }
  });

  it('listede olmayan sokak ve çekilmemiş il: cekilmedi', () => {
    expect(locateStreet(lale, data([['lale', 'cadde']], []), inside).class).toBe('cekilmedi');
    expect(locateStreet(lale, undefined, inside).class).toBe('cekilmedi');
  });

  it('cok, ilce-disinda, ilce-bilinmiyor', () => {
    const two = data(roots, [way(1, 'Lale Sokak', [at(0, 0), at(0, 100)]), way(2, 'Lale Sokak', [at(5000, 0), at(5000, 100)])]);
    expect(locateStreet(lale, two, inside).class).toBe('cok');
    expect(locateStreet(lale, two, () => 'disinda').class).toBe('ilce-disinda');
    expect(locateStreet(lale, two, () => 'bilinmiyor').class).toBe('ilce-bilinmiyor');
    // Yalnız biri ilçedeyse tek.
    expect(locateStreet(lale, two, ({ lat }) => (lat < 39.01 ? 'yakin' : 'disinda')).class).toBe('tek');
  });

  it('elle hesaplanmış çizgi: nokta ortada, belirsizlik yarım boy', () => {
    const result = locateStreet(lale, data(roots, [way(1, 'Lale Sokak', [at(0, 0), at(0, 200)])]), inside);
    expect(result.class).toBe('tek');
    // Yuvarlanan nokta orta noktadan 0,3 m kayar; belirsizlik yazılan noktadandır.
    expect(result.radius).toBe(101);
    expect(meters(result.point, { lat: BASE.lat, lon: at(0, 100)[1] })).toBeLessThan(1);
    // Beş ondalık haneye yuvarlanır.
    expect(result.point.lat).toBe(Math.round(result.point.lat * 1e5) / 1e5);
    expect(result.point.lon).toBe(Math.round(result.point.lon * 1e5) / 1e5);
  });

  it('belirsizlik yazılacak (yuvarlanmış) noktadan hesaplanır', () => {
    // Başlangıç 39,000004: nokta 39'a yuvarlanır ve 100 m kuzeydeki uca uzaklık 100,45 m olur.
    const start = [39.000004, 32];
    const north = data(roots, [way(1, 'Lale Sokak', [start, [start[0] + 100 * LAT_M, 32]])]);
    const result = locateStreet(lale, north, ({ lat }) => (lat === start[0] ? 'icinde' : 'yakin'));
    expect(result.point).toEqual({ lat: 39, lon: 32 });
    expect(result.radius).toBe(101);
  });

  // Yalnız başlangıç ilçede: nokta orası, belirsizlik yolun boyu.
  const fromStart = (length) =>
    locateStreet(lale, data(roots, [way(1, 'Lale Sokak', [at(0, 0), at(length, 0)])]), ({ lat }) =>
      lat === BASE.lat ? 'icinde' : 'yakin',
    );

  it('belirsizlik metreye yukarı yuvarlanır', () => {
    expect(fromStart(120.2).radius).toBe(121);
  });

  it('500 m sınırı: tam 500 yazılabilir, 501 uzun sokak', () => {
    const decide = (length) =>
      assess(
        { id: '1-a', plate: 1, district: 'Seyhan', address: 'Lale Sokak' },
        {
          data: data(roots, [way(1, 'Lale Sokak', [at(0, 0), at(length, 0)])]),
          districtStatus: (_plate, _district, { lat }) => (lat === BASE.lat ? 'icinde' : 'yakin'),
          provinceName: 'Adana',
        },
      );
    expect(decide(500)).toMatchObject({ radius: 500, decision: 'yazilabilir' });
    expect(decide(501)).toMatchObject({ radius: 501, decision: 'uzun-sokak' });
  });

  it('ilçede tek köşesi olan uzun yol sıfır vermez: uzaklık ilçe ve yakınındaki bütün noktalaradır', () => {
    const long = data(roots, [way(1, 'Lale Sokak', [at(0, 0), at(0, 400)])]);
    const onlyStart = ({ lon }) => (meters({ lat: 39, lon }, BASE) < 1 ? 'icinde' : 'yakin');
    expect(locateStreet(lale, long, onlyStart).radius).toBe(400);
    // Dışarıdaki noktalar belirsizliğe katılmaz; en küçük değer 1.
    const onlyCorner = ({ lon }) => (meters({ lat: 39, lon }, BASE) < 1 ? 'icinde' : 'disinda');
    expect(locateStreet(lale, long, onlyCorner).radius).toBe(1);
  });
});

describe('kayıt değerlendirmesi', () => {
  const record = { id: '1-ornek', plate: 1, district: 'Seyhan', address: 'Reşatbey Mahallesi, Lale Sokak No:1' };
  const roots = [['lale', 'sokak']];
  const short = data(roots, [way(1, 'Lale Sokak', [at(0, 0), at(0, 200)])]);
  const context = (streetData, address, extra = {}) => ({ data: streetData, districtStatus: inside, provinceName: 'Adana', ...extra, address });
  const run = (streetData, { address = record.address, cached } = {}) =>
    assess({ ...record, address }, context(streetData, address, { cached }));
  const cachedAt = (north, east, addressParts = { suburb: 'Reşatbey' }) => ({
    lat: at(north, east)[0],
    lon: at(north, east)[1],
    fetchedOn: '2026-12-31',
    address: addressParts,
  });

  it('yazilabilir: mahalle uyuyor ya da adreste yok', () => {
    expect(run(short, { cached: cachedAt(0, 100) })).toMatchObject({ class: 'tek', radius: 101, mahalle: 'uyuyor', decision: 'yazilabilir' });
    expect(run(short, { address: 'Lale Sokak No:1' })).toMatchObject({ mahalle: 'adreste-yok', decision: 'yazilabilir' });
  });

  it('her neden için bir örnek', () => {
    expect(run(short).decision).toBe('mahalle-sorulmadi');
    expect(run(short, { cached: cachedAt(0, 100, { suburb: 'Toros' }) }).decision).toBe('mahalle-uymuyor');
    expect(run(short, { cached: cachedAt(0, 100, { town: 'Seyhan' }) }).decision).toBe('yanitta-mahalle-yok');
    const long = data(roots, [way(1, 'Lale Sokak', [at(0, 0), at(0, 2000)])]);
    expect(run(long).decision).toBe('uzun-sokak');
    expect(run(data(roots, [])).decision).toBe('bulunamadi');
    const two = data(roots, [...short.ways, way(2, 'Lale Sokak', [at(5000, 0), at(5000, 100)])]);
    expect(run(two).decision).toBe('cok');
    const statusAll = (status) =>
      assess(record, { ...context(short, record.address), districtStatus: () => status }).decision;
    expect(statusAll('disinda')).toBe('ilce-disinda');
    expect(statusAll('bilinmiyor')).toBe('ilce-bilinmiyor');
    expect(run(data([], [])).decision).toBe('cekilmedi');
    expect(run(short, { address: 'Alsancak' }).decision).toBe('ayristirilamadi');
  });

  it('önbellekteki nokta 30 metreden yakınsa geçerli, 30 m ve üstü kaymışsa geçersiz', () => {
    const point = run(short).point;
    const shifted = (north) => ({ lat: point.lat + north * LAT_M, lon: point.lon, address: { suburb: 'Reşatbey' } });
    expect(run(short, { cached: shifted(25) }).mahalle).toBe('uyuyor');
    expect(run(short, { cached: shifted(30) }).mahalle).toBe('sorulmadi');
  });

  it('asıl sokak çok ya da ilçe dışı çıkarsa yedek denenmez', () => {
    const address = 'Gül Sokak (Lale Sokak)';
    const both = [['gul', 'sokak'], ...roots];
    const gul = (id, north) => way(id, 'Gül Sokak', [at(north, 0), at(north, 100)]);
    const two = data(both, [...short.ways, gul(2, 3000), gul(3, 9000)]);
    expect(run(two, { address })).toMatchObject({ street: street('gul', 'sokak'), via: 'asil', class: 'cok' });
    const outside = assess(
      { ...record, address },
      {
        ...context(data(both, [...short.ways, gul(2, 3000)]), address),
        districtStatus: (_plate, _district, { lat }) => (lat < 39.01 ? 'icinde' : 'disinda'),
      },
    );
    expect(outside).toMatchObject({ street: street('gul', 'sokak'), via: 'asil', class: 'ilce-disinda' });
  });

  it('parantez içi yedek yalnız asıl sokak bulunamadıysa denenir', () => {
    const address = 'Gül Sokak (Lale Sokak)';
    const both = [['gul', 'sokak'], ...roots];
    expect(run(data(both, short.ways), { address })).toMatchObject({ street: street('lale', 'sokak'), via: 'parantez', class: 'tek' });
    const far = data(both, [...short.ways, way(2, 'Gül Sokak', [at(0, 0), at(0, 3000)])]);
    expect(run(far, { address })).toMatchObject({ street: street('gul', 'sokak'), via: 'asil', decision: 'uzun-sokak' });
  });
});

describe('kayıt kümeleri', () => {
  const venue = (id, extra) => ({ id, name: id, district: 'Seyhan', address: 'Lale Sokak', lat: null, lon: null, ...extra });

  it('aday, approx ve sınama kayıtlarını ayırır', () => {
    const venues = [
      venue('aday'),
      venue('gecici', { status: 'gecici-kapali' }),
      venue('kapali', { status: 'kapandi' }),
      venue('sokaksiz', { address: 'Alsancak' }),
      venue('yaklasik', { approx: { lat: 39, lon: 32, radius: 10 } }),
      venue('yaklasik-sokaksiz', { address: 'Alsancak', approx: { lat: 39, lon: 32, radius: 10 } }),
      venue('konumlu', { lat: 39, lon: 32 }),
    ];
    const { candidates, approx, sinama } = selectStreetRecords([{ province: 1, venues }]);
    expect(candidates.map(({ id }) => id)).toEqual(['aday', 'gecici']);
    expect(approx.map(({ id }) => id)).toEqual(['yaklasik', 'yaklasik-sokaksiz']);
    expect(sinama.map(({ id }) => id)).toEqual(['konumlu']);
    expect(candidates[0].plate).toBe(1);
  });
});
