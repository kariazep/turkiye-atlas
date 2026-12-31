// Liste dosyalarını (data-raw/liste/*.json) atlasın il dosyalarına işleyen saf çekirdek (ağ ve dosya yok): metin alır,
// değişen dosyaların yeni metnini döndürür. Listenin biçimi:
//   source ya da sources  bilginin okunduğu kaynağın kütükteki adı; kaynağı olmayan listede ikisi de yazılmaz
//   readOn                kaynağın okunduğu gün
//   note                  isteğe bağlı: listenin ne olduğu
//   rows                  satırlar: hedef (id: kayıt, province: il), yazılacak (set) ve silinecek (remove) alanlar
// Satırın kendi sources listesi, listenin kaynağının yerine geçer; addSource: false yazan satırda kaynak adı kayda
// eklenmez. Rozet var olanlara eklenir, künye ve dış kimlik alt alanlarıyla birleşir, öteki alanlar değişir. Satırı
// listeden çıkarmak atlastaki alanı silmez.
// Listelerden sonra OpenStreetMap kimlik adayları (data-raw/kimlik/osm-adaylari.json) uygulanır: uygun adayın kimlikleri
// kaydın yalnızca boş kimlik alanlarına yazılır. Öğesi atlastakinden ayrılan adayın Wikidata kimliği de yazılmaz: o
// kimlik başka bir öğenindir. Kimlik bulmak kaydın bilgisini o kaynaktan almak değildir; kaynak adı eklenmez.
import {
  PROVINCE_BADGES,
  RECORD_BADGES,
  type AtlasBuy,
  type AtlasFile,
  type AtlasFood,
  type AtlasPlace,
  type AtlasVenue,
  type RecordIds,
  type Registration,
} from '../../src/data/atlas/types.ts';
import { validateAtlas } from '../../src/data/atlas/validate.ts';
import { provinces } from '../../src/data/provinces.ts';
import { getSourceRegistry } from '../../src/data/sources.ts';
import { isCalendarDate } from '../../src/lib/journal/dates.ts';
import { parseEntryKey } from '../../src/lib/journal/keys.ts';
import type { TextFile } from './atlas-dir.ts';
import { isApplicable, type OsmCandidate } from './osm-match.ts';

// Listenin ya da kimlik adayının atlastan ayrıldığı yer.
export interface Difference {
  // İl dosyasının adı.
  file: string;
  // Kaydın kimliği ya da ilin plakası.
  target: string;
  // Alt alan noktayla yazılır: "registration.no".
  field: string;
  // Listedeki ya da adaydaki değer; silinecek alanda undefined.
  list: unknown;
  // Atlastaki değer; alan yoksa undefined.
  atlas: unknown;
}

export interface ApplyResult {
  errors: string[];
  differences: Difference[];
  // Atlasta dolu olan ve adaydan ayrılan kimlikler: atlastaki değer kalır, hata sayılmaz.
  warnings: Difference[];
  // Yalnızca değişen il dosyaları; hata varsa boştur.
  files: TextFile[];
}

type Rec = Record<string, unknown>;

// Alanların il dosyalarındaki sırası. types.ts'ten ayrılan, ortak alanların yeridir: hook, priority ve status açıklama
// metninin önünde; ids, badges, links, sources ve verifiedOn kaydın sonundadır. types.ts'e eklenen ya da oradan
// silinen alan burada derleme hatası verir.
const fieldOrder = <T>(fields: Record<keyof T, true>): readonly string[] => Object.keys(fields);

const PROVINCE_ORDER = fieldOrder<AtlasFile>({
  schemaVersion: true,
  province: true,
  updatedOn: true,
  contentLevel: true,
  tagline: true,
  intro: true,
  whenToGo: true,
  bestMonths: true,
  badges: true,
  places: true,
  foods: true,
  venues: true,
  buys: true,
});

