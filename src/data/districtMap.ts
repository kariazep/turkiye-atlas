// İlçe çiziminin biçimi, denetimi, ad eşleştirmesi ve okuyucusu. Dosyaların nereden geldiğini bilmez; bu yüzden hem
// uygulama (districts.ts) hem de Node betikleri (scripts/district-report.mjs) aynı kodu kullanır.
import { foldTr } from '../lib/turkish.ts';

export interface DistrictShape {
  // OpenStreetMap'teki ilçe adı.
  name: string;
  // SVG yol metni: yalnızca mutlak M, L ve Z; Türkiye haritasının birimi, en çok iki ondalık.
  d: string;
  // Etiket için iç nokta.
  lx: number;
  ly: number;
}

export interface DistrictMap {
  plate: number;
  source: string;
  // OpenStreetMap verisinin zamanı.
  osmBase: string;
  // İlin dış çizgisi.
  outline: string;
  districts: readonly DistrictShape[];
}

// Deniz sınırları Türkiye çiziminin kutusunun dışına taşabilir; bu yüzden eksi değer geçerlidir.
const NUMBER = String.raw`-?\d+(?:\.\d{1,2})?`;
const POINT = `${NUMBER} ${NUMBER}`;
const PATH_PATTERN = new RegExp(`^(?:M${POINT}(?:L${POINT}){2,}Z)+$`);

export function isValidDistrictPath(d: unknown): d is string {
  return typeof d === 'string' && PATH_PATTERN.test(d);
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

// Ham dosyayı doğrular; bozuk dosyada hata verir.
export function parseDistrictMap(data: unknown, plate: number): DistrictMap {
  const raw = (data ?? {}) as Record<string, unknown>;
  if (raw.plate !== plate) {
    throw new Error(`İlçe çiziminde plaka tutmuyor: ${String(raw.plate)}, beklenen ${plate}`);
  }
  if (!isText(raw.source) || !isText(raw.osmBase)) {
    throw new Error(`İlçe çiziminde kaynak bilgisi eksik: ${plate}`);
  }
  if (!isValidDistrictPath(raw.outline)) {
    throw new Error(`İlçe çiziminde il çizgisi geçersiz: ${plate}`);
  }
  if (!Array.isArray(raw.districts) || raw.districts.length === 0) {
    throw new Error(`İlçe çiziminde ilçe yok: ${plate}`);
  }
  const districts = raw.districts.map((item: unknown, index): DistrictShape => {
    const { name, d, lx, ly } = (item ?? {}) as Record<string, unknown>;
    if (!isText(name) || !isValidDistrictPath(d) || !Number.isFinite(lx) || !Number.isFinite(ly)) {
      throw new Error(`Geçersiz ilçe kaydı: plaka ${plate}, sıra ${index}`);
    }
    return { name, d, lx: lx as number, ly: ly as number };
  });
  return { plate, source: raw.source, osmBase: raw.osmBase, outline: raw.outline, districts };
}

const CENTER = 'merkez';

// Atlas kaydındaki ilçe adına karşılık gelen çizim. Adlar katlanarak karşılaştırılır. Atlasta "Merkez" yazan değer, adı
// "Merkez", "<il> Merkez" ya da ilin adı olan ilçeyle, yoksa adında ayrı sözcük olarak "Merkez" geçen tek ilçeyle eşleşir
// ("Merkezefendi" eşleşmez). Karşılığı yoksa null.
export function findDistrict(map: DistrictMap, district: string, provinceName: string): DistrictShape | null {
  const wanted = foldTr(district);
  const byName = (folded: string) => map.districts.find((item) => foldTr(item.name) === folded);
  const exact = byName(wanted);
  if (exact || wanted !== CENTER) {
    return exact ?? null;
  }
  const province = foldTr(provinceName);
  const named = byName(`${province} ${CENTER}`) ?? byName(province);
  if (named) {
    return named;
  }
  const central = map.districts.filter((item) => foldTr(item.name).split(/[^\p{L}\p{N}]+/u).includes(CENTER));
  return central.length === 1 ? central[0] : null;
}

// Birden çok ilçe sayan alanın parçaları.
const splitDistricts = (value: string) => value.split(/[/,]/).map((name) => name.trim());

// Kaydın ilçe alanındaki bütün ilçelerin çizimleri, yazıldığı sırayla. Alan birden çok ilçe sayabilir ("Merkez / Ovacık",
// "Tuşba, Edremit"); çizimi olmayan ad atlanır, hiçbiri yoksa boştur.
export function findDistricts(map: DistrictMap, value: string, provinceName: string): DistrictShape[] {
  const whole = findDistrict(map, value, provinceName);
  if (whole) {
    return [whole];
  }
  const shapes = splitDistricts(value).map((name) => findDistrict(map, name, provinceName));
  return [...new Set(shapes.filter((shape) => shape !== null))];
}

// Alanın çizimi bulunamayan parçaları (boş parça "" olarak); alanın bütünü bir ilçeyse boştur.
export function unresolvedDistricts(map: DistrictMap, value: string, provinceName: string): string[] {
  if (findDistrict(map, value, provinceName)) {
    return [];
  }
  return splitDistricts(value).filter((name) => !findDistrict(map, name, provinceName));
}

// Doğrulayıcının ilçe seçeneği: plakadan çizime ve il adına gider.
export function createDistrictCheck(
  maps: readonly DistrictMap[],
  provinces: readonly { plate: number; name: string }[],
): (plate: number, value: string) => string[] {
  const byPlate = new Map(maps.map((map) => [map.plate, map]));
  const names = new Map(provinces.map(({ plate, name }) => [plate, name]));
  return (plate, value) => {
    const map = byPlate.get(plate);
    return map ? unresolvedDistricts(map, value, names.get(plate) ?? '') : [];
  };
}

export interface DistrictReader {
  // Dosya yoksa ya da bozuksa null; hata fırlatmaz.
  load: (plate: number) => Promise<DistrictMap | null>;
  // Eşzamanlı: yüklenmişse çizim, dosya yoksa ya da bozuksa null, henüz yüklenmediyse undefined.
  peek: (plate: number) => DistrictMap | null | undefined;
}

// Dosya yolundan ("./districts/23.json") yükleyiciye giden tabloyla okuyucu kurar. Her dosya bir kez yüklenir.
export function createDistrictReader(files: Readonly<Record<string, () => Promise<unknown>>>): DistrictReader {
  const loaders = new Map(Object.entries(files).map(([path, load]) => [Number(/(\d+)\.json$/.exec(path)?.[1]), load]));
  const settled = new Map<number, DistrictMap | null>();
  const pending = new Map<number, Promise<DistrictMap | null>>();
  const peek = (plate: number) => (loaders.has(plate) ? settled.get(plate) : null);

  const read = async (plate: number, load: () => Promise<unknown>) => {
    let map: DistrictMap | null = null;
    try {
      map = parseDistrictMap(await load(), plate);
    } catch {
      // Bozuk ya da okunamayan dosya "yok" sayılır, harita yedek çizimi kullanır; dosyaların denetimi testtedir.
    }
    settled.set(plate, map);
    pending.delete(plate);
    return map;
  };

  return {
    peek,
    load: (plate) => {
      const load = loaders.get(plate);
      const known = peek(plate);
      if (load === undefined || known !== undefined) {
        return Promise.resolve(known ?? null);
      }
      const promise = pending.get(plate) ?? read(plate, load);
      if (!settled.has(plate)) {
        pending.set(plate, promise);
      }
      return promise;
    },
  };
}
