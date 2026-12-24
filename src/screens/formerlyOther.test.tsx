// “Diğer” türünden kendi türüne geçen kayıtlar: defterin anahtarı kaydın kimliğidir, türü değil. Tür değişmeden önce
// alınmış örnek defterdeki işaretler atlasın bugünkü kayıtlarında aynen görünür.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { recordKindName } from '../components/RecordIcon';
import { atlasByPlate } from '../data/atlas/index.ts';
import type { AtlasFiles } from '../data/atlas/types';
import { provinces } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { journalCounters, journalEntries, recordIndex, wishEntries, type IndexedRecord } from '../lib/journal/derived';
import { formerlyOtherText } from '../lib/journal/fixtures.testHelper';
import { parseJournalFile, serializeJournal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { fullJournal } from '../lib/journal/sampleJournal.testHelper';
import { stampSummary } from '../lib/journal/stamps';
import { JournalViewProvider, createJournalViewStore, type JournalList } from '../lib/journalViewState';
import { strings } from '../strings';
import { descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { JournalScreen } from './JournalScreen';
import { RecordScreen } from './RecordScreen';

const TEXT = formerlyOtherText();
const { journal } = parseJournalFile(TEXT);
const files = Object.values(atlasByPlate);

function draw(node: ReactNode, list: JournalList = 'visited'): Element {
  const view = createJournalViewStore();
  view.setSection(list);
  return parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={readyState(journal)}>
        <JournalViewProvider store={view}>{node}</JournalViewProvider>
      </JournalProvider>,
    ),
  );
}

const byTag = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);

// Defterim'in satırları: adresi, simgesinin adı ve yazısı.
const rowsOf = (list: JournalList) =>
  byTag(draw(<JournalScreen />, list), 'li').flatMap((row) => {
    const [link] = byTag(row, 'a');
    const icon = byTag(row, 'svg').find(({ attrs }) => attrs.role === 'img');
    return link ? [{ href: link.attrs.href, kind: icon?.attrs['aria-label'], text: textOf(row) }] : [];
  });

const found = (key: string) => recordIndex(atlasByPlate).get(key) as IndexedRecord;
const hrefOf = (key: string) => `#/il/${found(key).plate}/${key.replace(':', '/')}`;

describe('atlasın türleri', () => {
  it('“Diğer” türünde yer ve lezzet yoktur', () => {
    expect(files.flatMap(({ places }) => places.filter(({ kind }) => kind === 'diger').map(({ id }) => id))).toEqual([]);
    expect(files.flatMap(({ foods }) => foods.filter(({ category }) => category === 'diger').map(({ id }) => id))).toEqual([]);
  });
});

describe('tür değişmeden önce alınmış defter', () => {
  const keys = Object.keys(journal.entries);

  it('dosyası bayt bayt aynı kalır ve her anahtarı atlastadır', () => {
    expect(serializeJournal(journal)).toBe(TEXT);
    expect(keys).toHaveLength(7);
    const others = [...(journal.closed ?? []), ...Object.values(journal.lists ?? {}).flatMap(({ items = [] }) => items)];
    const stops = Object.values(journal.trips ?? {}).flatMap(({ route }) => route?.stops ?? []);
    expect([...keys, ...others, ...stops].filter((key) => !recordIndex(atlasByPlate).has(key))).toEqual([]);
    expect(journalCounters(journal, atlasByPlate)).toEqual({ places: 3, foods: 2, venues: 0, provinces: 5, wishes: 2 });
  });

  it('Defterim iki bölümde aynı kayıtları aynı işaretlerle, yeni türünün simgesiyle listeler', () => {
    const visited = rowsOf('visited').filter(({ href }) => href?.startsWith('#/il/'));
    // Yeniden eskiye, tarihi bilinmeyen sonda.
    const expected: [key: string, ...marks: string[]][] = [
      ['lezzet:10-ayvalik-zeytinyagi', '15.08.2026'],
      ['lezzet:3-afyon-sucugu', '14.08.2026', '4/5', 'Yanına ekmek al'],
      ['yer:6-anitkabir', '26.04.2026', '2 kez', '5/5'],
      ['yer:12-33-sehit-aniti', '20.07.2025', strings.record.closedNote.tag],
      ['yer:1-buyuk-saat-kulesi', strings.mark.unknownDate],
    ];
    expect(visited.map(({ href }) => href)).toEqual(expected.map(([key]) => hrefOf(key)));
    for (const [key, ...marks] of expected) {
      const row = visited.find(({ href }) => href === hrefOf(key));
      expect(marks.filter((mark) => !row?.text.includes(mark)), `${key}: ${row?.text}`).toEqual([]);
      expect(row?.kind, key).toBe(recordKindName(found(key)));
      expect(row?.kind, key).not.toBe('Diğer');
    }
    const wished = rowsOf('wished').filter(({ href }) => href?.startsWith('#/il/'));
    expect(wished.map(({ href }) => href)).toEqual([hrefOf('lezzet:7-hibes'), hrefOf('yer:8-atatepe')]);
    expect(wished.map(({ text }) => /eklendi \d\d\.\d\d\.\d{4}/.exec(text)?.[0])).toEqual(['eklendi 02.12.2026', 'eklendi 01.12.2026']);
  });

  it('kayıt sayfasında ziyaretin tarihi, puanı, kiminle ve notu durur', () => {
    const page = (key: string) => {
      const { plate, type, record } = found(key);
      return textOf(draw(<RecordScreen province={provinces[plate - 1]} type={type} id={record.id} />));
    };
    const place = page('yer:6-anitkabir');
    expect(['29.10.2025', '26.04.2026', 'Ailem', 'Tören günüydü', 'Yeniden gidilecekler'].filter((mark) => !place.includes(mark))).toEqual([]);
    const food = page('lezzet:3-afyon-sucugu');
    expect(['14.08.2026', 'Çarşıdaki dükkân', 'Yanına ekmek al', 'Yeniden gidilecekler'].filter((mark) => !food.includes(mark))).toEqual([]);
  });

  it('bütün atlas işaretliyken kayıtların türü ne olursa olsun işaretler, sayaçlar ve damgalar aynıdır', () => {
    const allOther: AtlasFiles = Object.fromEntries(
      files.map((file) => [
        file.province,
        {
          ...file,
          places: file.places.map((place) => ({ ...place, kind: 'diger' as const })),
          foods: file.foods.map((food) => ({ ...food, category: 'diger' as const })),
        },
      ]),
    );
    const everything = fullJournal((index) => [index % 7 === 0 ? undefined : { date: `2026-0${(index % 9) + 1}-15`, rating: index % 2 === 0 ? 4 : 5 }]);
    const marksIn = (atlas: AtlasFiles) => ({
      entries: journalEntries(everything, atlas).map(({ key, plate, latest, count, rating, record: { name } }) => ({ key, plate, latest, count, rating, name })),
      wishes: wishEntries(journal, atlas).map(({ key, wish }) => [key, wish]),
      counters: journalCounters(everything, atlas),
      stamps: stampSummary(everything, atlas),
    });
    const now = marksIn(atlasByPlate);
    expect(now.entries).toHaveLength(files.reduce((sum, { places, foods, venues }) => sum + places.length + foods.length + venues.length, 0));
    expect(marksIn(allOther)).toEqual(now);
  });
});
