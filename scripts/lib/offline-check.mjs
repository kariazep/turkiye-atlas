// İnternetsizlik denetiminin saf işlevleri (dosya sistemi yok; scripts/check-offline.mjs kullanır).
// Uygulama hiçbir sunucuya bağlanmaz (K-023). Bu işlevler derlenmiş dosyalarda (dist/) ve uygulama kodunda (src/)
// dış adresleri, başka uygulamayı açan şemaları, ağ API'lerini ve CSS'teki uzak url() değerlerini bulur; izinli
// olmayan her biri ihlaldir.

// İzinli adres başlangıçları. Her biri gerekçesiyle; listeye ekleme kartla ve gerekçeyle yapılır.
// "rest" varsa adres bir JS dizgisinin tamamı olmalı ve önekten sonrası bu desene uymalıdır: dizgi önekte biter, tek bir
// değişken eklenir (`…/wiki/${id}`) ya da uygulamanın ürettiği biçimde bir kimlik gelir. Başka yol ve sorgu ihlaldir.
export const ALLOWED_URLS = [
  {
    prefix: 'http://www.w3.org/',
    reason: 'XML, SVG ve MathML ad alanı adı; tarayıcı bu adrese istek yapmaz (React DOM ve SVG çizimi)',
  },
  {
    prefix: 'https://www.w3.org/',
    reason: 'XML ve SVG ad alanı adı (https yazımı); istek yapılmaz',
  },
  {
    prefix: 'https://react.dev/errors/',
    reason: 'React hata iletisindeki açıklama adresi; yalnızca metin olarak yazılır, istek yapılmaz',
  },
  {
    prefix: 'https://www.google.com/maps/search/?api=1',
    reason: "\"Haritalar'da aç\" dış bağlantısı; dokununca Google Haritalar uygulaması açılır (src/lib/maps.ts)",
  },
  {
    prefix: 'https://www.google.com/maps/dir/?api=1',
    reason: '"Yol tarifi" dış bağlantısı; dokununca Google Haritalar uygulaması açılır (src/lib/maps.ts, K-021)',
  },
  {
    prefix: 'https://www.wikidata.org/wiki/',
    rest: /^(?:Q[1-9]\d*|\$\{[\w$.]+\})?$/,
    reason: 'Kaynak adının dış bağlantısı; yalnızca dokununca sistem tarayıcısında açılır (src/data/atlas/derive.ts, sourceLinks)',
  },
  {
    prefix: 'https://www.openstreetmap.org/',
    rest: /^(?:(?:node|way|relation)\/\d+|\$\{[\w$.]+\})?$/,
    reason: 'Kaynak adının dış bağlantısı; yalnızca dokununca sistem tarayıcısında açılır (src/data/atlas/derive.ts, sourceLinks)',
  },
  {
    prefix: 'https://github.com/kariazep/turkiye-atlas/issues/new',
    reason: '"Hata bildir" dış bağlantısı; yalnızca dokununca sistem tarayıcısında açılır (src/lib/report.ts)',
  },
  // Aşağıdaki üçünün devamı olamaz: dizgi adresin kendisidir.
  {
    prefix: 'https://github.com/kariazep/turkiye-atlas/releases/latest',
    rest: /^$/,
    reason: '"Yeni sürüme bak" dış bağlantısı; yalnızca dokununca sistem tarayıcısında açılır, sürüm denetlenmez (src/lib/release.ts)',
  },
  {
    prefix: 'http://www.topografix.com/GPX/1/1',
    rest: /^$/,
    reason: 'GPX 1.1 ad alanı adı; dışa verilen harita dosyasına metin olarak yazılır, istek yapılmaz (src/lib/export/gpx.ts)',
  },
  {
    prefix: 'https://opendatacommons.org/licenses/odbl/1-0/',
    rest: /^$/,
    reason: 'ODbL lisansının adresi; dışa verilen harita dosyasına telif olarak yazılır, istek yapılmaz (src/lib/export/gpx.ts)',
  },
  // Yalnızca yazıcının kullandığı sekiz ad; başka yol geçmez.
  {
    prefix: 'http://schemas.openxmlformats.org/',
    rest: /^(?:spreadsheetml\/2006\/main|package\/2006\/(?:content-types|relationships)|officeDocument\/2006\/relationships(?:\/(?:officeDocument|worksheet|styles|sharedStrings))?)$/,
    reason: 'Excel dosyasının (OOXML) ad alanı ve bağ türü adları; dışa verilen Excel dosyasına metin olarak yazılır, istek yapılmaz (src/lib/export/xlsx.ts)',
  },
];

