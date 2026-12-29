// En düşük WebView sürümü: Capacitor ayarı, derleme hedefi, index.html'deki denetim betiği ve betiğin yönlendirdiği
// sayfa birbirini tutar. Derlenen sayfaların içerik güvenlik politikası (CSP) da burada: derleme bir kez yapılsın.
// Sınananlar gerçek derlemenin çıktısıdır (diske yazılmaz).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { Linter } from 'eslint';
import { build, createServer, resolveConfig } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';
import capacitorConfig, { MIN_WEBVIEW_VERSION, UPDATE_PAGE } from '../capacitor.config.ts';
import { buildUpdatePagePolicy } from '../src/lib/csp.ts';
import { buildUpdatePage, buildUpdatePageStyle, buildVersionGuard } from '../src/lib/updatePage.ts';
import { strings } from '../src/strings.ts';
import { checkBuiltFile, findHtmlRefs, findUrls } from './lib/offline-check.mjs';

const themeCss = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8');

// Tarayıcı özeti, satır sonlarını LF'ye indirerek okuduğu metinden alır.
const sha256 = (text) => createHash('sha256').update(text.replace(/\r\n?/g, '\n'), 'utf8').digest('base64');
const updatePolicy = buildUpdatePagePolicy(sha256(buildUpdatePageStyle(themeCss)));

const files = new Map();
beforeAll(async () => {
  // Vitest NODE_ENV'i "test" yapar; derleme "npm run build" ile aynı kipte olsun.
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const result = await build({ logLevel: 'silent', build: { write: false } });
    for (const item of [result].flat().flatMap((bundle) => bundle.output)) {
      files.set(item.fileName, item.type === 'asset' ? String(item.source) : item.code);
    }
  } finally {
    process.env.NODE_ENV = nodeEnv;
  }
}, 120_000);

describe('en düşük WebView sürümü', () => {
  // Sayıyı değiştirmek hangi telefonlarda uygulamanın açılacağını değiştirir: bilerek yapılır.
  it("111'dir ve Capacitor ayarındaki sayıdır", () => {
    expect(MIN_WEBVIEW_VERSION).toBe(111);
    expect(capacitorConfig.android.minWebViewVersion).toBe(MIN_WEBVIEW_VERSION);
  });

  // Capacitor sürümü WebView paketinin adından okur; bazı telefonlarda bu ad Chromium sürümü değildir ve errorPath
  // tanımlıyken güncel telefon her açılışta hata sayfasında kalır (ionic-team/capacitor, hata kaydı 8811).
  it('server.errorPath tanımlı değildir', () => {
    expect(capacitorConfig.server?.errorPath).toBeUndefined();
  });

  // Capacitor bu iki ayarı WebView'in tarayıcı kimliğine yazar (Bridge.java); denetim betiği sürümü kimlikten okur,
  // eklenen bir "Chrome/60" bütün telefonları kilitlerdi. Android'de kökten ve "android" altından okunurlar
  // (CapConfig.java); "android" altındaki kökü ezer.
  it('tarayıcı kimliğini değiştiren ayar yoktur', () => {
    for (const config of [capacitorConfig, capacitorConfig.android]) {
      expect(config.overrideUserAgent).toBeUndefined();
      expect(config.appendUserAgent).toBeUndefined();
    }
  });

  it('derlemenin çözümlenmiş JS ve CSS hedefi bu sürümdür', async () => {
    const resolved = await resolveConfig({ logLevel: 'silent' }, 'build', 'production');
    const target = `chrome${MIN_WEBVIEW_VERSION}`;
    expect(resolved.build.target).toBe(target);
    expect(resolved.build.cssTarget).toBe(target);
    expect(resolved.environments.client.build.target).toBe(target);
    expect(resolved.environments.client.build.cssTarget).toBe(target);
    expect(resolved.css.lightningcss?.targets).toBeUndefined();
  });
});

