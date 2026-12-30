import { describe, expect, it } from 'vitest';
import { DEFAULT_STAMP_THRESHOLD } from '../lib/journal/model';
import { MAX_RECENT_SEARCHES } from '../lib/prefs/prefs';
import { QUIZ_LENGTH } from '../lib/quiz';
import { toLowerTr } from '../lib/turkish';
import { STALE_AFTER_DAYS } from '../lib/version';
import { strings } from '../strings';
import { parseReleases, releases } from './releases';

const entry = { version: '1.8.0', dataDate: '2026-12-25', added: 4, updated: 56, notes: ['Bir not.'] };

describe('parseReleases', () => {
  it('geçerli listeyi aynen döndürür', () => {
    const list = [{ ...entry, version: '1.10.0', notes: [] }, { ...entry, version: '1.9.2', notes: ['a', 'b', 'x'.repeat(140)] }, entry];
    expect(parseReleases(list)).toEqual(list);
  });

  it('dizi ya da nesne olmayanı, eksik ve tanınmayan alanı reddeder', () => {
    for (const data of [null, {}, 'x', [null], ['1.8.0'], [[]]]) {
      expect(() => parseReleases(data), JSON.stringify(data)).toThrow();
    }
    for (const field of Object.keys(entry)) {
      expect(() => parseReleases([{ ...entry, [field]: undefined }]), field).toThrow();
    }
    expect(() => parseReleases([{ ...entry, removed: 1 }])).toThrow(/removed/);
  });

  it('bozuk sürüm adını reddeder', () => {
    for (const version of ['1.8', 'v1.8.0', '1.8.0-beta', '01.8.0', '1.8.0\n', '', 180]) {
      expect(() => parseReleases([{ ...entry, version }]), String(version)).toThrow(/sürüm/);
    }
  });

  it('bozuk ya da gerçek olmayan tarihi reddeder', () => {
    for (const dataDate of ['25.12.2026', '2026-2-3', '2026-13-01', '2026-02-29', '2026-12-25T00:00', '']) {
      expect(() => parseReleases([{ ...entry, dataDate }]), dataDate).toThrow(/tarih/);
    }
    expect(parseReleases([{ ...entry, dataDate: '2028-02-29' }])).toHaveLength(1);
  });

  it('negatif ya da tam olmayan sayıyı reddeder', () => {
    for (const value of [-1, 1.5, '4', null, Number.NaN]) {
      expect(() => parseReleases([{ ...entry, added: value }]), String(value)).toThrow(/added/);
      expect(() => parseReleases([{ ...entry, updated: value }]), String(value)).toThrow(/updated/);
    }
  });

  it('üçten çok notu, boş notu ve 140 karakteri aşan notu reddeder', () => {
    for (const notes of [['a', 'b', 'c', 'd'], [''], ['  '], ['x'.repeat(141)], [1], 'not']) {
      expect(() => parseReleases([{ ...entry, notes }]), JSON.stringify(notes)).toThrow(/not/);
    }
  });

  it('yeniden eskiye sırayı sayı olarak denetler, yinelenen sürümü reddeder', () => {
    const of = (...versions: string[]) => versions.map((version) => ({ ...entry, version }));
    expect(parseReleases(of('2.0.0', '1.10.0', '1.9.9'))).toHaveLength(3);
    expect(() => parseReleases(of('1.9.0', '1.10.0'))).toThrow(/yeniden eskiye/);
    expect(() => parseReleases(of('1.8.0', '1.8.0'))).toThrow(/yineleniyor/);
  });
});

