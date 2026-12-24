// İnternetsizlik denetimi (F1-09, K-023). Kullanım: npm run build && npm run check:offline
// dist/ altındaki .js, .css ve .html dosyalarını tarar:
//   - http://, https:// ve dizgi başındaki protokolsüz (//sunucu) adresler yalnızca izin listesindeyse geçer (scripts/lib/offline-check.mjs);
//     kaynak kütüğündeki ve kayıtların links alanındaki adresler de birebir aynıysa izinlidir (veri bağlantısı);
//   - başka uygulamayı açan şemalardan (intent:, market:, tel: …) yalnızca geo:, o da src/lib/maps.ts'in ürettiği biçimde geçer;
//     uygulamanın kendi şemasından yalnızca widget öneki, tek başına bir dizgi olarak geçer;
//   - ağ API'leri (fetch, XMLHttpRequest, WebSocket, navigator.sendBeacon, EventSource, RTCPeerConnection) gerekçeli izin yoksa ihlaldir;
//   - CSS'te uzak url() ve HTML'de uzak src/href ihlaldir; yazı tipleri ve görseller yerelden gelmelidir.
// Ayrıca uygulama kodunu (src/ testler hariç, capacitor.config.ts, index.html) tarar: ağ API'si ve izinli API geçişlerinin dayanağı olan
// eklenti yolları (CapacitorHttp, downloadFile) hiç bulunmamalıdır.
// İhlal varsa 1, dist/ yoksa ya da boşsa 2 çıkış koduyla biter.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DATA_LINK_REASON,
  checkBuiltFile,
  checkSourceFile,
  collectDataLinks,
  fileKind,
  isScannedSourceFile,
} from './lib/offline-check.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const distDir = join(root, 'dist');
const srcDir = join(root, 'src');

function listFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFiles(path));
    } else if (entry.isFile()) {
      out.push(path);
    }
  }
  return out.sort();
}

if (!existsSync(distDir)) {
  console.error('dist/ yok. Önce "npm run build" çalıştır.');
  process.exit(2);
}

const distFiles = listFiles(distDir);
const scanned = distFiles.filter((path) => fileKind(path) !== null);
if (scanned.length === 0) {
  console.error('dist/ altında taranacak .js, .css ya da .html dosyası yok. Önce "npm run build" çalıştır.');
  process.exit(2);
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const dataLinks = collectDataLinks(
  readJson(join(srcDir, 'data/sources.json')),
  listFiles(join(srcDir, 'data/atlas')).filter((path) => path.endsWith('.json')).map(readJson),
);

const findings = [];
const cssUrls = [];
const counts = { js: 0, css: 0, html: 0 };
for (const path of scanned) {
  const name = relative(root, path);
  counts[fileKind(path)] += 1;
  const result = checkBuiltFile(name, readFileSync(path, 'utf8'), dataLinks);
  findings.push(...result.findings);
  cssUrls.push(...result.cssUrls);
}

// Uygulama kodu: src/ (testler hariç), Capacitor ayarı (sunucu adresi ya da CapacitorHttp eklenirse yakalanır)
// ve giriş sayfası.
const sourceFiles = [
  ...listFiles(srcDir).filter((path) => isScannedSourceFile(path)),
  join(root, 'capacitor.config.ts'),
  join(root, 'index.html'),
].filter((path) => existsSync(path));
for (const path of sourceFiles) {
  findings.push(...checkSourceFile(relative(root, path), readFileSync(path, 'utf8')));
}

// Yerel varlıklar: yazı tipleri ve görseller dist/ içinde mi?
const fontFiles = distFiles.filter((path) => /\.(woff2?|ttf|otf)$/i.test(path));
const imageFiles = distFiles.filter((path) => /\.(png|jpe?g|gif|webp|svg|ico)$/i.test(path));
const localCssUrls = cssUrls.filter((entry) => !entry.remote);

const label = { url: 'Adres', scheme: 'Uygulama şeması', api: 'Ağ API', 'css-url': 'CSS url()', 'html-ref': 'HTML bağlantısı', 'source-name': 'Eklenti yolu' };

console.log('İnternetsizlik denetimi');
console.log(`Taranan derleme dosyası: ${counts.js} JS, ${counts.css} CSS, ${counts.html} HTML; uygulama kodu: ${sourceFiles.length} dosya (src/ testler hariç, capacitor.config.ts, index.html).`);
console.log(
  `Yerel varlıklar: ${fontFiles.length} yazı tipi, ${imageFiles.length} görsel dosyası; CSS'te ${localCssUrls.length} yerel url(), ${cssUrls.length - localCssUrls.length} uzak url().`,
);

const allowed = findings.filter((item) => !item.violation);
const violations = findings.filter((item) => item.violation);

// İzinli bulgular: aynı dosya, tür ve değer bir kez yazılır, kaç kez geçtiği yanında.
// Yüzlerce veri bağlantısı tek tek değil, dosya başına sayıyla yazılır.
const grouped = new Map();
for (const item of allowed) {
  const value = item.reason === DATA_LINK_REASON ? 'veri bağlantıları' : item.value;
  const key = `${item.file}\u0000${item.kind}\u0000${value}`;
  const existing = grouped.get(key);
  if (existing) {
    existing.count += 1;
  } else {
    grouped.set(key, { ...item, value, count: 1 });
  }
}
console.log('');
console.log(`İzinli (${allowed.length} geçiş):`);
for (const item of grouped.values()) {
  console.log(`  ${label[item.kind]} · ${item.file} · ${item.value}${item.count > 1 ? ` (${item.count} kez)` : ''}`);
  console.log(`    Gerekçe: ${item.reason}`);
  if (item.kind === 'api') {
    console.log(`    Bağlam: ${item.context}`);
  }
}

console.log('');
if (violations.length === 0) {
  console.log('İhlal yok: sunucuya istek yapabilecek izinsiz adres ya da ağ çağrısı bulunmadı.');
  process.exit(0);
}

console.log(`İHLAL (${violations.length}):`);
for (const item of violations) {
  console.log(`  ${label[item.kind]} · ${item.file} · ${item.value}`);
  console.log(`    Bağlam: ${item.context}`);
}
console.log('');
console.log('Her ihlal ya kaldırılmalı ya da yalnızca ölü kod ya da kitaplığın kullanılmayan yolu olduğu doğrulanmışsa');
console.log('scripts/lib/offline-check.mjs içindeki izin listesine gerekçesiyle eklenmelidir.');
process.exit(1);
