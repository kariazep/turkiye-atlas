// İçe alma testlerinin örnek dosyaları.
import type { GpxPoint, GpxResult } from './gpx';

export const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const wpt = ({ name, lat, lon }: GpxPoint) =>
  ` <wpt lat="${lat.toFixed(5)}" lon="${lon.toFixed(5)}">\n  <name>${escape(name)}</name>\n  <desc>Elazığ, Merkez</desc>\n  <type>Yer</type>\n </wpt>\n`;

// Uygulamanın dışa verdiği dosyanın biçimi. Rotada noktanın adı numarayla başlar, aynı duraklar rte içinde de yazılır.
// head: kök etiketi ve noktalardan öncesi; adres taşıyan tam hâli gpx.test.ts'tedir.
export function ourFile(points: readonly GpxPoint[], isRoute = false, head = '<gpx version="1.1" creator="Türkiye Atlası">'): string {
  const named = isRoute ? points.map((point, index) => ({ ...point, name: `${index + 1}. ${point.name}` })) : points;
  const stops = named.map(({ name, lat, lon }) => `  <rtept lat="${lat.toFixed(5)}" lon="${lon.toFixed(5)}"><name>${escape(name)}</name></rtept>\n`);
  const route = isRoute ? ` <rte>\n  <name>Karadeniz 2026</name>\n${stops.join('')} </rte>\n` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n${head}\n${named.map(wpt).join('')}${route}</gpx>\n`;
}

// "Ad 38.5 39.25" satırları ya da hata kodu; karşılaştırmak için.
export const shown = (result: GpxResult): string[] | string =>
  result.ok ? result.points.map(({ name, lat, lon }) => `${name} ${lat} ${lon}`) : result.error;