export const RECORD_ORDER = {
  places: fieldOrder<AtlasPlace>({
    id: true,
    name: true,
    district: true,
    kind: true,
    lat: true,
    lon: true,
    hook: true,
    priority: true,
    status: true,
    why: true,
    bestMonths: true,
    duration: true,
    fee: true,
    museumCard: true,
    kids: true,
    access: true,
    ids: true,
    badges: true,
    links: true,
    sources: true,
    verifiedOn: true,
  }),
  foods: fieldOrder<AtlasFood>({
    id: true,
    name: true,
    category: true,
    registered: true,
    registrationType: true,
    hook: true,
    priority: true,
    status: true,
    description: true,
    ingredients: true,
    origin: true,
    whenEaten: true,
    howEaten: true,
    variants: true,
    months: true,
    registration: true,
    whereToBuy: true,
    howToFind: true,
    ids: true,
    badges: true,
    links: true,
    sources: true,
    verifiedOn: true,
  }),
  venues: fieldOrder<AtlasVenue>({
    id: true,
    name: true,
    district: true,
    address: true,
    lat: true,
    lon: true,
    approx: true,
    role: true,
    kind: true,
    basis: true,
    founded: true,
    hook: true,
    priority: true,
    status: true,
    foods: true,
    why: true,
    ids: true,
    badges: true,
    links: true,
    sources: true,
    verifiedOn: true,
  }),
  buys: fieldOrder<AtlasBuy>({
    id: true,
    name: true,
    kind: true,
    hook: true,
    priority: true,
    status: true,
    description: true,
    registration: true,
    whereToBuy: true,
    ids: true,
    badges: true,
    links: true,
    sources: true,
    verifiedOn: true,
  }),
};
const SECTIONS = Object.keys(RECORD_ORDER) as (keyof typeof RECORD_ORDER)[];

// Alt alanlarıyla birleşen alanlar.
const NESTED_ORDER: Record<string, readonly string[]> = {
  registration: fieldOrder<Registration>({ no: true, date: true, holder: true, area: true, group: true }),
  ids: fieldOrder<RecordIds>({ osm: true, wikidata: true }),
};

// Listeyle yazılabilen alanlar; kayıtta yalnızca bölümünün şemasında olanlar.
const PROVINCE_WRITABLE = ['bestMonths', 'whenToGo', 'badges'];
const RECORD_WRITABLE = [
  'registered',
  'registration',
  'registrationType',
  'badges',
  'fee',
  'museumCard',
  'status',
  'kind',
  'category',
  'why',
  'description',
  'ids',
];
// Mekânın türü listeyle yazılmaz: rolüne ve lezzet bağına göre kayıtla birlikte seçilir.
const isWritable = (section: keyof typeof RECORD_ORDER, field: string): boolean =>
  RECORD_ORDER[section].includes(field) && !(section === 'venues' && field === 'kind');

const LIST_KEYS = ['source', 'sources', 'readOn', 'note', 'rows'];
const ROW_KEYS = ['id', 'province', 'set', 'remove', 'sources', 'addSource'];

const plates = provinces.map((province) => province.plate);

function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const toText = (data: unknown): string => `${JSON.stringify(data, null, 2)}\n`;

// Var olan alan yerinde kalır; yeni alan, sırada kendisinden önce gelen son alanın arkasına girer.
function withField(rec: Rec, order: readonly string[], field: string, value: unknown): Rec {
  if (Object.hasOwn(rec, field)) return { ...rec, [field]: value };
  const entries = Object.entries(rec);
  const earlier = order.slice(0, order.indexOf(field));
  const at = entries.findLastIndex(([name]) => earlier.includes(name)) + 1;
  return Object.fromEntries(entries.toSpliced(at, 0, [field, value]));
}

function withoutField(rec: Rec, field: string): Rec {
  return Object.fromEntries(Object.entries(rec).filter(([name]) => name !== field));
}

interface AtlasState {
  name: string;
  text: string;
  data: Rec;
  // Dosyayı değiştiren listelerin ve adayların en yeni okunma günü; değişmediyse null.
  changedOn: string | null;
}