// Aranan ağ API'leri. Önünde tanımlayıcı harfi olmayan geçişler sayılır ("prefetch(" sayılmaz, "window.fetch(" sayılır).
export const NETWORK_APIS = [
  { name: 'fetch(', pattern: /(?<![\w$])fetch\s*\(/g },
  { name: 'XMLHttpRequest', pattern: /(?<![\w$])XMLHttpRequest(?![\w$])/g },
  { name: 'WebSocket', pattern: /(?<![\w$])WebSocket(?![\w$])/g },
  // Küçültülmüş kodda "navigator." ön eki başka bir ada bağlanmış olabilir; bu yüzden yöntem adı aranır.
  { name: 'navigator.sendBeacon', pattern: /(?<![\w$])sendBeacon(?![\w$])/g },
  { name: 'EventSource', pattern: /(?<![\w$])EventSource(?![\w$])/g },
  { name: 'RTCPeerConnection', pattern: /(?<![\w$])RTCPeerConnection(?![\w$])/g },
];

// Derlenmiş dosyalarda izinli ağ API'si geçişleri. Bir geçiş, işaretçi metin aynı dosyada geçişin çevresinde
// (önünde ya da arkasında `window` karakter içinde) bulunuyorsa izinlidir. Yalnızca ölü kod ya da kitaplığın
// uygulamanın kullanmadığı yolu olduğu doğrulanmış geçişler eklenir; gerekçe ve nasıl doğrulandığı yazılır.
export const ALLOWED_API_USES = [
  {
    api: 'fetch(',
    marker: 'shouldEncodeUrlParams',
    window: 400,
    reason:
      "@capacitor/core içindeki CapacitorHttp eklentisinin web uygulaması (request). Yalnızca CapacitorHttp.request " +
      'çağrılırsa çalışır; uygulama kodu CapacitorHttp kullanmıyor (bu betiğin src/ taraması), capacitor.config.ts ' +
      'CapacitorHttp ayarı içermiyor (varsayılan: kapalı) ve Android\'de web uygulaması yerine yerel eklenti yüklenir. ' +
      'İnternet izni de yok (K-023).',
  },
  {
    api: 'fetch(',
    marker: 'downloadFile',
    window: 200,
    reason:
      '@capacitor/filesystem eklentisinin web uygulaması (downloadFile). Bu parça yalnızca tarayıcıda yüklenir; ' +
      "Android'de yerel eklenti çalışır. Uygulama kodu downloadFile çağırmıyor (bu betiğin src/ taraması). " +
      'İnternet izni de yok (K-023).',
  },
];

// Uygulama kodunda (src/) bulunmaması gereken eklenti yolları: yukarıdaki izinlerin dayanağı.
export const FORBIDDEN_SOURCE_NAMES = ['CapacitorHttp', 'downloadFile'];

// http:// ve https:// (harf büyüklüğüne bakılmaz) her yerde; protokolsüz "//sunucu" yalnızca bir dizginin başında aranır,
// çünkü başka yerde // yorum satırı ya da düz metindir.
const URL_PATTERN = /https?:\/\/[^\s"'`<>()\\{}]+|(?<=["'`])\/\/[^\s"'`<>()\\{}]*/gi;

// Metindeki adresler (konumlarıyla).
export function findUrls(text) {
  return [...text.matchAll(URL_PATTERN)].map((match) => ({ url: match[0], index: match.index }));
}

// Konumdaki adresle başlayan JS dizgisinin tamamı: açan tırnaktan aynı tırnağa kadar. Adres dizginin başında değilse ya da
// dizgi kapanmıyorsa null.
function literalAt(text, index) {
  const quote = text.charAt(index - 1);
  if (quote === '' || !'"\'`'.includes(quote)) {
    return null;
  }
  const end = text.indexOf(quote, index);
  // JSON.parse("…") içindeki dizgelerde kapanan tırnağın önünde kaçış işareti vardır.
  return end === -1 ? null : text.slice(index, end).replace(/\\$/, '');
}

