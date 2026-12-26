// Defterin tablosu (saf): her ziyaret ve her istek ayrı satırdır. Dosyanın satırları ile ekranın yazdığı sayılar tek hesaptan
// çıkar. Defterde ne varsa yazılır: ekranların göstermediği “Ne alınır” kayıtları ve atlastan düşmüş kimlikler de.
// Konum, kendi yerinin notu ve gezinin notu hiçbir hâlde yazılmaz.
import type { AtlasSource } from '../../data/atlas/types';
import { provinces } from '../../data/provinces';
import { strings } from '../../strings';
import { newestFirst } from '../journal/dates';
import { recordIndex, type IndexedRecord } from '../journal/derived';
import { ownLists } from '../journal/lists';
import { entryKey, getTrip, isOwnKey, parseEntryKey, type Journal, type JournalKeyType, type Visit } from '../journal/model';
import { tripOfVisit } from '../journal/trips';
import { compareTr } from '../turkish';
import { workbookBytes, type SheetColumn } from './xlsx';

// Sütunlar, dosyadaki sırasıyla. Genişlik sabittir; en az, sütunun adı ile süzgecin oku sığar.
const COLUMNS = {
  type: { kind: 'text', width: 11 },
  kind: { kind: 'text', width: 24 },
  name: { kind: 'text', width: 44 },
  province: { kind: 'text', width: 16 },
  district: { kind: 'text', width: 16 },
  own: { kind: 'text', width: 19 },
  status: { kind: 'text', width: 12 },
  date: { kind: 'date', width: 12 },
  rating: { kind: 'number', width: 9 },
  again: { kind: 'text', width: 22 },
  companions: { kind: 'text', width: 20 },
  where: { kind: 'text', width: 28 },
  trip: { kind: 'text', width: 24 },
  lists: { kind: 'text', width: 28 },
  note: { kind: 'longText', width: 60 },
} as const satisfies Readonly<Record<string, Omit<SheetColumn, 'title'>>>;
export type TableColumn = keyof typeof COLUMNS;
const TABLE_COLUMNS = Object.keys(COLUMNS) as TableColumn[];
type Cells = Readonly<Record<TableColumn, string>>;

// Kapalı bilginin sütunu hiç yazılmaz.
export interface TableOptions {
  readonly notes: boolean;
  readonly companions: boolean;
}

export interface JournalTable {
  readonly columns: readonly TableColumn[];
  // Dosyadaki sırasıyla: önce ziyaretler, sonra istekler. Her satırda sütun sayısı kadar değer; bilinmeyen değer boştur.
  readonly rows: readonly (readonly string[])[];
  // Dosyadaki ziyaret ve istek satırları.
  readonly visits: number;
  readonly wishes: number;
  // Notu ve “kiminle”si dolu satırlar; anahtar kapalıyken de sayılır.
  readonly noteCount: number;
  readonly companionCount: number;
  // Gezi, Listeler ya da Nerede sütununda dolu hücre var mı.
  readonly hasNamedText: boolean;
}

interface Row {
  readonly type: JournalKeyType;
  readonly key: string;
  // Ziyaretin günü ya da isteğin eklendiği gün.
  readonly date: string | undefined;
  // Ziyaretin defterdeki sırası.
  readonly index: number;
  readonly cells: Cells;
}

const TYPE_ORDER: Readonly<Record<JournalKeyType, number>> = { yer: 0, lezzet: 1, mekan: 2, alinir: 3 };

// Yeniden eskiye, tarihsizler sonda. Eşitlikte tür, ad, anahtar ve ziyaretin sırası: iki satır hiçbir zaman eşit değildir,
// böylece dosya defterdeki anahtar sırasına bağlı kalmaz.
function compareRows(a: Row, b: Row): number {
  return (
    newestFirst(a.date, b.date) ||
    TYPE_ORDER[a.type] - TYPE_ORDER[b.type] ||
    compareTr(a.cells.name, b.cells.name) ||
    (a.key < b.key ? -1 : a.key > b.key ? 1 : a.index - b.index)
  );
}

const provinceName = (plate: number): string => provinces[plate - 1]?.name ?? '';

function kindName(found: IndexedRecord): string {
  switch (found.type) {
    case 'yer':
      return strings.placeKinds[found.record.kind];
    case 'lezzet':
      return strings.foodCategories[found.record.category];
    case 'mekan':
      // Rolün adı yazılmaz: türü bilinmeyen mekânda hücre boştur.
      return found.record.kind === undefined ? '' : strings.venueKinds[found.record.kind];
  }
}