// Satırın yazdığı nesne: bir kayıt ya da ilin kendisi.
interface Target {
  label: string;
  file: AtlasState;
  order: readonly string[];
  writable: readonly string[];
  badgeOrder: readonly string[];
  get: () => Rec;
  replace: (rec: Rec) => void;
}

function provinceTarget(file: AtlasState): Target {
  return {
    label: String(file.data.province),
    file,
    order: PROVINCE_ORDER,
    writable: PROVINCE_WRITABLE,
    badgeOrder: PROVINCE_BADGES,
    get: () => file.data,
    replace: (rec) => {
      file.data = rec;
    },
  };
}

function recordTargets(file: AtlasState): Target[] {
  return SECTIONS.flatMap((section) => {
    const records = (file.data[section] ?? []) as Rec[];
    const order = RECORD_ORDER[section];
    return records.map((record, index) => ({
      label: String(record.id),
      file,
      order,
      writable: RECORD_WRITABLE.filter((field) => isWritable(section, field)),
      badgeOrder: RECORD_BADGES,
      get: () => records[index],
      replace: (rec: Rec) => {
        records[index] = rec;
      },
    }));
  });
}

// Kaynak adları: tek ad ya da ad listesi. Yazılmamışsa boş dizi, biçimi bozuksa null döner.
function readSources(rec: Rec, report: (message: string) => void): string[] | null {
  const { source, sources } = rec;
  if (source !== undefined && sources !== undefined) {
    report('"source" ile "sources" birlikte yazılmaz');
    return null;
  }
  if (sources !== undefined && (!Array.isArray(sources) || sources.length === 0)) {
    report('"sources" boş olmayan bir dizi olmalı');
    return null;
  }
  const names = source === undefined ? ((sources ?? []) as unknown[]) : [source];
  if (!names.every((name): name is string => typeof name === 'string' && name.trim() !== '')) {
    report('kaynak adı boş olmayan bir metin olmalı');
    return null;
  }
  return names;
}