// Adres izin listesindeyse gerekçesi, değilse null. literal: adresin içinde durduğu dizginin tamamı (literalAt). Önek bir yolla bitmiyorsa (sorgu dizesi), öneki ancak
// adresin sonu ya da yeni bir sorgu parametresi (&) izleyebilir: "...?api=1.kotu.com" geçmez.
export function allowedUrlReason(url, literal = null) {
  for (const entry of ALLOWED_URLS) {
    if (!url.startsWith(entry.prefix)) {
      continue;
    }
    if (entry.rest) {
      return literal !== null && entry.rest.test(literal.slice(entry.prefix.length)) ? entry.reason : null;
    }
    const next = url.charAt(entry.prefix.length);
    if (entry.prefix.endsWith('/') || next === '' || next === '&' || next === '#') {
      return entry.reason;
    }
  }
  return null;
}

// Veri bağlantıları: kaynak kütüğündeki (src/data/sources.json) ve il dosyalarındaki (links[].url) adresler. Uygulamaya
// veri olarak gömülürler; bu yüzden önek listesine alan adı eklenmez, adresler bu dosyalardan okunup birebir karşılaştırılır.
export const DATA_LINK_REASON =
  'Kaynak kütüğündeki ya da kayıttaki dış bağlantı; yalnızca dokununca sistem tarayıcısında açılır, uygulama istek yapmaz ' +
  '(src/data/sources.json, src/data/atlas/*.json links)';

// Kütükteki ve il dosyalarının bütün bölümlerindeki adresler.
export function collectDataLinks(registry, atlasFiles) {
  const records = atlasFiles.flatMap((file) => [file.places, file.foods, file.venues, file.buys].flatMap((section) => section ?? []));
  const entries = [...registry.sources, ...records.flatMap((record) => record.links ?? [])];
  return new Set(entries.map((entry) => entry.url).filter((url) => url !== undefined));
}

// Adres, JS'teki bir metin dizgesinin tamamıysa ve veri bağlantılarından birine birebir eşitse gerekçesi, değilse null.
// Dizge, açan tırnaktan aynı tırnağa kadar okunur: findUrls'ün parantez ya da boşlukta kestiği daha uzun bir adres
// geçmez, parantezli bir veri bağlantısı ise bütün hâliyle karşılaştırılır.
export function dataLinkReason(text, index, dataLinks) {
  const literal = literalAt(text, index);
  return literal !== null && dataLinks.has(literal) ? DATA_LINK_REASON : null;
}

// Başka bir uygulamayı açan adresler. Uygulama böyle tek bir adres üretir: geo: (src/lib/maps.ts, buildGeoUri). Kendi
// şemasının ise yalnızca widget öneki vardır; o da gelen adresi tanımak içindir.
// Bir dizginin başında (boşlukla başlasa da) aranır: bilinen şemalar iki noktayla, geri kalan her şema "ad://" ya da
// sorgulu "ad:?a=…", "ad:yol?a=…" biçimiyle. İki noktadan sonra boşluk gelirse düz metindir ("Tel: …"). http ve https
// yukarıdaki adres kuralında, ws ve wss WebSocket kuralındadır. "javascript:" aranmaz: React'in kendi uyarı dizgileri
// böyle başlar.
const APP_SCHEMES = [
  'geo',
  'intent',
  'android-app',
  'market',
  'tel',
  'sms',
  'smsto',
  'mms',
  'mmsto',
  'mailto',
  'sip',
  'content',
  'file',
  'google\\.navigation',
  'google\\.streetview',
  'maps',
  'whatsapp',
];
const APP_SCHEME_PATTERN = new RegExp(
  `(?<=["'\`]\\s*)(?!(?:https?|wss?):)(?:(?:${APP_SCHEMES.join('|')}):(?!\\s)|[a-z][a-z0-9+.-]*:(?=//|[\\w/.-]*\\?[a-z]\\w*=))`,
  'gi',
);

