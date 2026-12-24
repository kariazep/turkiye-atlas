// İçe alınan dosyanın listesi ve seçimi (saf): noktaların sırası, hangilerinin seçili geldiği ve defterde kalan yerin
// seçimi nasıl durdurduğu. Seçim, noktaların listedeki sıralarının kümesidir.
import type { AtlasSource } from '../../data/atlas/types';
import { readGpxFile, type GpxError, type GpxFile } from './gpx';
import { isAtBorder, placePoints, similarFinder, type ImportPoint } from './points';

export interface ImportFile {
  // Yalnızca ekranda gösterilir.
  readonly name: string;
  // Eklenebilenler dosyadaki sırayla önce, eklenemeyenler sonda.
  readonly points: readonly ImportPoint[];
  // Benzer kayıtların arandığı dizin.
  readonly source: AtlasSource;
}

type OpenedFile = { readonly ok: true; readonly file: ImportFile } | { readonly ok: false; readonly error: GpxError };

const isAddable = ({ province }: ImportPoint) => province !== null;

// Seçilen dosyayı okur ve noktalarını yerlerine bağlar; deftere dokunmaz. source: defterin dizini (atlasFor).
export async function openGpxFile(file: GpxFile & { readonly name: string }, source: AtlasSource): Promise<OpenedFile> {
  const result = await readGpxFile(file);
  if (!result.ok) {
    return result;
  }
  const placed = await placePoints(result.points, source);
  const points = [...placed.filter(isAddable), ...placed.filter((point) => !isAddable(point))];
  return { ok: true, file: { name: file.name, points, source } };
}

const indexesOf = (points: readonly ImportPoint[], isIn: (point: ImportPoint) => boolean): ReadonlySet<number> =>
  new Set(points.flatMap((point, index) => (isIn(point) ? [index] : [])));

// Seçili gelenler: atlasta ya da kendi yerlerinde benzeri olmayan, ili kesin noktalar.
export const defaultSelection = (points: readonly ImportPoint[]) =>
  indexesOf(points, (point) => isAddable(point) && !isAtBorder(point) && point.similar === null);

// "Hepsini seç": benzerler ve sınırdakiler de.
export const allAddable = (points: readonly ImportPoint[]) => indexesOf(points, isAddable);

// Seçimin defterde kalan yere (room) sığan bölümü: listede önce gelenler.
export const within = (selected: ReadonlySet<number>, room: number): ReadonlySet<number> =>
  selected.size <= room ? selected : new Set([...selected].sort((a, b) => a - b).slice(0, Math.max(room, 0)));

// Noktaya dokununca: seçiliyse bırakılır, değilse yer kaldıysa seçilir.
export function toggled(selected: ReadonlySet<number>, index: number, room: number): ReadonlySet<number> {
  const next = new Set(within(selected, room));
  if (!next.delete(index) && next.size < room) {
    next.add(index);
  }
  return next;
}

// Noktalar, benzerleri verilen dizinde yeniden aranmış hâliyle; ili ve ilçesi değişmez.
export function withSimilar(points: readonly ImportPoint[], source: AtlasSource): ImportPoint[] {
  const findSimilar = similarFinder(source);
  return points.map((point) => (point.province === null ? point : { ...point, similar: findSimilar(point, point.province) }));
}