describe("index.html'deki sürüm denetimi", () => {
  const html = () => files.get('index.html');
  const guard = () => /<script>([\s\S]*?)<\/script>/.exec(html())[1];

  // Betiği sahte tarayıcı nesneleriyle çalıştırır; yaptıklarını sırasıyla döndürür.
  function run(navigator) {
    const calls = [];
    const window = { stop: () => calls.push('stop') };
    const location = { replace: (page) => calls.push(`replace ${page}`) };
    new Function('navigator', 'location', 'window', guard())(navigator, location, window);
    return calls;
  }
  const webView = (chrome) => ({
    userAgent: `Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 ${chrome} Mobile Safari/537.36`,
  });

  it('modül betiğinden önce gelir, ayardaki sayıyı ve sayfayı taşır', () => {
    expect(guard().trim()).toBe(buildVersionGuard(MIN_WEBVIEW_VERSION, UPDATE_PAGE));
    expect(guard()).toContain(`< ${MIN_WEBVIEW_VERSION})`);
    expect(guard()).toContain(JSON.stringify(UPDATE_PAGE));
    // Yönlendirme uygulamanın içinde kalır: şemasız, yolsuz bir dosya adı.
    expect(UPDATE_PAGE).toMatch(/^[a-z-]+\.html$/);
    const module = html().indexOf('<script type="module"');
    expect(module).toBeGreaterThan(-1);
    expect(html().indexOf('<script>')).toBeLessThan(module);
    // Başa eklenen betik karakter kümesi bildirimini ilk 1024 baytın dışına itmez.
    expect(Buffer.byteLength(html().slice(0, html().indexOf('<meta charset="UTF-8" />')))).toBeLessThan(900);
  });

  it('satır içi tek betik odur; öteki betikler uygulamanın içindeki dosyalardır', () => {
    const scripts = [...html().matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(html().match(/<script\b/gi)).toHaveLength(scripts.length);
    const inline = scripts.filter(([, attributes]) => !/\ssrc=/i.test(attributes));
    expect(inline.map(([, , code]) => code.trim())).toEqual([buildVersionGuard(MIN_WEBVIEW_VERSION, UPDATE_PAGE)]);
    for (const [, attributes] of scripts.filter((script) => !inline.includes(script))) {
      expect(/\ssrc="([^"]*)"/i.exec(attributes)?.[1]).toMatch(/^\.\/assets\/[\w.-]+\.js$/);
    }
  });

  it('klasik ES5 betiğidir', () => {
    const config = { languageOptions: { ecmaVersion: 5, sourceType: 'script' } };
    expect(new Linter().verify(guard(), config)).toEqual([]);
  });

  it('eski sürümde önce yüklemeyi durdurur, sonra sayfaya gider', () => {
    for (const version of ['60.0.3112.107', '110.0.5481.154', '99.0.0.0']) {
      expect(run(webView(`Chrome/${version}`)), version).toEqual(['stop', `replace ${UPDATE_PAGE}`]);
    }
  });

  it.each([
    ['eşikteki sürüm', webView('Chrome/111.0.0.0')],
    ['güncel sürüm', webView('Chrome/159.0.0.0')],
    ['Chrome/ yok', { userAgent: 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36' }],
    ['boş kimlik', { userAgent: '' }],
    ['kimlik tanımsız', {}],
    ['sayı yerine harf', webView('Chrome/abc')],
    [
      'kimlik okunurken hata',
      {
        get userAgent() {
          throw new Error('yok');
        },
      },
    ],
    ['navigator yok', undefined],
  ])('emin değilse engellemez: %s', (_name, navigator) => {
    expect(run(navigator)).toEqual([]);
  });
});

describe("eski WebView'de açılan sayfa", () => {
  const page = () => files.get(UPDATE_PAGE);

  it('derlemenin dist köküne yazdığı dosyadır', () => {
    expect(page()).toBe(buildUpdatePage(themeCss, updatePolicy));
  });

  it('betik, olay özniteliği, form, dış adres, dış kaynak ve ağ çağrısı içermez', () => {
    // Tek http-equiv politikadır; taramadan yalnızca o satır düşülür (özetinde "//" geçebilir).
    const meta = `<meta http-equiv="Content-Security-Policy" content="${updatePolicy}">\n`;
    expect(page().split(meta)).toHaveLength(2);
    expect(page().replace(meta, '')).not.toMatch(
      /<script|[\s/"']on[a-z]+\s*=|javascript:|<form|action\s*=|https?:|\/\/|<link|<img|<iframe|<object|<embed|@import|url\(|http-equiv/i,
    );
    expect(findUrls(page())).toEqual([]);
    expect(findHtmlRefs(page())).toEqual([]);
    expect(checkBuiltFile(UPDATE_PAGE, page()).findings).toEqual([]);
  });

  it('Türkçedir; karakter kümesi, viewport, main ve tek h1 taşır', () => {
    expect(page()).toContain('<html lang="tr">');
    expect(page()).toContain('<meta charset="utf-8">');
    expect(page()).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(page()).toContain('<main>');
    expect(page().match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it("görünen metin yalnızca strings.ts'teki cümlelerdir", () => {
    const { title, reason, which, newerAndroid, olderAndroid, how, records, help } = strings.webViewUpdate;
    const body = page().split('<body>')[1];
    const visible = body.split(/<[^>]+>/).map((part) => part.trim()).filter((part) => part !== '');
    expect(visible).toEqual([title, reason, which, newerAndroid, olderAndroid, how, records, help]);
    expect(page()).toContain(`<title>${title}</title>`);
  });

  // Uygulama silinince kayıtlar da silinir: sayfa bunu uyarır, silmeye götürecek bir şey önermez.
  // Sayfayı gören uygulamayı açamaz, Ayarlar'daki bağlantıya ulaşamaz: nereye bildireceği sözle yazar.
  it('silmeme uyarısı ve nereye bildirileceği vardır; kaldırmayı ya da yeniden kurmayı önermez', () => {
    expect(page()).toContain('uygulamayı silme, kayıtların da silinir; uygulamayı indirdiğin sayfadan durumu bildir.');
    expect(page()).not.toMatch(/(yeniden|tekrar|baştan)\s+(kur|yükle|indir)|silip|kaldır/i);
  });

  // Aynı sözlerle elle yazılmış bir cümle de yakalansın.
  it('her cümle verilen metinden gelir', () => {
    const marked = Object.fromEntries(Object.keys(strings.webViewUpdate).map((key) => [key, `[${key}] <&>`]));
    const visible = buildUpdatePage(themeCss, updatePolicy, marked)
      .split('<body>')[1]
      .split(/<[^>]+>/)
      .map((part) => part.trim())
      .filter((part) => part !== '');
    expect(visible).toEqual(Object.keys(strings.webViewUpdate).map((key) => `[${key}] &lt;&amp;&gt;`));
  });

  it("renkleri theme.css'in açık ve koyu zemin ve mürekkep renkleridir", () => {
    const values = (name) => [...themeCss.matchAll(new RegExp(`--color-${name}: (#[0-9a-f]{6});`, 'g'))].map((match) => match[1]);
    // theme.css'teki takım sırası: açık, yüksek karşıtlık, koyu.
    const [lightPaper, , darkPaper] = values('paper');
    const [lightInk, , darkInk] = values('ink');
    const [light, dark] = page().split('@media (prefers-color-scheme: dark)');
    expect(light.match(/#[0-9a-f]{3,8}\b/gi)).toEqual([lightPaper, lightInk]);
    expect(dark.match(/#[0-9a-f]{3,8}\b/gi)).toEqual([darkPaper, darkInk]);
    expect(page()).not.toMatch(/\b(rgb|hsl)a?\(/);
  });

  it('ölçü ve yazı tipi theme.css değişince değişir', () => {
    const changed = buildUpdatePage(
      themeCss.replace('--spacing-margin: 24px;', '--spacing-margin: 31px;').replace('--font-serif: "Source', '--font-serif: "Deneme'),
      updatePolicy,
    );
    expect(changed).toContain('padding: 31px;');
    expect(changed).toContain('font-family: "Deneme Serif 4 Variable", Georgia, serif;');
    expect(changed).not.toContain('var(--');
  });
});

describe('içerik güvenlik politikası', () => {
  const CSP_META = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g;
  const html = (name) => files.get(name);
  const policies = (name) => [...html(name).matchAll(CSP_META)].map(([, content]) => content.replaceAll('&#39;', "'"));
  // Yönergeler tarayıcının ayırdığı gibi: ";" ile bölünür, ilk sözcük addır, aynı adın ilki geçer.
  function directives(name) {
    const found = new Map();
    for (const part of policies(name)[0].split(';')) {
      const [directive, ...sources] = part.trim().split(/\s+/);
      if (directive && !found.has(directive)) found.set(directive, sources);
    }
    return Object.fromEntries(found);
  }
  const elements = (name, tag) =>
    [...html(name).matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, 'gi'))].map(([, attributes, content]) => ({
      attributes,
      content,
    }));
  const inlineScripts = () => elements('index.html', 'script').filter(({ attributes }) => !/\ssrc=/i.test(attributes));
  const PAGES = ['index.html', UPDATE_PAGE];

  it.each(PAGES)('%s: tek politika vardır; her betik, stil ve bağlantıdan önce durur', (name) => {
    expect(policies(name)).toHaveLength(1);
    const meta = html(name).search(CSP_META);
    expect(meta).toBeGreaterThan(html(name).indexOf('<head>'));
    expect(meta).toBeLessThan(html(name).search(/<(script|style|link|img|base)\b/i));
  });

  it('uygulama sayfasında yönergeler tam olarak bunlardır', () => {
    expect(directives('index.html')).toEqual({
      'default-src': ["'none'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
      'script-src': ["'self'", `'sha256-${sha256(inlineScripts()[0].content)}'`],
      'style-src': ["'self'"],
      'img-src': ["'self'", 'blob:'],
      'font-src': ["'self'"],
      'connect-src': ["'none'"],
      'object-src': ["'none'"],
    });
  });

  it('eski WebView sayfasında yönergeler daha dardır; tek izin kendi stilinin özetidir', () => {
    const styles = elements(UPDATE_PAGE, 'style');
    expect(styles).toHaveLength(1);
    expect(directives(UPDATE_PAGE)).toEqual({
      'default-src': ["'none'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
      'style-src': [`'sha256-${sha256(styles[0].content)}'`],
    });
  });

  it.each(PAGES)('%s: kapılar kapalıdır; betik ve stil için gevşek kaynak yoktur', (name) => {
    const policy = directives(name);
    // default-src'tan devralan yönergeler yazılmamışsa onun değeri geçerlidir.
    const effective = (directive) => policy[directive] ?? policy['default-src'];
    expect(policy['default-src']).toEqual(["'none'"]);
    expect(policy['base-uri']).toEqual(["'none'"]);
    expect(effective('connect-src')).toEqual(["'none'"]);
    expect(effective('object-src')).toEqual(["'none'"]);
    for (const directive of ['script-src', 'style-src']) {
      for (const source of ["'unsafe-inline'", "'unsafe-eval'", "'unsafe-hashes'", '*', 'data:', 'blob:', 'http:', 'https:']) {
        expect(effective(directive), `${directive} ${source}`).not.toContain(source);
      }
    }
    for (const sources of Object.values(policy)) {
      for (const source of ['*', 'http:', 'https:']) expect(sources).not.toContain(source);
    }
    // Meta etiketinde tarayıcının yok saydığı yönergeler.
    for (const directive of ['frame-ancestors', 'report-uri', 'sandbox']) expect(policy).not.toHaveProperty(directive);
  });

  // Politikanın engelleyeceği bir şey sayfaya yazılmışsa sessizce çalışmaz: burada görünsün.
  it.each(PAGES)('%s: politikanın izin vermediği bir öğe taşımaz', (name) => {
    const tags = html(name)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, '$1$3');
    expect(tags).not.toMatch(/<[^>]*\s(style|on[a-z]+)\s*=/i);
    expect(tags).not.toMatch(/<(base|iframe|frame|object|embed|form|audio|video)\b|javascript:/i);
    for (const { value } of findHtmlRefs(tags)) expect(value).toMatch(/^\.\/assets\/[\w.-]+$/);
  });

  it('uygulama sayfasında stil öğesi yoktur; satır içi tek betiğin özeti politikadadır', () => {
    expect(html('index.html')).not.toMatch(/<style\b/i);
    expect(inlineScripts()).toHaveLength(1);
    expect(directives('index.html')['script-src']).toContain(`'sha256-${sha256(inlineScripts()[0].content)}'`);
  });

  // Konum eklentisinin kendi düğmesine eklediği stili style-src engeller (src/lib/csp.ts). Düğme kullanılmadığı sürece
  // zararsızdır. Bu test kırılırsa düğme kullanılmaya başlanmış demektir: politika yeniden değerlendirilmeli.
  it('uygulama kodu eklentinin konum düğmesini kullanmaz', () => {
    const root = new URL('../src/', import.meta.url);
    const sources = readdirSync(root, { recursive: true }).filter((name) => /\.(tsx?|css)$/.test(name) && !/\.test\./.test(name));
    expect(sources.length).toBeGreaterThan(0);
    const users = sources.filter((name) => {
      const code = readFileSync(new URL(name.replaceAll('\\', '/'), root), 'utf8').replace(/^\s*\/\/.*$/gm, '');
      return code.includes('os-location-button');
    });
    expect(users).toEqual([]);
  });

  // Geliştirme sunucusu satır içi betik ve WebSocket ister.
  it('geliştirme sunucusunun sayfasında politika yoktur', async () => {
    const server = await createServer({
      logLevel: 'silent',
      appType: 'custom',
      server: { middlewareMode: true, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    try {
      const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
      const served = await server.transformIndexHtml('/', source);
      expect(served).toContain('<div id="root"></div>');
      expect(served).not.toMatch(/Content-Security-Policy/i);
    } finally {
      await server.close();
    }
  });
});
