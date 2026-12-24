import { describe, expect, it } from 'vitest';
import { DEFAULT_STAMP_THRESHOLD } from '../lib/journal/model';
import { MAX_RECENT_SEARCHES } from '../lib/prefs/prefs';
import { QUIZ_LENGTH } from '../lib/quiz';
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

  it('en üstte 1.18.0, altında 1.17.0 ve 1.16.1 vardır; atlas verisi değişmediği için kayıt sayıları sıfırdır', () => {
    expect(releases.slice(0, 9).map((release) => release.version)).toEqual(['1.18.0', '1.17.0', '1.16.1', '1.16.0', '1.15.0', '1.14.0', '1.13.0', '1.12.0', '1.11.1']);
    for (const release of releases.slice(0, 9)) {
      expect(release).toMatchObject({ dataDate: '2026-12-22', added: 0, updated: 0 });
    }
    // 1.18.0'ın ve 1.17.0'ın ikişer yeniliği vardır; düzeltme sürümünün tek notu vardır.
    expect(releases.slice(0, 9).map(({ notes }) => notes.length)).toEqual([2, 2, 1, 3, 3, 3, 3, 3, 3]);
  });

  it("1.18.0 notları widget'ı ve sürüm bağlantısını anar; ana ekranı görenin illeri de gördüğünü ve sayfanın tarayıcıda açıldığını söyler", () => {
    const [{ notes }] = releases;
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
    const [, { notes }] = releases;
    const names = [[strings.book.fromSection], [strings.exports.title, strings.importPlaces.section.choose]];
    expect(names.map((list, index) => list.filter((name) => !notes[index].includes(`"${name}"`)))).toEqual([[], []]);
    expect(notes[0]).toMatch(/PDF.*Notların ve kiminle gittiğin de girer; istemezsen anahtarını kapat/);
    expect(notes[1]).toMatch(/seçtiklerini kendi yerlerine ekle\..*Ayarlar'da/);
  });

  it('1.16.1 notu tablonun Excel dosyası olduğunu ve neyin düzeldiğini söyler', () => {
    const [, , { notes }] = releases;
    expect(notes[0]).toMatch(/^Tablo artık Excel dosyası \(\.xlsx\): Türkçe harfler, tarihler ve sütunlar düzgün açılır\. 1\.16\.0'ın CSV dosyasında/);
  });

  it('1.16.0 notları kartı, dışa aktarmayı ve PDF’i o sürümün ekranındaki adlarıyla anar; dosyaların yedek olmadığını söyler', () => {
    const [, , , { notes }] = releases;
    // Son iki ad o sürümün ekranındaydı; içe alma ve kitap eklenince değişti.
    expect([strings.card.fromMap, 'Dışa aktar', 'PDF olarak yazdır'].map((name, index) => notes[index].includes(`"${name}"`))).toEqual([true, true, true]);
    expect(notes[1]).toMatch(/tablo \(CSV\).*harita noktası \(GPX\).*yedek değildir/);
  });

  it('1.15.0 notları yeni düğmeleri ve yarışmayı ekrandaki adlarıyla anar; en iyi sonucun yedeğe girmediğini söyler', () => {
    const [, , , , { notes }] = releases;
    const names = [[strings.ownPlace.add, strings.record.closedNote.mark], [strings.ranking.create], [strings.quiz.title]];
    expect(names.map((list, index) => list.filter((name) => !notes[index].includes(`"${name}"`)))).toEqual([[], [], []]);
    expect(notes[0]).toContain('istersen konumuyla defterine yaz');
    expect(notes[2]).toContain(`${QUIZ_LENGTH} soru`);
    expect(notes[2]).toMatch(/telefonda saklanır, yedeğe girmez/);
  });

  it('1.14.0 notları yeni ekranları adıyla anar; gezi rotasının yedeğe girdiğini, yeni yedeğin eski sürümde açılmadığını söyler', () => {
    const [, , , , , { notes }] = releases;
    const names = [[strings.trips.title, strings.trips.calendar.calendar], [strings.lists.title]];
    expect(names.map((list, index) => list.filter((name) => !notes[index].includes(`"${name}"`)))).toEqual([[], []]);
    expect(notes[1]).toMatch(/rotası olur ve yedeğe girer/);
    expect(notes[2]).toMatch(/Defterin biçimi değişti; ziyaretlerin, puanların ve notların aynı kalır.*Yeni yedek 1\.13\.0 ve öncesinde açılmaz/);
  });

  it('1.13.0 notları yenilikleri ekrandaki adlarıyla anar; varsayılan eşiği ve yeni yedeğin eski sürümde açılmadığını söyler', () => {
    const [, , , , , , { notes }] = releases;
    const { passport, stats, mark } = strings;
    const names = [[passport.title, passport.changeThreshold], [stats.title, 'BUGÜN GEÇMİŞTE'], [mark.noDate]];
    expect(names.map((list, index) => list.filter((name) => !notes[index].includes(`"${name}"`)))).toEqual([[], [], []]);
    expect(notes[0]).toContain(`${DEFAULT_STAMP_THRESHOLD.places} yer ve ${DEFAULT_STAMP_THRESHOLD.foods} lezzet`);
    expect(notes[2]).toContain('yeni yedek 1.12.0 ve öncesinde açılmaz');
  });

  it('1.12.0 notları iki yeni ekranı adıyla anar; rotanın yedeğe girmediğini ve güzergâhın yol olmadığını söyler', () => {
    const [, , , , , , , { notes }] = releases;
    expect([strings.itinerary.title, strings.corridor.title].map((name, index) => notes[index].includes(`"${name}"`))).toEqual([true, true]);
    expect(notes[0]).toMatch(/telefonda saklanır, yedeğe girmez/);
    expect(notes[1]).toContain('gerçek yol değildir');
  });

  it('1.11.1 notları yeni düğmeleri ekrandaki adlarıyla anar', () => {
    const [, , , , , , , , { notes }] = releases;
    const names = [strings.viewToggle.map, strings.map.openProvinceMap, strings.record.openInOtherMap];
    expect(names.map((name, index) => notes[index].includes(`"${name}"`))).toEqual([true, true, true]);
    expect(notes[0]).toContain('ilçe sınırları');
  });

  it('1.11.0 notları son aramaların telefonda saklandığını ve nasıl silindiğini söyler', () => {
    const [, , , , , , , , , { notes }] = releases;
    expect(notes.filter((note) => note.includes(`son ${MAX_RECENT_SEARCHES} arama telefonda saklanır`))).toHaveLength(1);
    expect(notes.join(' ')).toContain(`"${strings.search.clearRecent}" ile silinir`);
  });
});
