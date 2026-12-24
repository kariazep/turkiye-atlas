// Dosyadaki noktanın ek bilgisi (saf): yeri ya da neden seçili gelmediği.
import { districtOf } from '../../data/atlas/merged';
import { provinces } from '../../data/provinces';
import { formatDistance } from '../../lib/distance';
import { ownInfoOf, type ImportPoint, type SimilarRecord } from '../../lib/import/points';
import { strings } from '../../strings';

const text = strings.importPlaces;

function similarNote(similar: SimilarRecord): string {
  if (similar.by === 'near') {
    return text.near(formatDistance(similar.distanceKm), similar.name);
  }
  return similar.isOwn ? text.inOwn : text.inAtlas;
}

// Nokta hem benzer hem sınırdaysa benzerlik yazılır. İlçe, kendi yerinin sayfasında yazacağı gibidir ("Merkez").
export function pointMeta(point: ImportPoint): string {
  const info = ownInfoOf(point);
  if (!info) {
    return text.outside;
  }
  const { name } = provinces[info.province - 1];
  if (point.similar) {
    return text.noted(name, similarNote(point.similar));
  }
  // İlçesi bulunamayan nokta sınırdadır (isAtBorder).
  const district = districtOf(info);
  return district === undefined ? text.noted(name, text.atBorder) : text.place(name, district);
}