describe('releases.json', () => {
  const releaseOf = (version: string) => {
    const release = releases.find((item) => item.version === version);
    if (release === undefined) throw new Error(`${version} yok`);
    return release;
  };

  it('geçerlidir ve 1.7.0 satırını içerir', () => {
    expect(releases.find((release) => release.version === '1.7.0')).toEqual({
      version: '1.7.0',
      dataDate: '2026-12-21',
      added: 74,
      updated: 0,
      notes: ['İstanbul eklendi; atlas 81 il ve 2.093 kayıt oldu.'],
    });
  });

  it('verisi değişmeyen sürüm önceki sürümün veri tarihini taşır', () => {
    const unchanged = releases.slice(0, -1).flatMap((release, index) => (release.added + release.updated === 0 ? [[release, releases[index + 1]]] : []));
    expect(unchanged.map(([{ version }]) => version)).toContain('1.16.1');
    for (const [release, previous] of unchanged) {
      expect(release.dataDate, release.version).toBe(previous.dataDate);
    }
  });

  it('en üstte 1.35.2 vardır: atlas verisi değişmedi', () => {
    const { notes, ...counts } = releases[0];
    expect(counts).toEqual({ version: '1.35.2', dataDate: '2026-12-27', added: 0, updated: 0 });
    expect(notes).toHaveLength(3);
  });

  it('1.35.2 notları diske işlemeyi, yarım kalan kaydın yüklenmesini ve uyarıyı anlatır', () => {
    const { notes } = releaseOf('1.35.2');
    expect(notes[0]).toMatch(/^Defter ve ayar dosyası yazılırken içerik,/);
    expect(notes[0]).toContain('eski dosyanın yerine geçmeden önce depolamaya işlenir');
    expect(notes[0]).toContain('telefonun ani kapanmasına karşı ek önlem');
    expect(notes[1]).toMatch(/^Kayıt yarıda kesilip son yazılan kopya sağlam eski dosyanın yerine geçememişse/);
    expect(notes[1]).toContain('sağlam eski dosyanın yerine geçememişse');
    expect(notes[1]).toContain('açılış artık onu yükler');
    expect(notes[1]).toContain('önceden son işaret görünmüyordu');
    expect(notes[2]).toMatch(/^Kayıt yarıda kesildikten sonraki açılışta/);
    expect(notes[2]).toContain('son yazılan kopya yüklendiyse uyarı artık bunu söyler');
    expect(notes[2]).toContain('"bir önceki sağlam kopya yüklendi" demez');
    // Tırnak içindeki söz ekrandaki eski uyarının metnidir; yeni uyarıda geçmez.
    const quoted = 'bir önceki sağlam kopya yüklendi';
    expect(strings.journal.notices['from-previous']).toContain(quoted);
    expect(strings.journal.notices['from-new']).not.toContain(quoted);
    expect(strings.journal.notices['from-new']).toContain('yazılan son kopya yüklendi');
  });

  it('1.35.1 atlas verisini değiştirmedi', () => {
    const { notes, ...counts } = releaseOf('1.35.1');
    expect(counts).toEqual({ version: '1.35.1', dataDate: '2026-12-27', added: 0, updated: 0 });
    expect(notes).toHaveLength(3);
  });

  it('1.35.1 notları geri tuşunu, durum çubuğu simgelerini ve telefonun büyük yazısını anlatır', () => {
    const { notes } = releaseOf('1.35.1');
    expect(notes[0]).toContain('açık sekmeye yeniden dokunsan da geri tuşu artık aynı ekranda takılmaz');
    expect(notes[0]).toContain('bir basışta önceki ekrana döner');
    expect(notes[1]).toMatch(/^Tema telefonunkinden farklıyken bazı telefonlarda saat ve pil okunmuyordu;/);
    expect(notes[1]).toContain('bunlarda simgeler artık telefonun açık ya da koyu moduna uyar');
    expect(notes[2]).toMatch(/^Telefonun yazı boyu büyükken başlık ve alttaki sekme adları taşmaz,/);
    expect(notes[2]).toContain('uzun il adı tek satıra sığar');
    expect(notes[2]).toContain('listede adın altındaki bilgi kesilmez');
  });

  it('1.35.0 atlas verisini değiştirmedi', () => {
    const { notes, ...counts } = releaseOf('1.35.0');
    expect(counts).toEqual({ version: '1.35.0', dataDate: '2026-12-27', added: 0, updated: 0 });
    expect(notes).toHaveLength(3);
  });

  it('1.35.0 notları yeni ekranı, düğmeleri ve işaretleri ekrandaki adlarıyla anar', () => {
    const { notes } = releaseOf('1.35.0');
    const { copies, nearby, mark } = strings;
    const names = [[copies.title], [nearby.openAppSettings, nearby.openLocationSettings], [mark.word.yer, mark.word.lezzet, mark.sectionLabel]];
    expect(names.map((list, index) => list.filter((name) => !notes[index].includes(`"${name}"`)))).toEqual([[], [], []]);
    expect(notes[0]).toContain('okunabiliyorsa geri yükle');
    expect(notes[1]).toMatch(/haritada yeri olmayan mekânlara bağlantı.*konum varken günün kaydı altta\.$/);
    expect(notes[2]).toContain('derleme tarihi');
    expect(notes[2]).toContain(`${STALE_AFTER_DAYS} günü dolunca uyarı`);
  });

  // v1.34.0 etiketi vardır ama "Yenilikler" satırı bilerek yazılmadı: eksik sanılıp eklenmesin.
  it('1.34.0 satırı yoktur', () => {
    expect(releases.map(({ version }) => version)).not.toContain('1.34.0');
  });

  it('1.33.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.33.0');
    expect(counts).toEqual({ version: '1.33.0', dataDate: '2026-12-27', added: 228, updated: 22 });
    expect(notes).toHaveLength(3);
  });

  it('1.33.0 notları bölgenin yeni mekân sayısını, ilk mekânlarını alan il sayısını, eski mekânların türünü ve kalkan uyarıyı anar; uyarılı yeni mekânları sayar', () => {
    const { notes } = releaseOf('1.33.0');
    expect(notes[0]).toMatch(/^Marmara'nın 11 ilinde 228 yeni mekân.*10'dan 238'e çıktı\. Yedi il ilk mekânlarını aldı\.$/);
    expect(notes[1]).toMatch(/^Bölgenin eski 10 mekânı da türüyle görünür;.*6 mekândan "Gitmeden bakılmalı" uyarısı kalktı\.$/);
    expect(notes[2]).toMatch(/^Yeni 228 mekânın 49'u "Gitmeden bakılmalı" uyarısı taşır; 15'i Kocaeli'de, 7'si Edirne'de, 6'sı Kırklareli'de\./);
  });

  it('1.32.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.32.0');
    expect(counts).toEqual({ version: '1.32.0', dataDate: '2026-12-27', added: 164, updated: 20 });
    expect(notes).toHaveLength(3);
  });

  it('1.32.0 notları bölgenin yeni mekân sayısını, ilk mekânlarını alan il sayısını, eski mekânların türünü ve kalkan uyarıyı anar; uyarılı yeni mekânları sayar, mekân çıkmayan ili söyler', () => {
    const { notes } = releaseOf('1.32.0');
    expect(notes[0]).toMatch(/^İç Anadolu'nun 12 ilinde 164 yeni mekân.*11'den 175'e çıktı\. Altı il ilk mekânlarını aldı\.$/);
    expect(notes[1]).toMatch(/^Bölgenin eski 11 mekânı da türüyle görünür;.*3 mekândan "Gitmeden bakılmalı" uyarısı kalktı\.$/);
    expect(notes[2]).toMatch(/^Yeni 164 mekânın 54'ü "Gitmeden bakılmalı" uyarısı taşır; 10'u Karaman'da, 7'si Kırıkkale'de, 6'sı Nevşehir'de\. Yozgat'ta mekân çıkmadı\.$/);
  });

  it('1.31.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.31.0');
    expect(counts).toEqual({ version: '1.31.0', dataDate: '2026-12-27', added: 177, updated: 37 });
    expect(notes).toHaveLength(3);
  });

  it('1.31.0 notları bölgenin yeni mekân sayısını, ilk mekânlarını alan il sayısını, eski mekânların türünü ve kalkan uyarıyı anar; uyarılı yeni mekânları sayar', () => {
    const { notes } = releaseOf('1.31.0');
    expect(notes[0]).toMatch(/^Karadeniz'in 18 ilinde 177 yeni mekân.*31'den 208'e çıktı\. Altı il ilk mekânlarını aldı\.$/);
    expect(notes[1]).toMatch(/^Bölgenin eski 31 mekânı da türüyle görünür;.*19 mekândan "Gitmeden bakılmalı" uyarısı kalktı\.$/);
    expect(notes[2]).toMatch(/^Yeni 177 mekânın 112'si "Gitmeden bakılmalı" uyarısı taşır; 14'ü Zonguldak'ta, 13'ü Karabük'te, 12'si Artvin'de\.$/);
  });

  it('1.30.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.30.0');
    expect(counts).toEqual({ version: '1.30.0', dataDate: '2026-12-27', added: 142, updated: 24 });
    expect(notes).toHaveLength(3);
  });

  it('1.30.0 notları bölgenin yeni mekân sayısını, ilk mekânlarını alan illeri, eski mekânların türünü ve kalkan uyarıyı anar; uyarılı yeni mekânları sayar', () => {
    const { notes } = releaseOf('1.30.0');
    expect(notes[0]).toMatch(/^Ege'nin 8 ilinde 142 yeni mekân.*22'den 164'e çıktı\. Denizli ve Uşak ilk mekânlarını aldı\.$/);
    expect(notes[1]).toMatch(/^Bölgenin eski 22 mekânı da türüyle görünür;.*4 mekândan "Gitmeden bakılmalı" uyarısı kalktı\.$/);
    expect(notes[2]).toMatch(/^Yeni 142 mekânın 28'i "Gitmeden bakılmalı" uyarısı taşır; 11'i Denizli'de, 6'sı Kütahya'da\.$/);
  });

  it('1.29.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.29.0');
    expect(counts).toEqual({ version: '1.29.0', dataDate: '2026-12-27', added: 163, updated: 23 });
    expect(notes).toHaveLength(3);
  });

  it('1.29.0 notları bölgenin yeni mekân sayısını, ilk mekânlarını alan ili, eski mekânların türünü ve kalkan uyarıyı anar; uyarılı yeni mekânları sayar', () => {
    const { notes } = releaseOf('1.29.0');
    expect(notes[0]).toMatch(/^Akdeniz'in 8 ilinde 163 yeni mekân.*16'dan 179'a çıktı\. Osmaniye ilk mekânlarını aldı\.$/);
    expect(notes[1]).toMatch(/^Bölgenin eski 16 mekânı da türüyle görünür;.*12 mekândan "Gitmeden bakılmalı" uyarısı kalktı\.$/);
    expect(notes[2]).toMatch(/^Yeni 163 mekânın 26'sı "Gitmeden bakılmalı" uyarısı taşır; 13'ü Isparta'da, 7'si Burdur'da\.$/);
  });

  it('1.28.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.28.0');
    expect(counts).toEqual({ version: '1.28.0', dataDate: '2026-12-26', added: 77, updated: 36 });
    expect(notes).toHaveLength(3);
  });

  it('1.28.0 notları bölgenin yeni mekân sayısını, eski mekânların türünü ve kalkan uyarıyı anar; mekân bulunamayan ili söyler', () => {
    const { notes } = releaseOf('1.28.0');
    expect(notes[0]).toMatch(/^Güneydoğu Anadolu'nun 8 ilinde 77 yeni mekân.*35'ten 112'ye çıktı\.$/);
    expect(notes[1]).toMatch(/^Bölgenin eski 35 mekânı da türüyle görünür;.*12 mekândan "Gitmeden bakılmalı" uyarısı kalktı\.$/);
    expect(notes[2]).toMatch(/^Şırnak'ta kurala uyan mekân bulunamadı; Adıyaman ve Kilis'te birer yeni mekân var\.$/);
  });

  it('1.27.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.27.0');
    expect(counts).toEqual({ version: '1.27.0', dataDate: '2026-12-26', added: 103, updated: 21 });
    expect(notes).toHaveLength(3);
  });

  it('1.27.0 notları bölgenin yeni mekânlarını, tür adlarını ve sıralamayı ekrandaki adlarıyla, yüzdenin kuralını anar', () => {
    const { notes } = releaseOf('1.27.0');
    expect(notes[0]).toMatch(/^Doğu Anadolu'nun 14 ilinde 103 yeni mekân/);
    const { kebap, lokanta, tatli, kahvalti } = strings.venueKinds;
    expect([kebap, lokanta, tatli, kahvalti].filter((name) => !notes[1].includes(toLowerTr(name)))).toEqual([]);
    expect(notes[1]).toMatch(/^Doğu Anadolu'da mekânlar türüyle görünür/);
    expect(notes[1]).toContain(`"${strings.sortOptions.byKind}"`);
    expect(notes[2]).toMatch(/yalnızca yer ve lezzetlerden hesaplanır; gidilen mekân sayısı ayrıca yazar\.$/);
  });

  it('1.26.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.26.0');
    expect(counts).toEqual({ version: '1.26.0', dataDate: '2026-12-26', added: 30, updated: 322 });
    expect(notes).toHaveLength(3);
  });

  it('1.26.0 notları 11 ili, "Ne alınır"ı ve 81 ilin tamamlandığını anar; açık olduğu doğrulanamayan yere gitmeden sormayı söyler', () => {
    const { notes } = releaseOf('1.26.0');
    expect(notes[0]).toMatch(/^Marmara'nın 11 ilinde 322 kayda/);
    expect(notes[1]).toContain(`"${strings.sections.alinir}"`);
    expect(notes[2]).toMatch(/"Gitmeden bakılmalı" yazan yere gitmeden sor/);
    expect(notes[2]).toContain('81 ilin hepsi');
  });

  it('1.25.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.25.0');
    expect(counts).toEqual({ version: '1.25.0', dataDate: '2026-12-25', added: 33, updated: 331 });
    expect(notes).toHaveLength(3);
  });

  it('1.25.0 notları 13 ili ve "Ne alınır"ı anar; açık olduğu doğrulanamayan yere gitmeden sormayı söyler', () => {
    const { notes } = releaseOf('1.25.0');
    expect(notes[0]).toMatch(/^İç Anadolu'nun 13 ilinde 331 kayda/);
    expect(notes[1]).toContain(`"${strings.sections.alinir}"`);
    expect(notes[2]).toMatch(/"Gitmeden bakılmalı" yazan yere gitmeden sor/);
  });

  it('1.24.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.24.0');
    expect(counts).toEqual({ version: '1.24.0', dataDate: '2026-12-25', added: 50, updated: 456 });
    expect(notes).toHaveLength(3);
  });

  it('1.24.0 notları 18 ili ve "Ne alınır"ı anar; açık olduğu doğrulanamayan yere gitmeden sormayı söyler', () => {
    const { notes } = releaseOf('1.24.0');
    expect(notes[0]).toMatch(/^Karadeniz'in 18 ilinde 456 kayda/);
    expect(notes[1]).toContain(`"${strings.sections.alinir}"`);
    expect(notes[2]).toMatch(/"Gitmeden bakılmalı" yazan yere gitmeden sor/);
  });

  it('1.23.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.23.0');
    expect(counts).toEqual({ version: '1.23.0', dataDate: '2026-12-25', added: 49, updated: 212 });
    expect(notes).toHaveLength(3);
  });

  it('1.23.0 notları 8 ili ve "Ne alınır"ı anar; açık olduğu doğrulanamayan yere gitmeden sormayı söyler', () => {
    const { notes } = releaseOf('1.23.0');
    expect(notes[0]).toMatch(/^Ege'nin 8 ilinde 243 kayda/);
    expect(notes[1]).toContain(`"${strings.sections.alinir}"`);
    expect(notes[2]).toMatch(/"Gitmeden bakılmalı" yazan yere gitmeden sor/);
  });

  it('1.22.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.22.0');
    expect(counts).toEqual({ version: '1.22.0', dataDate: '2026-12-25', added: 34, updated: 191 });
    expect(notes).toHaveLength(3);
  });

  it('1.22.0 notları 8 ili ve "Ne alınır"ı anar; açık olduğu doğrulanamayan yere gitmeden sormayı söyler', () => {
    const { notes } = releaseOf('1.22.0');
    expect(notes[0]).toMatch(/^Akdeniz'in 8 ilinde 210 kayda/);
    expect(notes[1]).toContain(`"${strings.sections.alinir}"`);
    expect(notes[2]).toMatch(/"Gitmeden bakılmalı" yazan yere gitmeden sor/);
  });

  it('1.21.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.21.0');
    expect(counts).toEqual({ version: '1.21.0', dataDate: '2026-12-24', added: 39, updated: 219 });
    expect(notes).toHaveLength(3);
  });

  it('1.21.0 notları 9 ili ve "Ne alınır"ı anar; açık olduğu doğrulanamayan yere gitmeden sormayı söyler', () => {
    const { notes } = releaseOf('1.21.0');
    expect(notes[0]).toMatch(/^Güneydoğu Anadolu'nun 9 ilinde 241 kayda/);
    expect(notes[1]).toContain(`"${strings.sections.alinir}"`);
    expect(notes[2]).toMatch(/"Gitmeden bakılmalı" yazan yere gitmeden sor/);
  });

  it('1.20.0 yeni kayıt ekledi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.20.0');
    expect(counts).toEqual({ version: '1.20.0', dataDate: '2026-12-24', added: 33, updated: 306 });
    expect(notes).toHaveLength(3);
  });

  it('1.20.0 notları 13 ili ve "Ne alınır"ı anar; açık olduğu doğrulanamayan yere gitmeden sormayı söyler', () => {
    const { notes } = releaseOf('1.20.0');
    expect(notes[0]).toMatch(/^Doğu Anadolu'nun 13 ilinde 309 kayda/);
    expect(notes[1]).toContain(`"${strings.sections.alinir}"`);
    expect(notes[2]).toMatch(/"Gitmeden bakılmalı" yazan yere gitmeden sor/);
  });

  it('1.19.0 yeni kayıt eklemedi, var olanları güncelledi', () => {
    const { notes, ...counts } = releaseOf('1.19.0');
    expect(counts).toEqual({ version: '1.19.0', dataDate: '2026-12-24', added: 0, updated: 1455 });
    expect(notes).toHaveLength(3);
  });

  it('1.19.0 notları ekrandaki adları anar; ücretin tutarını yazmadığını ve işaretlerin durduğunu söyler', () => {
    const { notes } = releaseOf('1.19.0');
    expect(notes[0]).toMatch(/^711 lezzete tescil numarası ve tarihi yazıldı\. Avrupa Birliği'nde tescilli 36 lezzette/);
    expect(notes[1]).toContain(strings.record.museumCardAccepted.text);
    expect(notes[1]).toMatch(/Tutar yazmaz, gitmeden bak\.$/);
    expect(notes[2]).toContain(`"${strings.province.whenToGo('').replace(': ', '')}"`);
    expect(notes[2]).toContain(`"${strings.placeKinds.diger}"`);
    expect(notes[2]).toMatch(/işaretlerin olduğu gibi durur\.$/);
  });

  it('1.18.0 – 1.11.1 atlas verisini değiştirmedi: kayıt sayıları sıfırdır', () => {
    expect(releases.slice(18, 27).map((release) => release.version)).toEqual(['1.18.0', '1.17.0', '1.16.1', '1.16.0', '1.15.0', '1.14.0', '1.13.0', '1.12.0', '1.11.1']);
    for (const release of releases.slice(18, 27)) {
      expect(release).toMatchObject({ dataDate: '2026-12-22', added: 0, updated: 0 });
    }
    // 1.18.0'ın ve 1.17.0'ın ikişer yeniliği vardır; düzeltme sürümünün tek notu vardır.
    expect(releases.slice(18, 27).map(({ notes }) => notes.length)).toEqual([2, 2, 1, 3, 3, 3, 3, 3, 3]);
  });

  it("1.18.0 notları widget'ı ve sürüm bağlantısını anar; ana ekranı görenin illeri de gördüğünü ve sayfanın tarayıcıda açıldığını söyler", () => {
    const { notes } = releaseOf('1.18.0');
    const { homeScreen, newVersion } = strings.settings;
    expect(notes[0]).toMatch(/^Ana ekran widget'ı geldi: gittiğin illerin haritası ve günün kaydı\. Ayarlar'dan eklenir;/);
    // Ayarlar'daki açıklamayla aynı uyarı.
    for (const text of [notes[0], homeScreen.intro]) {
      expect(text).toMatch(/ana ekranı gören herkes bunları görebilir\.$/i);
    }
    expect(notes[1]).toContain(`"${newVersion.link}"`);
    // Uygulama yeni sürüm çıktığını bilmez: numarayı kullanıcı karşılaştırır.
    for (const text of [notes[1], newVersion.hint]) {
      expect(text).toMatch(/sürüm sayfası tarayıcıda açılır\. Oradaki numara buradakinden büyükse yenisini indirip kur/i);
    }
  });

  it('1.17.0 notları kitabı ve yer almayı ekrandaki adlarıyla anar; notların girdiğini ve anahtarla kapandığını söyler', () => {
    const { notes } = releaseOf('1.17.0');
    const names = [[strings.book.fromSection], [strings.exports.title, strings.importPlaces.section.choose]];
    expect(names.map((list, index) => list.filter((name) => !notes[index].includes(`"${name}"`)))).toEqual([[], []]);
    expect(notes[0]).toMatch(/PDF.*Notların ve kiminle gittiğin de girer; istemezsen anahtarını kapat/);
    expect(notes[1]).toMatch(/seçtiklerini kendi yerlerine ekle\..*Ayarlar'da/);
  });

  it('1.16.1 notu tablonun Excel dosyası olduğunu ve neyin düzeldiğini söyler', () => {
    const { notes } = releaseOf('1.16.1');
    expect(notes[0]).toMatch(/^Tablo artık Excel dosyası \(\.xlsx\): Türkçe harfler, tarihler ve sütunlar düzgün açılır\. 1\.16\.0'ın CSV dosyasında/);
  });

  it('1.16.0 notları kartı, dışa aktarmayı ve PDF’i o sürümün ekranındaki adlarıyla anar; dosyaların yedek olmadığını söyler', () => {
    const { notes } = releaseOf('1.16.0');
    // Son iki ad o sürümün ekranındaydı; içe alma ve kitap eklenince değişti.
    expect([strings.card.fromMap, 'Dışa aktar', 'PDF olarak yazdır'].map((name, index) => notes[index].includes(`"${name}"`))).toEqual([true, true, true]);
    expect(notes[1]).toMatch(/tablo \(CSV\).*harita noktası \(GPX\).*yedek değildir/);
  });

  it('1.15.0 notları yeni düğmeleri ve yarışmayı ekrandaki adlarıyla anar; en iyi sonucun yedeğe girmediğini söyler', () => {
    const { notes } = releaseOf('1.15.0');
    const names = [[strings.ownPlace.add, strings.record.closedNote.mark], [strings.ranking.create], [strings.quiz.title]];
    expect(names.map((list, index) => list.filter((name) => !notes[index].includes(`"${name}"`)))).toEqual([[], [], []]);
    expect(notes[0]).toContain('istersen konumuyla defterine yaz');
    expect(notes[2]).toContain(`${QUIZ_LENGTH} soru`);
    expect(notes[2]).toMatch(/telefonda saklanır, yedeğe girmez/);
  });

  it('1.14.0 notları yeni ekranları adıyla anar; gezi rotasının yedeğe girdiğini, yeni yedeğin eski sürümde açılmadığını söyler', () => {
    const { notes } = releaseOf('1.14.0');
    const names = [[strings.trips.title, strings.trips.calendar.calendar], [strings.lists.title]];
    expect(names.map((list, index) => list.filter((name) => !notes[index].includes(`"${name}"`)))).toEqual([[], []]);
    expect(notes[1]).toMatch(/rotası olur ve yedeğe girer/);
    expect(notes[2]).toMatch(/Defterin biçimi değişti; ziyaretlerin, puanların ve notların aynı kalır.*Yeni yedek 1\.13\.0 ve öncesinde açılmaz/);
  });

  it('1.13.0 notları yenilikleri ekrandaki adlarıyla anar; varsayılan eşiği ve yeni yedeğin eski sürümde açılmadığını söyler', () => {
    const { notes } = releaseOf('1.13.0');
    const { passport, stats, mark } = strings;
    const names = [[passport.title, passport.changeThreshold], [stats.title, 'BUGÜN GEÇMİŞTE'], [mark.noDate]];
    expect(names.map((list, index) => list.filter((name) => !notes[index].includes(`"${name}"`)))).toEqual([[], [], []]);
    expect(notes[0]).toContain(`${DEFAULT_STAMP_THRESHOLD.places} yer ve ${DEFAULT_STAMP_THRESHOLD.foods} lezzet`);
    expect(notes[2]).toContain('yeni yedek 1.12.0 ve öncesinde açılmaz');
  });

  it('1.12.0 notları iki yeni ekranı adıyla anar; rotanın yedeğe girmediğini ve güzergâhın yol olmadığını söyler', () => {
    const { notes } = releaseOf('1.12.0');
    expect([strings.itinerary.title, strings.corridor.title].map((name, index) => notes[index].includes(`"${name}"`))).toEqual([true, true]);
    expect(notes[0]).toMatch(/telefonda saklanır, yedeğe girmez/);
    expect(notes[1]).toContain('gerçek yol değildir');
  });

  it('1.11.1 notları yeni düğmeleri ekrandaki adlarıyla anar', () => {
    const { notes } = releaseOf('1.11.1');
    const names = [strings.viewToggle.map, strings.map.openProvinceMap, strings.record.openInOtherMap];
    expect(names.map((name, index) => notes[index].includes(`"${name}"`))).toEqual([true, true, true]);
    expect(notes[0]).toContain('ilçe sınırları');
  });

  it('1.11.0 notları son aramaların telefonda saklandığını ve nasıl silindiğini söyler', () => {
    const { notes } = releaseOf('1.11.0');
    expect(notes.filter((note) => note.includes(`son ${MAX_RECENT_SEARCHES} arama telefonda saklanır`))).toHaveLength(1);
    expect(notes.join(' ')).toContain(`"${strings.search.clearRecent}" ile silinir`);
  });
});
