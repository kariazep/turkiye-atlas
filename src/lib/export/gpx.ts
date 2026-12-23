// GPX 1.1 yazıcısı (saf). Öğelerin sırası şemanındır (metadata: name, desc, copyright; nokta: name, desc, type; rte: name,
// rtept). Zaman, puan, not ve anlatım hiç yazılmaz. Atlasın noktaları açık veridir: atıf ve telif dosyanın içindedir.
import { provinces } from '../../data/provinces';
import { strings } from '../../strings';
import { COORDINATE_DECIMALS } from '../coordinates';
import type { MapPoint, PointSet } from './pointSets';

const text = strings.exports.gpx;

// Dosyaya yazılan metindir, istek yapılmaz. İnternetsizlik denetimi ikisini yalnızca tek başına bir dizgiyken geçirir;
// bu yüzden etiketle aynı şablonda yazılmaz, işleve ayrı değer olarak verilir.
const GPX_NAMESPACE = 'http://www.topografix.com/GPX/1/1';
const ODBL_URL = 'https://opendatacommons.org/licenses/odbl/1-0/';

// XML 1.0'da yeri olmayan karakterler: denetim karakterleri, U+FFFE, U+FFFF ve tek kalmış vekil harfler (eşli olanlar u
// bayrağıyla tek karakter sayılır).
const INVALID_CHARACTERS = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;
// Satır başı çıplak yazılırsa okuyucu onu satır sonuna çevirir.
const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\r': '&#13;' };

const escapeXml = (value: string): string => value.replace(INVALID_CHARACTERS, '').replace(/[&<>"\r]/g, (char) => ESCAPES[char]);

type Attributes = Readonly<Record<string, string>>;

const openTag = (name: string, attributes: Attributes = {}): string =>
  `<${[name, ...Object.entries(attributes).map(([key, value]) => `${key}="${escapeXml(value)}"`)].join(' ')}>`;

// Öğe, satırlarının dizisidir. Girinti satırın başına eklenir; adın içindeki satır sonuna dokunulmaz.
type Lines = readonly string[];

const leaf = (name: string, value: string): Lines => [`${openTag(name)}${escapeXml(value)}</${name}>`];

const parent = (name: string, attributes: Attributes, children: readonly Lines[]): Lines => [
  openTag(name, attributes),
  ...children.flat().map((line) => ` ${line}`),
  `</${name}>`,
];

function pointElement(tag: 'wpt' | 'rtept', { type, name, plate, district, lat, lon }: MapPoint): Lines {
  return parent(tag, { lat: lat.toFixed(COORDINATE_DECIMALS), lon: lon.toFixed(COORDINATE_DECIMALS) }, [
    leaf('name', name),
    leaf('desc', text.place(provinces[plate - 1].name, district)),
    leaf('type', text.types[type]),
  ]);
}

// Telif yalnızca atlasın noktası varken yazılır: kendi yerlerinin konumu senindir.
function metadata(name: string, points: readonly MapPoint[]): Lines {
  const hasAtlas = points.some(({ own }) => !own);
  const hasOwn = points.some(({ own }) => own);
  return parent('metadata', {}, [
    leaf('name', name),
    leaf('desc', hasAtlas ? text.description(hasOwn) : text.ownDescription),
    ...(hasAtlas ? [parent('copyright', { author: text.copyrightAuthor }, [leaf('license', ODBL_URL)])] : []),
  ]);
}

// Kümenin dosyası. points: selectPoints'in verdikleri, en az bir tane. Rotada adlar dosyadaki sırayla numaralanır ve aynı
// noktalar rte içinde de yazılır.
export function gpxText({ name, route }: Pick<PointSet, 'name' | 'route'>, points: readonly MapPoint[]): string {
  const written = route ? points.map((point, index) => ({ ...point, name: text.stopName(index + 1, point.name) })) : points;
  const gpx = parent('gpx', { version: '1.1', creator: strings.appName, xmlns: GPX_NAMESPACE }, [
    metadata(name, points),
    ...written.map((point) => pointElement('wpt', point)),
    ...(route ? [parent('rte', {}, [leaf('name', name), ...written.map((point) => pointElement('rtept', point))])] : []),
  ]);
  return ['<?xml version="1.0" encoding="UTF-8"?>', ...gpx, ''].join('\n');
}