// Kurucunun ürettiği biçim: iki kez aynı koordinat değişkeni ve parantez içinde ad.
const GEO_TEMPLATE = /^geo:(\$\{[^{}]+\})\?q=\1\(\$\{[^{}]+\}\)$/;
const GEO_REASON =
  '"Başka harita uygulamasında aç" dış bağlantısı; dokununca telefondaki harita uygulaması açılır, uygulama istek yapmaz (src/lib/maps.ts)';

// Uygulamanın kendi şeması: dizginin tamamı bu önektir, devamı olamaz.
const WIDGET_PREFIX = 'tr.kisisel.turkiyeatlasi://widget/';
const WIDGET_REASON =
  "Ana ekrandaki widget'tan gelen dokunuşun adresinin başı; yalnızca gelen adresle karşılaştırılır, uygulama onu açmaz ve istek yapmaz " +
  '(src/lib/widget/openFromWidget.ts)';

function allowedSchemeReason(literal) {
  if (literal === WIDGET_PREFIX) {
    return WIDGET_REASON;
  }
  return GEO_TEMPLATE.test(literal ?? '') ? GEO_REASON : null;
}

// Metindeki uygulama şemaları (konumlarıyla).
export function findAppSchemes(text) {
  return [...text.matchAll(APP_SCHEME_PATTERN)].map((match) => ({ scheme: match[0].toLowerCase(), index: match.index }));
}

function checkAppSchemes(name, text) {
  return findAppSchemes(text).map(({ scheme, index }) => {
    const reason = allowedSchemeReason(literalAt(text, index));
    return { file: name, kind: 'scheme', value: scheme, context: contextAround(text, index), reason, violation: reason === null };
  });
}

// CSS yorumlarını atar: yorumdaki adres (ör. kitaplığın lisans satırı) bir istek olamaz.
export function stripCssComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

