import { describe, expect, it } from 'vitest';
import {
  allowedApiReason,
  allowedUrlReason,
  checkBuiltFile,
  checkSourceFile,
  collectDataLinks,
  contextAround,
  fileKind,
  findCssUrls,
  findAppSchemes,
  findHtmlRefs,
  findNetworkApis,
  findUrls,
  isScannedSourceFile,
  stripCssComments,
} from './offline-check.mjs';

const ISSUE_URL = 'https://github.com/kariazep/turkiye-atlas/issues/new';
const violations = (result) => result.filter((item) => item.violation);

describe('findUrls ve allowedUrlReason', () => {
  it('tırnak, ters tırnak ve parantezde biten adresleri ayırır', () => {
    const text = 'a="http://www.w3.org/2000/svg";b=`https://example.com/x?y=1`;url(https://cdn.example.org/f.woff2)';
    expect(findUrls(text).map((item) => item.url)).toEqual([
      'http://www.w3.org/2000/svg',
      'https://example.com/x?y=1',
      'https://cdn.example.org/f.woff2',
    ]);
  });

  it('izin listesindeki adresler gerekçeyle geçer', () => {
    expect(allowedUrlReason('http://www.w3.org/1999/xlink')).toMatch(/ad alanı/);
    expect(allowedUrlReason('https://react.dev/errors/')).toMatch(/React/);
    expect(allowedUrlReason('https://www.google.com/maps/search/?api=1&query=')).toMatch(/Haritalar'da aç/);
    expect(allowedUrlReason('https://www.google.com/maps/dir/?api=1&destination=')).toMatch(/Yol tarifi/);
    expect(allowedUrlReason(ISSUE_URL)).toMatch(/Hata bildir/);
  });

  it("GitHub'da bildirim açma adresinin benzerleri ve deponun başka sayfaları geçmez", () => {
    for (const url of [
      'https://github.com/',
      'https://github.com/kariazep/turkiye-atlas',
      'https://github.com/kariazep/turkiye-atlas/issues',
      `${ISSUE_URL}er`,
      `${ISSUE_URL}/choose`,
      'https://github.com/baska/depo/issues/new',
      'https://api.github.com/repos/kariazep/turkiye-atlas/issues',
    ]) {
      expect(allowedUrlReason(url), url).toBeNull();
    }
  });

  it('izinsiz adresler geçmez', () => {
    expect(allowedUrlReason('https://fonts.googleapis.com/css2?family=Inter')).toBeNull();
    expect(allowedUrlReason('https://www.google.com/maps/embed?pb=1')).toBeNull();
    expect(allowedUrlReason('https://react.dev/')).toBeNull();
    expect(allowedUrlReason('http://example.com/www.w3.org/')).toBeNull();
  });

  it('sorgu dizesiyle biten önek, ardından başka bir ad gelirse geçmez', () => {
    expect(allowedUrlReason('https://www.google.com/maps/search/?api=1.kotu.example')).toBeNull();
    expect(allowedUrlReason('https://www.google.com/maps/search/?api=10')).toBeNull();
    expect(allowedUrlReason('https://www.google.com/maps/search/?api=1')).not.toBeNull();
  });
});

describe('Wikidata ve OpenStreetMap bağlantıları', () => {
  const WIKI = 'https://www.wikidata.org/wiki/';
  const OSM = 'https://www.openstreetmap.org/';
  const found = (js) => violations(checkBuiltFile('dist/assets/a.js', js).findings).map((item) => item.value);

  it.each([
    `url:\`${WIKI}\${n}\``,
    `url:\`${OSM}\${e.osm}\``,
    `url:"${WIKI}"+n`,
    `url:'${OSM}'+r`,
    `"${WIKI}Q924948"`,
    `"${OSM}node/1"`,
    `"${OSM}way/1368099774"`,
    `"${OSM}relation/398079"`,
    `JSON.parse("{\\"url\\":\\"${OSM}way/5\\"}")`,
  ])('uygulamanın ürettiği biçim geçer: %s', (js) => {
    expect(checkBuiltFile('dist/assets/a.js', js).findings).toHaveLength(1);
    expect(found(js)).toEqual([]);
  });

  it.each([
    `"${OSM}export/x.png?d="+d`,
    `"${OSM}a.js"`,
    `"${OSM}way/"+n`,
    `"${OSM}way/5/history"`,
    `"${OSM}way/5?d=1"`,
    `"${OSM}?d="+d`,
    `\`${OSM}\${n}.png\``,
    `\`${OSM}export/\${n}\``,
    `\`${OSM}\${n}?d=\${d}\``,
    `"${OSM} x"`,
    `"<img src=${OSM}"+x`,
    `"${WIKI}Special:EntityData/Q42.json"`,
    `"${WIKI}Q42.json"`,
    `"${WIKI}Q42/x"`,
    `"${WIKI}Q0"`,
    `\`${WIKI}\${n}?action=raw\``,
    '"https://www.wikidata.org/w/api.php"',
    '"https://www.openstreetmap.org.kotu.com/"',
  ])('başka biçim ihlaldir: %s', (js) => {
    expect(found(js)).toHaveLength(1);
  });

  it('uygulama kodundaki önek kullanımı geçer, başka yol geçmez', () => {
    const source = (path) => violations(checkSourceFile('src/a.ts', `const url = \`${path}\`;`));
    expect(source(`${WIKI}\${wikidata}`)).toEqual([]);
    expect(source(`${OSM}\${osm}`)).toEqual([]);
    expect(source(`${OSM}export/\${osm}`)).toHaveLength(1);
  });
});

describe('sürüm sayfasının adresi', () => {
  const LATEST = 'https://github.com/kariazep/turkiye-atlas/releases/latest';
  const found = (js) => violations(checkBuiltFile('dist/assets/a.js', js).findings).map((item) => item.value);

  it('tek başına bir dizgiyken gerekçesiyle geçer', () => {
    for (const quote of ['"', "'", '`']) {
      const { findings } = checkBuiltFile('dist/assets/a.js', `const n=${quote}${LATEST}${quote};`);
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({ value: LATEST, violation: false, reason: expect.stringMatching(/Yeni sürüme bak/) });
    }
    expect(violations(checkSourceFile('src/lib/release.ts', `const URL = '${LATEST}';`))).toEqual([]);
  });

  it.each([
    `"${LATEST}/"`,
    `"${LATEST}/download/atlas.apk"`,
    `"${LATEST}?v=1.18.0"`,
    `"${LATEST}#a"`,
    `"${LATEST}.kotu.com"`,
    `"${LATEST}er"`,
    `"${LATEST} "`,
    `\`${LATEST}/\${v}\``,
    `\`${LATEST}?v=\${v}\``,
    `"<a href=${LATEST}>"`,
    '"https://github.com/kariazep/turkiye-atlas/releases"',
    '"https://github.com/kariazep/turkiye-atlas/releases/download/v1/atlas.apk"',
    '"https://github.com/baska/depo/releases/latest"',
    '"https://api.github.com/repos/kariazep/turkiye-atlas/releases/latest"',
    '"http://github.com/kariazep/turkiye-atlas/releases/latest"',
  ])('devamı olan ya da benzeyen adres ihlaldir: %s', (js) => {
    expect(found(js)).toHaveLength(1);
    expect(violations(checkSourceFile('src/a.ts', js))).toHaveLength(1);
  });

  it('dizgi bilgisi olmadan geçmez', () => {
    expect(allowedUrlReason(LATEST)).toBeNull();
  });
});

describe('harita dosyasına yazılan adresler', () => {
  const GPX = 'http://www.topografix.com/GPX/1/1';
  const ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/';
  const found = (js) => violations(checkBuiltFile('dist/assets/a.js', js).findings).map((item) => item.value);

  it.each([GPX, ODBL])('tek başına bir dizgiyken gerekçesiyle geçer: %s', (url) => {
    for (const quote of ['"', "'", '`']) {
      const { findings } = checkBuiltFile('dist/assets/a.js', `const n=${quote}${url}${quote};`);
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({ value: url, violation: false, reason: expect.stringMatching(/harita dosyasına/) });
    }
    expect(violations(checkSourceFile('src/lib/export/gpx.ts', `const URL = '${url}';`))).toEqual([]);
  });

  it.each([
    `"${GPX}/gpx.xsd"`,
    `"${GPX}?a=1"`,
    `"${GPX}0"`,
    `"${GPX}.kotu.com/"`,
    `"${GPX} "`,
    `\`${GPX}/\${n}\``,
    `\`${GPX}\${n}\``,
    `\`<gpx xmlns=${GPX}>\``,
    `"xmlns=${GPX}"`,
    '"http://www.topografix.com/GPX/1/0"',
    '"http://www.topografix.com/"',
    '"https://www.topografix.com/GPX/1/1"',
    '"http://www.topografix.com.kotu.com/GPX/1/1"',
    `"${ODBL}index.html"`,
    `"${ODBL}?d="+d`,
    `"${ODBL}#a"`,
    `\`${ODBL}\${n}\``,
    `\`<license>${ODBL}</license>\``,
    '"https://opendatacommons.org/licenses/odbl/"',
    '"https://opendatacommons.org/licenses/by/1-0/"',
    '"https://opendatacommons.org/"',
  ])('devamı olan, etiketle aynı dizgide yazılan ya da benzeyen adres ihlaldir: %s', (js) => {
    expect(found(js)).toHaveLength(1);
  });

  it('dizgi bilgisi olmadan (CSS, düz metin) geçmez', () => {
    expect(allowedUrlReason(GPX)).toBeNull();
    expect(allowedUrlReason(ODBL)).toBeNull();
  });
});

describe('Excel dosyasına yazılan ad alanları', () => {
  const ROOT = 'http://schemas.openxmlformats.org/';
  const RELATIONS = `${ROOT}officeDocument/2006/relationships`;
  const found = (js) => violations(checkBuiltFile('dist/assets/a.js', js).findings).map((item) => item.value);

  it.each([
    `${ROOT}spreadsheetml/2006/main`,
    `${ROOT}package/2006/content-types`,
    `${ROOT}package/2006/relationships`,
    RELATIONS,
    ...['officeDocument', 'worksheet', 'styles', 'sharedStrings'].map((type) => `${RELATIONS}/${type}`),
  ])('tek başına bir dizgiyken gerekçesiyle geçer: %s', (url) => {
    for (const quote of ['"', "'", '`']) {
      const { findings } = checkBuiltFile('dist/assets/a.js', `const n=${quote}${url}${quote};`);
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({ value: url, violation: false, reason: expect.stringMatching(/Excel dosyasına/) });
    }
    expect(violations(checkSourceFile('src/lib/export/xlsx.ts', `const URL = '${url}';`))).toEqual([]);
    expect(allowedUrlReason(url)).toBeNull();
  });

  it.each([
    `"${ROOT}"`,
    `"${ROOT}spreadsheetml/2006/"`,
    `"${ROOT}spreadsheetml/2006/main/"`,
    `"${ROOT}spreadsheetml/2006/main?a=1"`,
    `"${ROOT}drawingml/2006/main"`,
    `"${RELATIONS}/"`,
    `"${RELATIONS}/hyperlink"`,
    `"${RELATIONS}/styles.kotu.com"`,
    `\`${RELATIONS}/\${t}\``,
    `"xmlns=${ROOT}spreadsheetml/2006/main"`,
    '"https://schemas.openxmlformats.org/spreadsheetml/2006/main"',
    '"http://schemas.openxmlformats.org.kotu.com/spreadsheetml/2006/main"',
  ])('başka yol, etiketle aynı dizgi ya da benzeyen adres ihlaldir: %s', (js) => {
    expect(found(js)).toHaveLength(1);
  });
});

describe('protokolsüz ve büyük harfli adresler', () => {
  const found = (js, name = 'dist/assets/a.js') => violations(checkBuiltFile(name, js).findings).map((item) => item.value);

  it.each(['"', "'", '`'])('%s ile açılan dizgide ihlaldir', (quote) => {
    for (const url of ['//kotu.com/a.png', 'HTTPS://kotu.com/a', 'Http://kotu.com/a']) {
      expect(found(`a=${quote}${url}${quote}`)).toEqual([url]);
    }
  });

  it('parçalı kurulan protokolsüz adres ihlaldir', () => {
    expect(found('i.src="//"+h')).toEqual(['//']);
    expect(found('i.src=`//${h}/a.png`')).toEqual(['//$']);
  });

  it('büyük harfli yazım izin listesine uymaz', () => {
    expect(found('"HTTP://www.w3.org/2000/svg"')).toEqual(['HTTP://www.w3.org/2000/svg']);
  });

  it('yorum satırı ve dizgi ortasındaki // sayılmaz', () => {
    expect(found('// yorum\na=1;//# sourceMappingURL=a.js.map\nb="a//b";c="kesir // bölü"')).toEqual([]);
  });

  it('uygulama kodunda da ihlaldir', () => {
    expect(violations(checkSourceFile('src/a.ts', "const a = '//kotu.com/a.png'; // yorum"))).toHaveLength(1);
  });
});

describe('başka uygulamayı açan adresler', () => {
  const found = (js, name = 'dist/assets/a.js') => violations(checkBuiltFile(name, js).findings).map((item) => [item.kind, item.value]);

  it('kurucunun ürettiği geo: biçimi gerekçeyle geçer', () => {
    for (const js of [
      'return`geo:${r}?q=${r}(${n})`',
      'return`geo:${r}?q=${r}(${Kt(n)})`',
      'return `geo:${point}?q=${point}(${encodeLabel(name)})`;',
    ]) {
      const { findings } = checkBuiltFile('dist/assets/a.js', js);
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({ kind: 'scheme', value: 'geo:', violation: false });
      expect(findings[0].reason).toMatch(/Başka harita uygulamasında aç/);
      expect(violations(checkSourceFile('src/lib/maps.ts', js))).toEqual([]);
    }
  });

  it.each([
    '`geo:${a}?q=${b}(${n})`',
    '`geo:${r}?q=${r}`',
    '`geo:${r}?q=${r}(${n})&z=${z}`',
    '`geo:${r}?q=${r}(${n})${x}`',
    '`geo:0,0?q=${n}`',
    '"geo:"+r',
    '"geo:38.7,39.2"',
    '"GEO:38.7,39.2"',
  ])('başka biçimde geo: ihlaldir: %s', (js) => {
    expect(found(js)).toHaveLength(1);
  });

  it.each([
    ['"intent://harita#Intent;end"', 'intent:'],
    ['`intent:${x}`', 'intent:'],
    ["'market://details?id=x'", 'market:'],
    ['"market:"+x', 'market:'],
    ['"tel:+904240000000"', 'tel:'],
    ['"mailto:a@ornek.test"', 'mailto:'],
    ['`sms:${n}`', 'sms:'],
    ['"google.navigation:q=1,2"', 'google.navigation:'],
    ['"waze://?ll=1,2"', 'waze:'],
    ['"yandexmaps://maps"', 'yandexmaps:'],
    ['"maps:?q=1"', 'maps:'],
    ['"whatsapp:send?text=1"', 'whatsapp:'],
    ['`viber:chat?number=${n}`', 'viber:'],
    ['" tel:112"', 'tel:'],
    ['JSON.parse("{\\"url\\":\\"tel:112\\"}")', 'tel:'],
  ])('başka şema ihlaldir: %s', (js, scheme) => {
    expect(found(js)).toEqual([['scheme', scheme]]);
    expect(violations(checkSourceFile('src/a.ts', js)).map((item) => item.value)).toEqual([scheme]);
  });

  const WIDGET = 'tr.kisisel.turkiyeatlasi://widget/';

  it('widget öneki tek başına bir dizgiyken gerekçesiyle geçer', () => {
    for (const quote of ['"', "'", '`']) {
      const js = `const p=${quote}${WIDGET}${quote};`;
      const { findings } = checkBuiltFile('dist/assets/a.js', js);
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({ kind: 'scheme', value: 'tr.kisisel.turkiyeatlasi:', violation: false });
      expect(findings[0].reason).toMatch(/widget/);
      expect(violations(checkSourceFile('src/lib/widget/openFromWidget.ts', js))).toEqual([]);
    }
  });

  it.each([
    `"${WIDGET}harita"`,
    `"${WIDGET}ayarlar"`,
    `"${WIDGET}?x=1"`,
    `"${WIDGET}#x"`,
    `"${WIDGET} "`,
    `" ${WIDGET}"`,
    `\`${WIDGET}\${x}\``,
    `"${WIDGET}`,
    '"tr.kisisel.turkiyeatlasi://widget"',
    '"tr.kisisel.turkiyeatlasi://widgets/"',
    '"tr.kisisel.turkiyeatlasi://baska/"',
    '"tr.kisisel.turkiyeatlasi://"+x',
    '"TR.kisisel.turkiyeatlasi://widget/"',
    '"tr.kisisel.baska://widget/"',
    '"kotu://widget/"',
  ])('başka yol, başka şema ya da dizgide önekten başka bir şey ihlaldir: %s', (js) => {
    expect(found(js)).toHaveLength(1);
    expect(violations(checkSourceFile('src/a.ts', js))).toHaveLength(1);
  });

  it('önekin sonuna eklenen web adresi hem şema hem adres olarak ihlaldir', () => {
    expect(found(`"${WIDGET}https://kotu.example/a"`)).toEqual([
      ['url', 'https://kotu.example/a'],
      ['scheme', 'tr.kisisel.turkiyeatlasi:'],
    ]);
    expect(found(`"${WIDGET}"+"https://kotu.example/a"`)).toEqual([['url', 'https://kotu.example/a']]);
  });

  it('HTML bağlantısında da ihlaldir', () => {
    expect(found('<a href="tel:112">', 'dist/index.html')).toEqual([['scheme', 'tel:']]);
  });

  it('http adresi, nesne anahtarı, sınıf adı ve düz metin sayılmaz', () => {
    const js =
      'a={tel:!0,geo:1};b="active:bg-paper-alt";c=`yer:${r.id}`;d="Tel: 0424";e="data:image/svg+xml,x";f="xlink:href";g="http://www.w3.org/2000/svg"';
    expect(findAppSchemes(js)).toEqual([]);
    expect(found(js)).toEqual([]);
  });
});

describe('findNetworkApis', () => {
  it('altı ağ API\'sini bulur', () => {
    const text =
      'fetch(u);new XMLHttpRequest;new WebSocket(u);navigator.sendBeacon(u,d);new EventSource(u);new RTCPeerConnection(c);window.fetch (u)';
    expect(findNetworkApis(text).map((hit) => hit.api)).toEqual([
      'fetch(',
      'XMLHttpRequest',
      'WebSocket',
      'navigator.sendBeacon',
      'EventSource',
      'RTCPeerConnection',
      'fetch(',
    ]);
  });

  it('başka adların parçası olan geçişleri saymaz', () => {
    const text = 'prefetch(x);webFetchExtra;myWebSocketish;fetcher(x);XMLHttpRequestUpload2';
    expect(findNetworkApis(text)).toEqual([]);
  });

  it('küçültülmüş koddaki sendBeacon\'ı ön eki başka bir ada bağlansa da bulur', () => {
    expect(findNetworkApis('n.sendBeacon(u,d)').map((hit) => hit.api)).toEqual(['navigator.sendBeacon']);
  });
});

describe('allowedApiReason', () => {
  it('işaretçisi yakınında olan fetch( geçişi gerekçeyle geçer', () => {
    const text = 'request(e){let n=ae(e.params,e.shouldEncodeUrlParams),i=await fetch(r,t)}';
    const [hit] = findNetworkApis(text);
    expect(allowedApiReason(text, hit)).toMatch(/CapacitorHttp/);
  });

  it('dosya indirme işaretçisi de tanınır', () => {
    const text = 'this.downloadFile=async t=>{let n=e(t),r=await fetch(t.url,n)}';
    const [hit] = findNetworkApis(text);
    expect(allowedApiReason(text, hit)).toMatch(/filesystem/);
  });

  it('işaretçi uzaktaysa ya da hiç yoksa geçmez', () => {
    const far = `shouldEncodeUrlParams${' '.repeat(1000)}fetch(u)`;
    expect(allowedApiReason(far, findNetworkApis(far)[0])).toBeNull();
    const none = 'function send(){return fetch("https://example.com")}';
    expect(allowedApiReason(none, findNetworkApis(none)[0])).toBeNull();
  });

  it('başka bir API için işaretçi geçerli değildir', () => {
    const text = 'shouldEncodeUrlParams;new WebSocket(u)';
    expect(allowedApiReason(text, findNetworkApis(text)[0])).toBeNull();
  });
});

describe('CSS', () => {
  it('yorumları atar', () => {
    expect(stripCssComments('/*! lib | https://lib.example */a{color:red}/* x */')).toBe('a{color:red}');
  });

  it('yerel ve uzak url() değerlerini ayırır', () => {
    const css =
      "@font-face{src:url(./inter.woff2) format('woff2')}a{background:url('https://cdn.example/x.png')}" +
      'b{background:url("//cdn.example/y.png")}c{background:url(data:image/svg+xml;base64,AA==)}/* url(http://yorum) */';
    expect(findCssUrls(css)).toEqual([
      { value: './inter.woff2', remote: false },
      { value: 'https://cdn.example/x.png', remote: true },
      { value: '//cdn.example/y.png', remote: true },
      { value: 'data:image/svg+xml;base64,AA==', remote: false },
    ]);
  });
});

describe('findHtmlRefs', () => {
  it('göreli bağlantılar yerel, http ve // ile başlayanlar uzaktır', () => {
    const html = '<script src="./assets/a.js"></script><link href="https://fonts.example/a.css"><img src=\'//x.example/i.png\'>';
    expect(findHtmlRefs(html)).toEqual([
      { attribute: 'src', value: './assets/a.js', remote: false },
      { attribute: 'href', value: 'https://fonts.example/a.css', remote: true },
      { attribute: 'src', value: '//x.example/i.png', remote: true },
    ]);
  });
});

describe('checkBuiltFile', () => {
  it('izinli adres ve izinli API ihlal sayılmaz', () => {
    const js =
      'const ns="http://www.w3.org/2000/svg";const m="https://www.google.com/maps/dir/?api=1&destination=";' +
      'this.downloadFile=async t=>{await fetch(t.url)}';
    const { findings } = checkBuiltFile('dist/assets/a.js', js);
    expect(findings).toHaveLength(3);
    expect(violations(findings)).toEqual([]);
  });

  it('izinsiz adres ve izinsiz ağ çağrısı ihlaldir', () => {
    const js = 'fetch("https://api.example.com/v1/track");new WebSocket("wss://x")';
    const found = violations(checkBuiltFile('dist/assets/a.js', js).findings);
    expect(found.map((item) => [item.kind, item.value])).toEqual([
      ['url', 'https://api.example.com/v1/track'],
      ['api', 'fetch('],
      ['api', 'WebSocket'],
    ]);
    expect(found[1].context).toContain('api.example.com');
  });

  it('CSS: yorumdaki adres geçer, uzak url() ihlaldir; CSS\'te ağ API\'si aranmaz', () => {
    const css = '/*! tailwindcss | https://tailwindcss.com */@font-face{src:url(https://fonts.example/a.woff2)}';
    const result = checkBuiltFile('dist/assets/a.css', css);
    expect(violations(result.findings).map((item) => item.kind)).toEqual(['url', 'css-url']);
    expect(result.cssUrls).toEqual([{ value: 'https://fonts.example/a.woff2', remote: true }]);
  });

  it('HTML: uzak betik ihlaldir', () => {
    const html = '<script type="module" src="https://cdn.example/app.js"></script>';
    expect(violations(checkBuiltFile('dist/index.html', html).findings).map((item) => item.kind)).toEqual(['url', 'html-ref']);
  });

  it('taranmayan dosya türü boş sonuç verir', () => {
    expect(checkBuiltFile('dist/assets/a.woff2', 'https://x.example fetch(')).toEqual({ findings: [], cssUrls: [] });
  });
});

describe('veri bağlantıları', () => {
  const NTV = 'https://www.ntv.com.tr/';
  const ENCODED = 'https://www.eeas.europa.eu/delegations/t%C3%BCrkiye_tr';
  const PAREN = 'https://tr.wikipedia.org/wiki/Kale_(Harput)';
  const links = collectDataLinks({ sources: [{ name: 'NTV', url: NTV }, { name: 'Adressiz' }, { name: 'AB', url: ENCODED }] }, [
    { places: [{ links: [{ label: 'Kale', url: PAREN }] }, {}], foods: [], venues: [], buys: [{ links: [{ url: 'https://buy.example/a' }] }] },
    { places: [], foods: [{ links: [{ url: 'https://food.example' }] }], venues: [{ links: [{ url: 'https://venue.example/?a=1' }] }] },
  ]);
  const found = (js, name = 'dist/assets/a.js') => violations(checkBuiltFile(name, js, links).findings).map((item) => item.value);

  it('kütükteki adresleri ve bütün bölümlerin links adreslerini toplar', () => {
    expect([...links].sort()).toEqual(
      [NTV, ENCODED, PAREN, 'https://buy.example/a', 'https://food.example', 'https://venue.example/?a=1'].sort(),
    );
  });

  it('listedeki adres, dizginin tamamıysa gerekçeyle geçer', () => {
    const js = `a={url:"${NTV}"};b=\`${ENCODED}\`;c='${PAREN}';d=JSON.parse("{\\"url\\":\\"${NTV}\\"}")`;
    const { findings } = checkBuiltFile('dist/assets/a.js', js, links);
    expect(findings).toHaveLength(4);
    expect(violations(findings)).toEqual([]);
    expect(findings[0].reason).toMatch(/dokununca sistem tarayıcısında/);
  });

  it('listede olmayan adres ihlaldir; liste verilmezse hiçbiri geçmez', () => {
    expect(found('"https://www.baska.example/"')).toEqual(['https://www.baska.example/']);
    expect(violations(checkBuiltFile('dist/assets/a.js', `"${NTV}"`).findings)).toHaveLength(1);
  });

  it.each([
    'https://www.ntv.com.tr/.kotu.com',
    'https://www.ntv.com.tr/x',
    'https://www.ntv.com.tr/?q=1',
    'https://www.ntv.com.tr/(x)',
    'https://www.ntv.com.tr/ x',
    "https://www.ntv.com.tr/'x",
    'https://www.ntv.com.tr/${x}',
    'https://www.ntv.com.tr',
    'http://www.ntv.com.tr/',
    'https://food.example.kotu.com',
    'https://www.eeas.europa.eu/delegations/türkiye_tr',
    'https://tr.wikipedia.org/wiki/Kale_(Baska)',
  ])('listedeki adresin uzatılmış ya da farklı yazılmış hâli ihlaldir: %s', (url) => {
    expect(found(`a="${url}"`)).toHaveLength(1);
  });

  it('dizge dışında ya da JS olmayan dosyada geçen adres ihlaldir', () => {
    expect(found(`x ${NTV} y`)).toEqual([NTV]);
    expect(found(`<a href="${NTV}">`, 'dist/index.html')).toEqual([NTV, NTV]);
    expect(found(`a{background:url("${NTV}")}`, 'dist/assets/a.css')).toEqual([NTV, NTV]);
  });

  it('ağ API\'si kuralı değişmez: listedeki adrese fetch ihlaldir', () => {
    expect(found(`fetch("${NTV}")`)).toEqual(['fetch(']);
  });
});

describe('checkSourceFile', () => {
  it('uygulama kodunda her ağ API\'si ve yasaklı eklenti adı ihlaldir', () => {
    const ts = "import { CapacitorHttp } from '@capacitor/core';\nawait fetch(url);\nFilesystem.downloadFile({ url });";
    expect(violations(checkSourceFile('src/a.ts', ts)).map((item) => item.value)).toEqual([
      'fetch(',
      'CapacitorHttp',
      'downloadFile',
    ]);
  });

  it('Haritalar adresi geçer', () => {
    const ts = "const BASE = 'https://www.google.com/maps/search/?api=1&query=';";
    const findings = checkSourceFile('src/lib/maps.ts', ts);
    expect(findings).toHaveLength(1);
    expect(violations(findings)).toEqual([]);
  });
});

describe('yardımcılar', () => {
  it('fileKind uzantıdan türü verir', () => {
    expect(fileKind('a/b.js')).toBe('js');
    expect(fileKind('a/b.mjs')).toBe('js');
    expect(fileKind('a/b.CSS')).toBe('css');
    expect(fileKind('index.html')).toBe('html');
    expect(fileKind('a.woff2')).toBeNull();
  });

  it('isScannedSourceFile testleri dışarıda bırakır', () => {
    expect(isScannedSourceFile('src/lib/maps.ts')).toBe(true);
    expect(isScannedSourceFile('src/screens/MapScreen.tsx')).toBe(true);
    expect(isScannedSourceFile('src/lib/maps.test.ts')).toBe(false);
    expect(isScannedSourceFile('src/screens/map.test.tsx')).toBe(false);
    expect(isScannedSourceFile('src/data/provinces.json')).toBe(false);
  });

  it('contextAround tek satırlık kısa bağlam verir', () => {
    expect(contextAround('abc\n\ndef', 4, 2)).toBe('…c d…');
    expect(contextAround('kısa', 0, 60)).toBe('kısa');
  });
});
