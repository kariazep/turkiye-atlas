// Defterden widget'a yalnızca il sayısı ve boyalı iller geçer: deftere yazılan hiçbir söz, tarih ya da nokta özetin
// metninde, dosya adlarında ve resmin çizim çağrılarında yoktur. Ters yönde de geçiş yoktur: yedekte widget'ın izi olmaz.
import { expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { backupText, parseBackup } from '../backup/backup';
import type { Journal, Visit } from '../journal/model';
import { parseJournalFile, serializeJournal } from '../journal/model';
import { recordOfTheDay } from '../discover';
import { dateOfDay, dayNumber } from '../journal/dates';
import type { RecordType } from '../route';
import { journalWith, recordKeys } from '../journal/sampleJournal.testHelper';
import { fakePainter } from '../share/card.testHelper';
import { memoryWidgetFiles } from './widgetFiles.testHelper';
import { createWidgetWriter } from './writer';

// Deftere yazılan her metin MARK taşır.
const MARK = 'GİZLİ';
const TRIP = 'gmja3k2x7';
const LIST = 'lmja3k2x7';
const OWN = 'yer:kmja3kb12';
const POINT = { lat: 37.87654, lon: 32.48765 };
const TODAY = '2026-12-24';

// Özet, bugünden başlayan 60 günün kaydını adıyla taşır; hangileri olduğu atlasın kayıt sayısına bağlıdır. Defterin kayıtları
// bunların dışından seçilir: adları ve kimlikleri özette geçiyorsa defterden sızmıştır.
const DAILY = Array.from({ length: 60 }, (_, index) => recordOfTheDay(dateOfDay(dayNumber(TODAY) + index), atlasByPlate));
const records = [atlasByPlate[61], atlasByPlate[23]].flatMap(({ places, foods, venues }) => [...places, ...foods, ...venues]);
const idOf = (key: string) => key.slice(key.indexOf(':') + 1);
const recordName = (key: string) => records.find(({ id }) => id === idOf(key))?.name ?? '';
const notDaily = (plate: number, type: RecordType) =>
  recordKeys(plate, type).filter((key) => !DAILY.some((daily) => daily?.record.id === idOf(key) || daily?.record.name.includes(recordName(key))));
const [visitedPlace, plannedPlace, wishedPlace] = notDaily(61, 'yer');
const [food] = notDaily(61, 'lezzet');
const [venue] = notDaily(23, 'mekan');

const visit = (index: number): Visit => ({ date: `2026-07-1${index}`, rating: 4, with: `${MARK} kiminle ${index}`, note: `${MARK} not ${index}`, trip: TRIP });
const base = journalWith({
  [visitedPlace]: [visit(3), visit(4)],
  // "Nerede" yalnızca lezzette vardır.
  [food]: [{ ...visit(3), where: { text: `${MARK} nerede` } }, { ...visit(5), where: { venue: venue.slice('mekan:'.length) } }],
  [venue]: [visit(5)],
  [OWN]: [visit(6)],
});
const journal: Journal = {
  ...base,
  entries: { ...base.entries, [visitedPlace]: { ...base.entries[visitedPlace], again: true }, [wishedPlace]: { wish: '2026-07-19' } },
  stamp: { places: 3, foods: 1 },
  goals: { 2026: { provinces: 77, places: 377, foods: 277 } },
  trips: { [TRIP]: { name: `${MARK} gezi`, start: '2026-07-12', end: '2026-07-17', note: `${MARK} gezi notu`, route: { stops: [visitedPlace, plannedPlace] } } },
  lists: { [LIST]: { name: `${MARK} liste`, color: 'navy', items: [visitedPlace, food] } },
  own: { [OWN]: { name: `${MARK} evim`, province: 42, district: `${MARK} ilçe`, kind: 'doga', ...POINT, note: `${MARK} anahtar komşuda` } },
  rankings: { [`liste:${LIST}`]: [visitedPlace, food] },
  closed: [venue],
};

// Defterdeki kayıtların adları ve kimlikleri de çıkmaz.
const recordWords = [visitedPlace, plannedPlace, wishedPlace, food, venue].flatMap((key) => [idOf(key), recordName(key)]);
const SECRETS = [MARK, '2026-07', TRIP, LIST, OWN.slice('yer:'.length), String(POINT.lat), String(POINT.lon), ...recordWords];

it('özette, dosya adında ve çizimde defterin hiçbir sözü yoktur', async () => {
  // Defter geçerlidir ve sözlerin hepsi içindedir (kayıt adları dışında: defter kimlik yazar).
  const file = serializeJournal(journal);
  expect(parseJournalFile(file).journal).toEqual(journal);
  for (const secret of SECRETS.filter((word) => !recordWords.includes(word) || /^\d\d-/.test(word))) {
    expect(file, secret).toContain(secret);
  }
  const { files, disk, log } = memoryWidgetFiles();
  const painter = fakePainter((name) => name);
  await createWidgetWriter({ files, painter: () => painter.deps, refresh: async () => {} }).write({ journal, theme: 'system', today: TODAY });
  const outputs = {
    özet: String(disk.get('ozet.json')),
    dosyalar: [...disk.keys(), ...log].join('\n'),
    çizim: JSON.stringify([painter.calls, painter.canvases]),
  };
  expect(JSON.parse(outputs.özet)).toMatchObject({ count: '3' });
  expect(painter.callsOf('fill')).toHaveLength(2 * 81);
  for (const [name, text] of Object.entries(outputs)) {
    for (const secret of SECRETS) {
      expect(secret).not.toBe('');
      expect(text.includes(secret), `${name}: ${secret}`).toBe(false);
    }
  }
});

it('widget yazıldıktan sonra alınan yedekte widget alanı yoktur; böyle bir alan yedeği okunmaz yapar', async () => {
  const { files } = memoryWidgetFiles();
  await createWidgetWriter({ files, painter: () => fakePainter((name) => name).deps, refresh: async () => {} }).write({ journal, theme: 'dark', today: TODAY });
  const text = backupText(journal);
  const file = JSON.parse(text);
  expect(Object.keys(file).sort()).toEqual(['closed', 'entries', 'goals', 'lists', 'own', 'rankings', 'schemaVersion', 'stamp', 'trips']);
  expect(text).not.toMatch(/widget|harita-|ozet/i);
  expect(parseBackup(text, '2026-12-24').ok).toBe(true);
  expect(parseBackup(JSON.stringify({ ...file, widget: { count: 1 } }), '2026-12-24')).toEqual({ ok: false, error: 'not-backup' });
});