// Ağ API'lerinin geçişleri (konumlarıyla), metindeki sıraya göre.
export function findNetworkApis(text) {
  const hits = [];
  for (const { name, pattern } of NETWORK_APIS) {
    for (const match of text.matchAll(pattern)) {
      hits.push({ api: name, index: match.index });
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

// Geçiş izinliyse gerekçesi, değilse null.
export function allowedApiReason(text, hit) {
  for (const entry of ALLOWED_API_USES) {
    if (entry.api !== hit.api) {
      continue;
    }
    const start = Math.max(0, hit.index - entry.window);
    const around = text.slice(start, hit.index + entry.window);
    if (around.includes(entry.marker)) {
      return entry.reason;
    }
  }
  return null;
}

// CSS'teki url(...) değerleri; uzak olanlar (http, https, //) işaretlenir. data: ve göreli yollar yereldir.
export function findCssUrls(text) {
  const css = stripCssComments(text);
  return [...css.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/g)].map((match) => {
    const value = match[2].trim();
    return { value, remote: /^(https?:)?\/\//i.test(value) };
  });
}

// HTML'deki src ve href değerleri; uzak olanlar (http, https, //) işaretlenir.
export function findHtmlRefs(text) {
  return [...text.matchAll(/\b(src|href)\s*=\s*(['"])([^'"]*)\2/gi)].map((match) => {
    const value = match[3].trim();
    return { attribute: match[1].toLowerCase(), value, remote: /^(https?:)?\/\//i.test(value) };
  });
}

// Geçişin çevresindeki kısa metin (tek satır).
export function contextAround(text, index, radius = 60) {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end)}${suffix}`.replace(/\s+/g, ' ');
}

// Dosya türü uzantıdan: 'js', 'css', 'html' ya da null (taranmaz).
export function fileKind(name) {
  const match = /\.(m?js|css|html)$/i.exec(name);
  if (!match) {
    return null;
  }
  const ext = match[1].toLowerCase();
  return ext === 'mjs' ? 'js' : ext;
}

// Derlenmiş tek bir dosyanın denetimi. Dönüş: { findings, cssUrls }. Her bulgu: kind ('url' | 'api' | 'scheme' | 'css-url' |
// 'html-ref'), değer, bağlam, izinliyse gerekçe (reason), değilse ihlal (violation: true).
// dataLinks: izinli veri bağlantıları (collectDataLinks); yalnızca JS dosyalarında geçerlidir.
export function checkBuiltFile(name, text, dataLinks = new Set()) {
  const kind = fileKind(name);
  const findings = [];
  if (kind === null) {
    return { findings, cssUrls: [] };
  }
  const scanned = kind === 'css' ? stripCssComments(text) : text;

  for (const { url, index } of findUrls(scanned)) {
    const reason = allowedUrlReason(url, literalAt(scanned, index)) ?? (kind === 'js' ? dataLinkReason(scanned, index, dataLinks) : null);
    findings.push({ file: name, kind: 'url', value: url, context: contextAround(scanned, index), reason, violation: reason === null });
  }

  findings.push(...checkAppSchemes(name, scanned));

  if (kind === 'js' || kind === 'html') {
    for (const hit of findNetworkApis(scanned)) {
      const reason = allowedApiReason(scanned, hit);
      findings.push({
        file: name,
        kind: 'api',
        value: hit.api,
        context: contextAround(scanned, hit.index),
        reason,
        violation: reason === null,
      });
    }
  }

  let cssUrls = [];
  if (kind === 'css') {
    cssUrls = findCssUrls(text);
    for (const entry of cssUrls.filter((item) => item.remote)) {
      findings.push({ file: name, kind: 'css-url', value: entry.value, context: `url(${entry.value})`, reason: null, violation: true });
    }
  }

  if (kind === 'html') {
    for (const ref of findHtmlRefs(text).filter((item) => item.remote)) {
      findings.push({
        file: name,
        kind: 'html-ref',
        value: ref.value,
        context: `${ref.attribute}="${ref.value}"`,
        reason: null,
        violation: true,
      });
    }
  }

  return { findings, cssUrls };
}

// Uygulama kodunun (src/, testler hariç) tek bir dosyası: ağ API'si ya da yasaklı eklenti adı hiç olmamalı;
// adresler ve uygulama şemaları derlenmiş dosyalarla aynı kurala tabidir.
export function checkSourceFile(name, text) {
  const findings = [];
  for (const { url, index } of findUrls(text)) {
    const reason = allowedUrlReason(url, literalAt(text, index));
    findings.push({ file: name, kind: 'url', value: url, context: contextAround(text, index), reason, violation: reason === null });
  }
  findings.push(...checkAppSchemes(name, text));
  for (const hit of findNetworkApis(text)) {
    findings.push({ file: name, kind: 'api', value: hit.api, context: contextAround(text, hit.index), reason: null, violation: true });
  }
  for (const forbidden of FORBIDDEN_SOURCE_NAMES) {
    const pattern = new RegExp(`(?<![\\w$])${forbidden}(?![\\w$])`, 'g');
    for (const match of text.matchAll(pattern)) {
      findings.push({
        file: name,
        kind: 'source-name',
        value: forbidden,
        context: contextAround(text, match.index),
        reason: null,
        violation: true,
      });
    }
  }
  return findings;
}

// Kaynak taramasına girecek dosya mı: .ts, .tsx, .js, .mjs, .css, .html; testler hariç.
export function isScannedSourceFile(name) {
  return /\.(tsx?|m?js|css|html)$/i.test(name) && !/\.test\.[^.]+$/i.test(name);
}
