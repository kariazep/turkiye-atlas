// Atlas kaydını OpenStreetMap çekimindeki öğeyle eşleyen saf işlevler (ağ ve dosya yok).
import type { AtlasFile, AtlasPlace, AtlasVenue } from '../../src/data/atlas/types.ts';
import { WIKIDATA_PATTERN } from '../../src/data/atlas/validate.ts';
import { distanceKm } from '../../src/lib/distance.ts';
import { entryKey } from '../../src/lib/journal/keys.ts';
import { foldTr } from '../../src/lib/turkish.ts';

// Karşılaştırılan biçim: katlanır, harf ve rakam dışındaki her şey boşluk olur, boşluklar teke iner.
export const plain = (name: string): string =>
  foldTr(name)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// İki ad uyuyor mu: katlanmış biçimleri eşitse ya da biri ötekinin içinde geçiyorsa. Boş ad hiçbir adla uymaz.
export function namesMatch(a: string, b: string): boolean {
  const [left, right] = [plain(a), plain(b)];
  return left !== '' && right !== '' && (left.includes(right) || right.includes(left));
}

// Aynı nokta sayılan en büyük uzaklık (km). Atlas koordinatının çoğu çekimden gelir; daha uzağı başka bir öğedir.
const MAX_DISTANCE_KM = 0.003;

// Çekim dosyasının (data-raw/osm/<plaka>.json) kullanılan alanları.
export interface OsmElement {
  // "way/1368099774"
  osm: string;
  name: string;
  lat: number;
  lon: number;
  tags: { wikidata?: string };
}

export interface OsmExtract {
  // ISO tarih: YYYY-AA-GG
  fetchedOn: string;
  elements: OsmElement[];
}

// Bir ilin atlas dosyası ve kendi çekimi.
export interface ProvincePair {
  atlas: AtlasFile;
  extract: OsmExtract;
}

type RecordType = 'yer' | 'mekan';

// data-raw/kimlik/osm-adaylari.json satırı. Eşleşme kanıt değil adaydır.
export interface OsmCandidate {
  // entryKey biçimi: "yer:23-harput-kalesi".
  key: string;
  osm: string;
  fetchedOn: string;
  // Öğenin çekim günündeki adı ve noktası.
  name: string;
  lat: number;
  lon: number;
  nameMatches: boolean;
  // Aynı öğe başka bir satırda da var.
  shared: boolean;
  wikidata?: string;
  // Elle yazılan işaretler: izlenmez ve uygulanmaz; kimliği betik değiştirmez. İkisi de satırı korur.
  kapali?: true;
  elle?: true;
}

export interface OsmMatchReport {
  // Plaka, tür (yer, mekan) ve kimlik sırasıyla.
  candidates: OsmCandidate[];
  // Koordinatı olan kayıt.
  located: Record<RecordType, number>;
  // Bunlardan aynı noktada en az bir öğesi olan; içlerinden adı uyan bir öğesi olan; birden çok öğesi olan.
  near: Record<RecordType, number>;
  nearNamed: number;
  nearMultiple: number;
  // Öğesi olduğu hâlde biri seçilemeyen kayıtlar; options aynı noktadaki öğelerdir.
  skipped: { key: string; name: string; options: OsmElement[] }[];
  // Seçilen öğenin biçimi bozuk "wikidata" etiketi; aday bu kimlik olmadan yazılır.
  invalidWikidata: { key: string; osm: string; value: string }[];
}

// Atlasa kendiliğinden yazılabilir mi (npm run apply:lists): adı uyan, öğesi yalnızca onun olan ve elle kapatılmamış aday.
export const isApplicable = ({ nameMatches, shared, kapali }: OsmCandidate): boolean => nameMatches && !shared && kapali !== true;

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Kayıtların adaylarını bulur. previous'taki kapali ya da elle işaretli satırlar, kaydı atlasta durdukça olduğu gibi
// kalır; ötekiler yeniden hesaplanır.
export function matchOsm(pairs: readonly ProvincePair[], previous: readonly OsmCandidate[]): OsmMatchReport {
  const kept = new Map(previous.filter((row) => row.kapali === true || row.elle === true).map((row) => [row.key, row]));
  const report: OsmMatchReport = {
    candidates: [],
    located: { yer: 0, mekan: 0 },
    near: { yer: 0, mekan: 0 },
    nearNamed: 0,
    nearMultiple: 0,
    skipped: [],
    invalidWikidata: [],
  };

  const addRecord = (type: RecordType, record: AtlasPlace | AtlasVenue, { fetchedOn, elements }: OsmExtract): void => {
    const key = entryKey(type, record.id);
    const keptRow = kept.get(key);
    if (keptRow !== undefined) report.candidates.push(keptRow);

    const { lat, lon } = record;
    if (lat === null || lon === null) return;
    report.located[type] += 1;
    const near = elements.filter((element) => distanceKm({ lat, lon }, element) <= MAX_DISTANCE_KM);
    const named = near.filter((element) => namesMatch(record.name, element.name));
    if (near.length > 0) report.near[type] += 1;
    if (named.length > 0) report.nearNamed += 1;
    if (near.length > 1) report.nearMultiple += 1;
    if (keptRow !== undefined) return;

    // Kayıtta kimlik yazılıysa o kazanır; yoksa tek öğe ya da adı uyan tek öğe.
    const known = record.ids?.osm;
    const options = near.length > 1 ? named : near;
    const chosen = known === undefined ? (options.length === 1 ? options[0] : undefined) : elements.find(({ osm }) => osm === known);
    if (chosen === undefined) {
      if (near.length > 0 || known !== undefined) report.skipped.push({ key, name: record.name, options: near });
      return;
    }
    let { wikidata } = chosen.tags;
    // Bozuk etiket ("Q1;Q2", serbest metin) atlasa uygulanamaz; adaya alınırsa "apply:lists" hata verir.
    if (wikidata !== undefined && !WIKIDATA_PATTERN.test(wikidata)) {
      report.invalidWikidata.push({ key, osm: chosen.osm, value: wikidata });
      wikidata = undefined;
    }
    report.candidates.push({
      key,
      osm: chosen.osm,
      fetchedOn,
      name: chosen.name,
      lat: chosen.lat,
      lon: chosen.lon,
      nameMatches: namesMatch(record.name, chosen.name),
      shared: false,
      ...(wikidata === undefined ? {} : { wikidata }),
    });
  };

  for (const { atlas, extract } of pairs.toSorted((a, b) => a.atlas.province - b.atlas.province)) {
    for (const place of atlas.places.toSorted(byId)) addRecord('yer', place, extract);
    for (const venue of atlas.venues.toSorted(byId)) addRecord('mekan', venue, extract);
  }

  const uses = new Map<string, number>();
  for (const { osm } of report.candidates) uses.set(osm, (uses.get(osm) ?? 0) + 1);
  report.candidates = report.candidates.map((row) => (kept.has(row.key) ? row : { ...row, shared: (uses.get(row.osm) ?? 0) > 1 }));
  return report;
}