// today verilirse ondan ileri okuma ve çekim günü hatadır: updatedOn geri gitmez, ileri bir gün orada kalırdı.
export function applyLists(
  atlas: readonly TextFile[],
  lists: readonly TextFile[],
  candidates: readonly OsmCandidate[] = [],
  today?: string,
): ApplyResult {
  const errors: string[] = [];
  const differences: Difference[] = [];
  const warnings: Difference[] = [];
  const sourceNames = new Set(getSourceRegistry().keys());
  const states: AtlasState[] = atlas.map((file) => ({ ...file, data: JSON.parse(file.text) as Rec, changedOn: null }));
  const provinceByPlate = new Map<unknown, Target>(states.map((file) => [file.data.province, provinceTarget(file)]));
  const recordById = new Map<unknown, Target>(
    states.flatMap(recordTargets).map((target) => [target.get().id, target]),
  );
  // Hedefin alanı → onu ilk yazan satır.
  const writers = new Map<string, string>();
  const isFuture = (day: string) => today !== undefined && day > today;

  for (const { name, text } of lists) applyList(name, text);
  for (const candidate of candidates.filter(isApplicable)) applyCandidate(candidate);

  const files: TextFile[] = [];
  for (const { name, text, data, changedOn } of states) {
    if (changedOn === null) continue;
    // Biçimi başka olan dosyada değişmeyen satırlar da değişirdi.
    if (toText(JSON.parse(text)) !== text) errors.push(`${name}: dosya iki boşluk girintili JSON biçiminde değil`);
    const updated = changedOn > String(data.updatedOn) ? { ...data, updatedOn: changedOn } : data;
    // Liste konum yazamaz; il sınırı denetimi burada gerekmez.
    const result = validateAtlas(updated, plates, { sourceNames });
    errors.push(...result.errors.map((message) => `${name}, ${message}`));
    files.push({ name, text: toText(updated) });
  }
  return { errors, differences, warnings, files: errors.length === 0 ? files : [] };

  function applyList(listName: string, text: string) {
    const report = (message: string) => errors.push(`${listName}: ${message}`);
    let list: unknown;
    try {
      list = JSON.parse(text);
    } catch (error) {
      report(`JSON değil: ${(error as Error).message}`);
      return;
    }
    if (!isRecord(list)) {
      report('kök değer bir nesne olmalı');
      return;
    }
    const { readOn, note, rows } = list;
    const before = errors.length;
    for (const key of Object.keys(list)) {
      if (!LIST_KEYS.includes(key)) report(`tanınmayan anahtar "${key}"`);
    }
    const sources = readSources(list, report);
    if (typeof readOn !== 'string' || !isCalendarDate(readOn)) report('"readOn" YYYY-AA-GG biçiminde bir gün olmalı');
    else if (isFuture(readOn)) report(`"readOn" bugünden ileri: ${readOn}`);
    if (note !== undefined && typeof note !== 'string') report('"note" metin olmalı');
    if (!Array.isArray(rows)) report('"rows" dizi olmalı');
    if (errors.length > before) return;
    (rows as unknown[]).forEach((row, index) => {
      applyRow(`${listName}, ${index + 1}. satır`, row, sources as string[], readOn as string);
    });
  }

  function applyRow(place: string, row: unknown, listSources: string[], readOn: string) {
    if (!isRecord(row)) {
      errors.push(`${place}: satır bir nesne olmalı`);
      return;
    }
    const { id, province, set = {}, remove = [], addSource = true } = row;
    const label = id ?? province;
    const where = label === undefined ? place : `${place} (${String(label)})`;
    const report = (message: string) => errors.push(`${where}: ${message}`);
    const before = errors.length;
    for (const key of Object.keys(row)) {
      if (!ROW_KEYS.includes(key)) report(`tanınmayan anahtar "${key}"`);
    }
    const rowSources = readSources({ sources: row.sources }, report);
    if (typeof addSource !== 'boolean') report('"addSource" true ya da false olmalı');
    if (!isRecord(set)) report('"set" nesne olmalı');
    if (!Array.isArray(remove) || !remove.every((field) => typeof field === 'string')) {
      report('"remove" alan adlarının dizisi olmalı');
    }
    const isProvince = id === undefined;
    if (isProvince === (province === undefined)) report('"id" ile "province"ten yalnızca biri yazılmalı');
    if (errors.length > before) return;

    const values = Object.entries(set as Rec);
    const removed = remove as string[];
    if (values.length + removed.length === 0) {
      report('yazılacak ya da silinecek alan yok');
      return;
    }
    const target = isProvince ? provinceByPlate.get(province) : recordById.get(id);
    if (target === undefined) {
      report('atlasta yok');
      return;
    }
    const { writable } = target;

    for (const [field, value] of values) {
      const badges = field === 'badges' && Array.isArray(value) ? value : null;
      if (claim(field, badges)) setField(target, field, value, readOn);
    }
    for (const field of removed) {
      if (!claim(field, field === 'badges' ? target.badgeOrder : null)) continue;
      // Silinen kimliği aday her çalıştırmada yeniden doldururdu.
      if (field === 'ids') {
        report(
          `ids listeyle silinmez; adayı data-raw/kimlik/osm-adaylari.json'da "kapali" ile işaretle, ` +
            'atlastaki alanı elle düzelt',
        );
      } else removeField(target, field, readOn);
    }
    // İl dosyasında kaynak alanı yoktur; ilin kaynağı yalnızca listede durur.
    if (isProvince || !addSource) return;
    const names = row.sources === undefined ? listSources : (rowSources as string[]);
    for (const name of names) {
      if (sourceNames.has(name)) addSourceName(target, name, readOn);
      else report(`"${name}" kaynak kütüğünde yok`);
    }

    // Satır bu alanı yazabilir mi: alan hedefe uygun ve daha önce yazılmamış olmalı. Rozette her değer ayrı sayılır:
    // iki liste aynı kayda farklı rozet yazabilir.
    function claim(field: string, badges: readonly unknown[] | null): boolean {
      if (!writable.includes(field)) {
        report(`${field} bu hedefe listeyle yazılamaz`);
        return false;
      }
      for (const part of badges?.map((badge) => `${field} (${String(badge)})`) ?? [field]) {
        const key = `${String(label)} ${part}`;
        const first = writers.get(key);
        if (first !== undefined) {
          report(`${part} birden fazla kez geçiyor (önce ${first})`);
          return false;
        }
        writers.set(key, place);
      }
      return true;
    }
  }

  function applyCandidate({ key, osm, wikidata, fetchedOn }: OsmCandidate) {
    const target = recordById.get(parseEntryKey(key)?.id);
    if (target === undefined) {
      errors.push(`${key} kimlik adayının kaydı atlasta yok; "npm run match:osm" ile adayları yenile`);
      return;
    }
    if (isFuture(fetchedOn)) {
      errors.push(`${key} kimlik adayının çekim günü bugünden ileri: ${fetchedOn}`);
      return;
    }
    const current = (target.get().ids ?? {}) as RecordIds;
    const isOtherItem = current.osm !== undefined && current.osm !== osm;
    for (const [part, value] of Object.entries({ osm, wikidata })) {
      const known = current[part as keyof RecordIds];
      if (value === undefined || value === known) continue;
      if (known !== undefined) {
        warnings.push({ file: target.file.name, target: target.label, field: `ids.${part}`, list: value, atlas: known });
      } else if (!isOtherItem) setField(target, 'ids', { [part]: value }, fetchedOn);
    }
  }

  function setField(target: Target, field: string, value: unknown, readOn: string) {
    const rec = target.get();
    const current = rec[field];
    const write = (next: unknown) => target.replace(withField(rec, target.order, field, next));
    // Boş dizi ve boş nesne birleştirilmez: olduğu gibi yazılır, doğrulayıcı geri çevirir.
    if (field === 'badges' && Array.isArray(value) && value.length > 0) {
      const badges: unknown[] = Array.isArray(current) ? current : [];
      const added = value.filter((badge) => !badges.includes(badge));
      if (added.length === 0) return;
      differ(target, field, value, current, readOn);
      const position = (badge: unknown) => target.badgeOrder.indexOf(badge as string);
      write([...badges, ...added].sort((a, b) => position(a) - position(b)));
      return;
    }
    if (Object.hasOwn(NESTED_ORDER, field) && isRecord(value) && Object.keys(value).length > 0) {
      let merged = isRecord(current) ? current : {};
      for (const [part, partValue] of Object.entries(value)) {
        if (same(merged[part], partValue)) continue;
        differ(target, `${field}.${part}`, partValue, merged[part], readOn);
        merged = withField(merged, NESTED_ORDER[field], part, partValue);
      }
      if (merged !== current) write(merged);
      return;
    }
    if (same(current, value)) return;
    differ(target, field, value, current, readOn);
    write(value);
  }

  function removeField(target: Target, field: string, readOn: string) {
    const rec = target.get();
    if (!Object.hasOwn(rec, field)) return;
    differ(target, field, undefined, rec[field], readOn);
    target.replace(withoutField(rec, field));
  }

  function addSourceName(target: Target, name: string, readOn: string) {
    const rec = target.get();
    const sources = rec.sources as string[];
    if (sources.includes(name)) return;
    differ(target, 'sources', name, sources, readOn);
    target.replace({ ...rec, sources: [...sources, name] });
  }

  function differ({ file, label }: Target, field: string, list: unknown, atlasValue: unknown, readOn: string) {
    differences.push({ file: file.name, target: label, field, list, atlas: atlasValue });
    if (file.changedOn === null || readOn > file.changedOn) file.changedOn = readOn;
  }
}