// Kaydın kendi hücreleri. Kaynakta bulunmayan kaydın adı yerine kimliği yazar, ili kimliğin başındaki plakadan bulunur;
// silinmiş kendi yerinde plaka yoktur, il boş kalır. “Ne alınır” kaydının kimliği de plakayla başlar.
function recordCells(source: AtlasSource) {
  const records = recordIndex(source);
  const buyNames = new Map(Object.values(source).flatMap(({ buys = [] }) => buys.map(({ id, name }) => [entryKey('alinir', id), name])));
  return (key: string, id: string): Pick<Cells, 'kind' | 'name' | 'province' | 'district'> => {
    const found = records.get(key);
    if (!found) {
      const plate = Number(/^(\d{1,2})-/.exec(id)?.[1]);
      return { kind: '', name: buyNames.get(key) ?? id, province: provinceName(plate), district: '' };
    }
    const district = found.type === 'lezzet' ? undefined : found.record.district;
    return { kind: kindName(found), name: found.record.name, province: provinceName(found.plate), district: district ?? '' };
  };
}

// Kayıt anahtarı → girdiği listelerin adları, Listelerim'in sırasıyla. Bir kez kurulur: her satırda bütün listelere bakmak
// dolu listelerde yavaştır.
function listNames(journal: Journal): Map<string, string[]> {
  const names = new Map<string, string[]>();
  for (const { name, items = [] } of ownLists(journal)) {
    for (const key of items) {
      const ofRecord = names.get(key);
      if (ofRecord) {
        ofRecord.push(name);
      } else {
        names.set(key, [name]);
      }
    }
  }
  return names;
}

const NO_VISIT = { rating: '', again: '', companions: '', where: '', trip: '', note: '' } as const satisfies Partial<Cells>;

function tableRows(journal: Journal, source: AtlasSource): { visits: Row[]; wishes: Row[] } {
  const text = strings.exports.table;
  const cellsOf = recordCells(source);
  const lists = listNames(journal);
  // Atlastan düşmüş mekânın da kimliği yazılır.
  const placeOf = ({ where }: Visit): string => {
    if (where === undefined) {
      return '';
    }
    return 'text' in where ? where.text : cellsOf(entryKey('mekan', where.venue), where.venue).name;
  };
  const tripOf = (visit: Visit): string => {
    const id = tripOfVisit(journal, visit);
    return (id !== undefined && getTrip(journal, id)?.name) || '';
  };

  const visitRows: Row[] = [];
  const wishRows: Row[] = [];
  for (const [key, { wish, again, visits = [] }] of Object.entries(journal.entries)) {
    const parsed = parseEntryKey(key);
    if (!parsed) {
      continue;
    }
    const { type, id } = parsed;
    const common = {
      ...cellsOf(key, id),
      type: text.types[type],
      own: isOwnKey(key) ? text.yes : '',
      lists: lists.get(key)?.join(strings.listSeparator) ?? '',
    };
    visits.forEach((visit, index) => {
      const cells: Cells = {
        ...common,
        status: text.visited[type],
        date: visit.date ?? '',
        rating: visit.rating === undefined ? '' : String(visit.rating),
        again: again === undefined ? '' : again ? text.yes : text.no,
        companions: visit.with ?? '',
        where: placeOf(visit),
        trip: tripOf(visit),
        note: visit.note ?? '',
      };
      visitRows.push({ type, key, date: visit.date, index, cells });
    });
    if (wish !== undefined) {
      wishRows.push({ type, key, date: wish, index: 0, cells: { ...common, ...NO_VISIT, status: text.wished, date: wish } });
    }
  }
  return { visits: visitRows.sort(compareRows), wishes: wishRows.sort(compareRows) };
}

// source: birleşik dizin (useAtlas); kendi yerlerinin adı ondan gelir.
export function journalTable(journal: Journal, source: AtlasSource, options: TableOptions): JournalTable {
  const { visits, wishes } = tableRows(journal, source);
  const rows = [...visits, ...wishes].map(({ cells }) => cells);
  const columns = TABLE_COLUMNS.filter((name) => (name !== 'note' || options.notes) && (name !== 'companions' || options.companions));
  const filled = (name: TableColumn): number => rows.filter((cells) => cells[name] !== '').length;
  return {
    columns,
    rows: rows.map((cells) => columns.map((name) => cells[name])),
    visits: visits.length,
    wishes: wishes.length,
    noteCount: filled('note'),
    companionCount: filled('companions'),
    hasNamedText: rows.some(({ trip, lists, where }) => trip !== '' || lists !== '' || where !== ''),
  };
}

// Tablonun Excel dosyası (.xlsx). Ekran sayıları her çizimde ister, dosyayı yalnızca paylaşırken üretir.
export function tableWorkbook({ columns, rows }: JournalTable): Uint8Array<ArrayBuffer> {
  const text = strings.exports.table;
  return workbookBytes({
    name: text.sheetName,
    columns: columns.map((name) => ({ ...COLUMNS[name], title: text.columns[name] })),
    rows,
  });
}
