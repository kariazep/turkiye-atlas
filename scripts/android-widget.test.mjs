// Ana ekran widget'ının Android yüzü. Bu ortamda derlenmez; Java, bildirim ve kaynak dosyalarının metninden, uygulamanın
// düşmemesini, özel klasör dışında hiçbir şey okunmamasını ve renklerin uygulamayla aynı kalmasını sağlayan kurallar
// denetlenir. Özetin alanları src/lib/widget/types.ts'tedir.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../', import.meta.url);
const main = new URL('android/app/src/main/', root);
const read = (path, base = main) => readFileSync(new URL(path, base), 'utf8');
const javaText = (name) => read(`java/tr/kisisel/turkiyeatlasi/${name}.java`);
const java = (name) => javaText(name).replace(/\/\*[\s\S]*?\*\/|\/\/ .*$/gm, '');
const xml = (path) => read(path).replace(/<!--[\s\S]*?-->/g, '');
const names = (text, pattern) => [...new Set([...text.matchAll(pattern)].map((match) => match[1]))].sort();

const provider = java('AtlasWidgetProvider');
const plugin = java('AtlasWidgetPlugin');
const rules = java('WidgetRules');
const LAYOUTS = ['widget_small', 'widget_wide_low', 'widget_wide'];

// Bir yöntemin gövdesi: imzasından, aynı girintideki kapanışına kadar.
function method(code, signature) {
  const start = code.indexOf(signature);
  expect(start, signature).toBeGreaterThan(0);
  const indent = code.slice(code.lastIndexOf('\n', start) + 1).match(/^ */)[0];
  return code.slice(start, code.indexOf(`\n${indent}}`, start));
}

describe('bildirim', () => {
  const manifest = read('AndroidManifest.xml');
  const added = manifest.match(/ {8}<!--[^>]*-->\n {8}<receiver[\s\S]*?<\/receiver>\n\n/)?.[0] ?? '';

  it("tek yeni öğe alıcıdır: o çıkarılınca bildirim 1.17.0'dakiyle harfi harfine aynıdır", () => {
    expect(manifest.match(/<receiver/g)).toHaveLength(1);
    const before = createHash('sha256').update(manifest.replace(added, '')).digest('hex');
    expect(before).toBe('bb6fa9ff0c24587284f66e6ff68325dccc88fd0253bc82d9dd3b373f17d07cb4');
  });

  it('kaynak manifestin izinleri değişmedi: İnternet izni yok, yalnızca iki konum izni var', () => {
    expect(names(manifest, /<uses-permission[^>]*android:name="([^"]+)"(?![^>]*tools:node="remove")/g)).toEqual([
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
    ]);
    expect(manifest).toMatch(/android\.permission\.INTERNET" tools:node="remove"/);
  });

  it('alıcı dışa kapalıdır, tek eylemi widget yenilemesidir; etkinliğe yeni niyet süzgeci eklenmedi', () => {
    expect(added).toContain('android:name=".AtlasWidgetProvider"');
    expect(added).toContain('android:exported="false"');
    expect(names(added, /<action android:name="([^"]+)"/g)).toEqual(['android.appwidget.action.APPWIDGET_UPDATE']);
    expect(added).toMatch(/android:name="android\.appwidget\.provider"\s+android:resource="@xml\/atlas_widget"/);
    expect(manifest.match(/<intent-filter>/g)).toHaveLength(2);
    expect(manifest).not.toMatch(/android:scheme|action\.VIEW/);
  });
});

describe('tanım dosyası', () => {
  const info = xml('res/xml/atlas_widget.xml');
  const attribute = (name) => info.match(new RegExp(`android:${name}="([^"]*)"`))?.[1];

  it('ölçüler: başlangıç 4 × 2 hücre, eski telefonda 250 × 110 dp; en küçüğü 110 × 110 dp; iki yönde boyutlanır', () => {
    expect(['targetCellWidth', 'targetCellHeight', 'minWidth', 'minHeight', 'minResizeWidth', 'minResizeHeight'].map(attribute)).toEqual([
      '4',
      '2',
      '250dp',
      '110dp',
      '110dp',
      '110dp',
    ]);
    expect(attribute('resizeMode')).toBe('horizontal|vertical');
    expect(attribute('widgetCategory')).toBe('home_screen');
  });

  it('üç saatte bir yenilenir; seçicide açıklaması ve önizleme resmi vardır, örnek yerleşim yoktur', () => {
    expect(attribute('updatePeriodMillis')).toBe('10800000');
    expect(attribute('description')).toBe('@string/widget_description');
    expect(attribute('previewImage')).toBe('@drawable/widget_preview');
    expect(info).not.toContain('previewLayout');
    const image = new URL('res/drawable-nodpi/widget_preview.png', main);
    expect(readFileSync(image).subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(statSync(image).size).toBeLessThan(60 * 1024);
  });

  it('ilk görünen yerleşim, özet yokken görünen cümledir', () => {
    expect(attribute('initialLayout')).toBe('@layout/widget_small');
    const small = xml('res/layout/widget_small.xml');
    expect(small).toMatch(/android:id="@\+id\/widget_map"[^>]*android:visibility="gone"/);
    expect(small).toMatch(/android:id="@\+id\/widget_counter"[^>]*android:visibility="gone"/);
    expect(small.match(/<TextView\s+android:id="@\+id\/widget_message"[^>]*>/)?.[0]).toMatch(/@string\/widget_prepare/);
  });
});

describe("Android'in kendi metinleri", () => {
  it('dört metindir ve tasarımdaki gibidir', () => {
    const strings = Object.fromEntries([...read('res/values/strings.xml').matchAll(/<string name="(widget_\w+)">([^<]*)</g)].map((match) => [match[1], match[2]]));
    expect(strings).toEqual({
      widget_label: 'Türkiye Atlası',
      widget_description: 'Gittiğin iller ve günün kaydı',
      widget_prepare: 'Hazırlamak için uygulamayı aç.',
      widget_renew: 'Yeni kayıtlar için uygulamayı aç.',
    });
  });

  it('yerleşimlerde ve Java kodunda yazılmış cümle yoktur', () => {
    for (const name of LAYOUTS) {
      expect(names(xml(`res/layout/${name}.xml`), /android:(?:text|contentDescription)="([^"@][^"]*)"/g), name).toEqual([]);
    }
    expect(names(provider, /"([^"]*[çğıöşüÇĞİÖŞÜ][^"]*)"/g)).toEqual([]);
  });
});

describe('renkler', () => {
  const theme = read('src/theme.css', root);
  const block = (start) => theme.slice(theme.indexOf(start), theme.indexOf('}', theme.indexOf(start)));
  const palette = (css) => Object.fromEntries([...css.matchAll(/--color-([a-z-]+): (#[0-9a-f]{6});/g)].map((match) => [match[1].replaceAll('-', '_'), match[2]]));
  const colors = (path) => [...read(path).matchAll(/<color name="(\w+)">([^<]+)<\/color>/g)].map((match) => [match[1], match[2]]);
  const day = colors('res/values/widget_colors.xml');
  const night = colors('res/values-night/widget_colors.xml');
  const USED = ['divider', 'ink', 'ink_muted', 'paper'];

  it.each([
    ['acik', palette(block('@theme {'))],
    ['koyu', palette(block(":root[data-theme='dark'] {"))],
  ])("sabit %s takım theme.css'tekiyle aynıdır", (prefix, expected) => {
    const fixed = Object.fromEntries(day.filter(([name]) => name.startsWith(`widget_${prefix}_`)).map(([name, value]) => [name.slice(`widget_${prefix}_`.length), value]));
    expect(Object.keys(fixed).sort()).toEqual(USED);
    expect(fixed).toEqual(Object.fromEntries(USED.map((name) => [name, expected[name]])));
  });

  it('ortak adlar gündüz açık, gece koyu takıma gönderme yapar; başka renk yoktur', () => {
    const shared = (prefix) => USED.map((name) => [`widget_${name}`, `@color/widget_${prefix}_${name}`]);
    expect(day.filter(([, value]) => value.startsWith('@')).sort()).toEqual(shared('acik').sort());
    expect(night.sort()).toEqual(shared('koyu').sort());
    expect(day).toHaveLength(3 * USED.length);
  });

  it("yerleşimlerde ve zeminlerde sabit renk yazılmaz; yerleşimler yalnızca ortak adları kullanır", () => {
    for (const name of LAYOUTS) {
      const layout = xml(`res/layout/${name}.xml`);
      expect(layout, name).not.toMatch(/"#[0-9a-fA-F]+"|@android:color|="\?/);
      expect(names(layout, /@(?:color|drawable)\/(\w+)/g).filter((used) => /_(acik|koyu)_/.test(used)), name).toEqual([]);
    }
    for (const [file, color] of [['', 'widget_paper'], ['acik_', 'widget_acik_paper'], ['koyu_', 'widget_koyu_paper']]) {
      const shape = xml(`res/drawable/widget_${file}background.xml`);
      expect(names(shape, /android:color="([^"]+)"/g)).toEqual([`@color/${color}`]);
      expect(shape).toContain('android:radius="22dp"');
    }
  });

  it("Java yalnızca sabit takımların adlarını kullanır: ortak ad koyu telefonda gece değerini getirirdi", () => {
    const used = names(provider, /R\.(?:color|drawable)\.(\w+)/g);
    expect(used).toEqual(['acik', 'koyu'].flatMap((prefix) => ['background', 'divider', 'ink', 'ink_muted'].map((name) => `widget_${prefix}_${name}`)));
    expect(method(provider, 'private static RemoteViews oneSize(')).toMatch(/if \(palette != null\) \{\s*paint\(/);
    // Telefonun teması geçerliyken boyama yapılmaz.
    expect(method(provider, 'static Palette of(')).toMatch(/default:\s*return null;/);
  });

  it('"Telefonla aynı"yken görünen harita gündüz ve gece kaynağından gelir; sabit takım ayrı yerleşim kimliği kullanır', () => {
    const visibility = (folder) => Object.fromEntries([...xml(`res/${folder}/widget_styles.xml`).matchAll(/<style name="(\w+)">\s*<item name="android:visibility">(\w+)</g)].map((match) => [match[1], match[2]]));
    expect(visibility('values')).toEqual({ AtlasWidgetMapLight: 'visible', AtlasWidgetMapDark: 'gone' });
    expect(visibility('values-night')).toEqual({ AtlasWidgetMapLight: 'gone', AtlasWidgetMapDark: 'visible' });
    for (const name of LAYOUTS) {
      const layout = xml(`res/layout/${name}.xml`);
      expect(layout, name).toMatch(/android:id="@\+id\/widget_map_light"\s+style="@style\/AtlasWidgetMapLight"/);
      expect(layout, name).toMatch(/android:id="@\+id\/widget_map_dark"\s+style="@style\/AtlasWidgetMapDark"/);
      // Ana ekran aynı kimlikli yerleşimi yeniden kullanır; kimlik değişmese önceki seçimin renkleri üstünde kalırdı.
      expect(xml('res/values/widget_styles.xml')).toContain(`<item name="${name}_fixed" type="layout">@layout/${name}</item>`);
      expect(provider).toContain(`return fixed ? R.layout.${name}_fixed : R.layout.${name};`);
    }
  });
});

describe('yerleşimler', () => {
  it('yalnızca uzaktan görünümde açılabilen sınıflar vardır; kökün kimliği zemindir', () => {
    expect(readdirSync(new URL('res/layout/', main)).filter((name) => name.startsWith('widget_')).sort()).toEqual(LAYOUTS.map((name) => `${name}.xml`).sort());
    for (const name of LAYOUTS) {
      const layout = xml(`res/layout/${name}.xml`);
      expect(names(layout, /<([A-Za-z]\w*)/g).filter((tag) => tag !== 'xml'), name).toEqual(['FrameLayout', 'ImageView', 'LinearLayout', 'TextView']);
      expect(layout).toMatch(/^<\?xml[^>]*\?>\s*<LinearLayout[^>]*android:id="@android:id\/background"/);
      expect(layout).not.toMatch(/android:text(?:Size)?="[^"]*\d(?:dp|px)"/);
    }
  });

  it('Java ile bütün yerleşimlerin kimlikleri birbirini karşılar', () => {
    const defined = names(LAYOUTS.map((name) => xml(`res/layout/${name}.xml`)).join('\n'), /@\+id\/(\w+)/g);
    expect(names(provider, /(?<!android\.)R\.id\.(\w+)/g)).toEqual(defined);
  });

  it('boylar: küçükte günün kaydı yoktur; alçakta üst etiket, çizgi ve alt satır yoktur', () => {
    const ids = (name) => names(xml(`res/layout/${name}.xml`), /@\+id\/(\w+)/g);
    const shared = ['widget_count', 'widget_map', 'widget_map_dark', 'widget_map_light', 'widget_total'];
    expect(ids('widget_small')).toEqual([...shared, 'widget_counter', 'widget_message'].sort());
    expect(ids('widget_wide_low')).toEqual([...shared, 'widget_day', 'widget_name'].sort());
    expect(ids('widget_wide')).toEqual([...shared, 'widget_caption', 'widget_day', 'widget_day_label', 'widget_divider', 'widget_meta', 'widget_name'].sort());
  });

  it("kaydın adının satır sayısı boya göre her çizimde yazılır: alçalan ya da yükselen widget'ta öncekinin sayısı kalmaz", () => {
    const draw = method(provider, 'private static RemoteViews oneSize(');
    expect(provider.match(/"setMaxLines"/g)).toHaveLength(1);
    // Günün kaydının alanı varsa koşulsuz: aynı girintide, ayrı bir if'in içinde değil.
    expect(draw).toMatch(/\n {8}if \(screen\.dayArea\) \{[\s\S]*?\n {12}views\.setInt\(R\.id\.widget_name, "setMaxLines", screen\.nameLines\);/);
    // Tek satır yalnızca kaydın adı içindir; yerine geçen cümle bölünür. Adın iki satırı yalnızca en yüksek boya sığar.
    expect(rules).toContain('nameLines = day != null && size != Size.WIDE_TALL ? 1 : 2;');
  });

  it("alçak boyda günün kaydının dokunma alanı en az 44 dp'dir", () => {
    const area = xml('res/layout/widget_wide_low.xml').match(/<LinearLayout\s+android:id="@\+id\/widget_day"[^>]*>/)?.[0] ?? '';
    expect(area).toContain('android:minHeight="44dp"');
    expect(area).toContain('android:paddingTop="10dp"');
  });

  it('kaydın adı genişte iki, alçakta tek satırdır ve "…" ile biter; başlık ve sayı serif, yazı boyları sp\'dir', () => {
    const view = (layout, id) => xml(`res/layout/${layout}.xml`).match(new RegExp(`<TextView\\s+android:id="@\\+id/${id}"[^>]*>`))?.[0] ?? '';
    expect(view('widget_wide', 'widget_name')).toMatch(/ellipsize="end"[\s\S]*maxLines="2"/);
    expect(view('widget_wide_low', 'widget_name')).toMatch(/ellipsize="end"[\s\S]*maxLines="1"/);
    for (const name of LAYOUTS) {
      for (const id of ['widget_count', 'widget_total', ...(name === 'widget_small' ? [] : ['widget_name'])]) {
        expect(view(name, id), `${name} ${id}`).toMatch(/fontFamily="serif"/);
      }
      expect(xml(`res/layout/${name}.xml`).match(/<TextView/g)).toHaveLength(xml(`res/layout/${name}.xml`).match(/android:textSize="\d+sp"/g).length);
    }
  });

  it('okunuş: harita ve sayı tek alandır, içlerindeki yazılar ayrıca okunmaz; günün kaydı kendi yazılarıyla okunur', () => {
    for (const name of LAYOUTS) {
      const views = xml(`res/layout/${name}.xml`).match(/<(?:TextView|ImageView)[^>]*>/g);
      const silent = views.filter((view) => view.includes('android:importantForAccessibility="no"'));
      const spoken = views.filter((view) => !silent.includes(view)).flatMap((view) => names(view, /@\+id\/(\w+)/g));
      expect(spoken, name).toEqual({ widget_small: [], widget_wide_low: ['widget_name'], widget_wide: ['widget_day_label', 'widget_name', 'widget_meta'] }[name]);
    }
    expect(provider).toContain('views.setContentDescription(android.R.id.background, summary.countSpoken);');
    expect(provider.match(/setContentDescription\(R\.id/g)).toBeNull();
  });
});

describe('özeti okuyan kod', () => {
  it('ağ, günlük, izin, kısmi güncelleme ve kişisel kayıt dosyası yoktur; hiçbir dosya yazılmaz', () => {
    for (const code of [provider, plugin, rules]) {
      expect(code).not.toMatch(/java\.net|HttpURL|\bLog\b|Logger|printStackTrace|System\.(?:out|err)|ermission|partiallyUpdateAppWidget|SharedPreferences|SQLite/);
      expect(code).not.toMatch(/OutputStream|Writer|Files\.(?!readAllBytes)|\.(?:delete|renameTo|mkdirs?|createNewFile)\(/);
    }
    for (const name of ['AtlasWidgetProvider', 'AtlasWidgetPlugin', 'WidgetRules', 'MainActivity']) {
      expect(javaText(name).toLocaleLowerCase('tr'), name).not.toContain('defter');
    }
  });

  it('okunan tek klasör uygulamanın özel klasöründeki widget/ klasörüdür', () => {
    expect(provider).toContain('private static final String FOLDER = "widget";');
    expect(provider.match(/getFilesDir\(\)|getExternal\w+|getCacheDir|openFileInput|Environment/g)).toEqual(['getFilesDir()']);
    expect(provider).toContain('Source.read(new File(context.getFilesDir(), FOLDER))');
    expect(provider.match(/new File\([^)]*\)/g)).toEqual(['new File(context.getFilesDir()', 'new File(folder, name)', 'new File(folder, name)']);
    expect(plugin + rules).not.toMatch(/java\.(?:io|nio)/);
  });

  it("ozet.json yoksa ya da bozuksa ozet.yeni.json okunur; okunamazsa hazırlama cümlesi çizilir", () => {
    expect(provider).toContain('SUMMARY_FILES = { "ozet.json", "ozet.yeni.json" }');
    expect(method(provider, 'private static WidgetRules.Summary readSummary(')).toMatch(
      /for \(String name : SUMMARY_FILES\) \{\s*try \{[\s\S]*return parse\([\s\S]*\} catch \(IOException \| JSONException \w+\) \{\s*\}\s*\}\s*return null;/,
    );
    expect(method(provider, 'private static WidgetRules.Summary parse(')).toMatch(/getInt\("v"\) != SUMMARY_VERSION\) \{\s*return null;/);
    expect(provider).toMatch(/if \(screen\.unprepared\) \{\s*return unprepared\(context\);/);
  });

  it('özetin her alanı okunur, başka alan aranmaz', () => {
    const types = read('src/lib/widget/types.ts', root);
    const fields = (name) => names(types.slice(types.indexOf(`interface ${name} `), types.indexOf('\n}', types.indexOf(`interface ${name} `))), /readonly (\w+):/g);
    expect(names(provider, /json\.(?:getInt|getString|getJSONArray)\("(\w+)"\)/g)).toEqual(fields('WidgetSummary'));
    expect(names(provider, /row\.optString\("(\w+)"\)/g)).toEqual(fields('WidgetDay'));
  });

  it('resim bulunamazsa özet bir kez baştan okunur; resmin adı denetlenir, beklenenden büyükse küçültülerek okunur', () => {
    expect(method(provider, 'static Source read(')).toMatch(/Source first = readOnce\(folder\);\s*return first\.hasMaps\(\) \? first : readOnce\(folder\);/);
    const image = method(provider, 'private static Bitmap readMap(');
    expect(image).toMatch(/\{\s*if \(!WidgetRules\.isMapFile\(name\)\) \{\s*return null;/);
    expect(image).toContain('options.inSampleSize = WidgetRules.sampleSize(options.outWidth, options.outHeight);');
    expect(image).toContain('options.inScaled = false;');
  });

  it('gizlenebilen her parça her çizimde açıkça açılır ya da kapanır: ana ekran eski görünümün üstüne yazar', () => {
    const draw = method(provider, 'private static RemoteViews oneSize(');
    const toggled = (code) => names(code, /setViewVisibility\(R\.id\.(\w+)/g);
    expect(toggled(draw)).toEqual(['widget_counter', 'widget_map', 'widget_message', 'widget_meta']);
    expect(toggled(method(provider, 'private static RemoteViews unprepared('))).toEqual(['widget_counter', 'widget_map', 'widget_message']);
    expect(toggled(method(provider, 'private static void paint('))).toEqual(['widget_map_dark', 'widget_map_light']);
    expect(draw).toContain('layout(size, palette != null)');
    expect(provider).toContain('layout(WidgetRules.Size.SMALL, false)');
  });

  it('okuma ve çizim tek kilittedir; her güncelleme tamdır', () => {
    expect(provider.match(/synchronized \(LOCK\)/g)).toHaveLength(1);
    expect(method(provider, 'private static void draw(')).toMatch(/synchronized \(LOCK\) \{\s*Source source = Source\.read\([\s\S]*manager\.updateAppWidget\(/);
    expect(provider.match(/Source\.read\(/g)).toHaveLength(1);
    expect(provider.match(/updateAppWidget\(/g)).toHaveLength(1);
  });

  it("sistemin çağırdığı iki yöntemin gövdesi hatayı yakalar: yakalanmayan hata uygulamayı düşürürdü", () => {
    const entries = [...provider.matchAll(/@Override\s+public void (\w+)\(/g)].map((match) => match[1]);
    expect(entries).toEqual(['onUpdate', 'onAppWidgetOptionsChanged']);
    for (const name of entries) {
      expect(method(provider, `public void ${name}(`)).toMatch(/\{\s*try \{\s*draw\([^;]*\);\s*\} catch \(Exception \w+\) \{\s*\}$/);
    }
  });

  it("Android 12'den beri bütün boylar birden verilir; eskisinde boy, telefonun iki tutuluşu için ölçüden seçilir", () => {
    const sizes = method(provider, 'private static RemoteViews everySize(');
    expect(sizes).toMatch(/SDK_INT >= Build\.VERSION_CODES\.S\) \{[\s\S]*WidgetRules\.Size\.values\(\)[\s\S]*new SizeF\(size\.minWidth, size\.minHeight\)/);
    expect(sizes).toMatch(/portrait = WidgetRules\.size\([^;]*MIN_WIDTH[^;]*MAX_HEIGHT/);
    expect(sizes).toMatch(/landscape = WidgetRules\.size\([^;]*MAX_WIDTH[^;]*MIN_HEIGHT/);
  });

  it('kurallar Android sınıfı kullanmaz; eşikler genişlikte 250, yükseklikte 150 ve 176 dp', () => {
    expect(names(rules, /import ([\w.]+);/g).filter((name) => !name.startsWith('java.util.'))).toEqual([]);
    expect(rules).toMatch(/SMALL\(1, 1\),\s*WIDE_LOW\(250, 1\),\s*WIDE\(250, 150\),\s*WIDE_TALL\(250, 176\);/);
  });
});

describe('dokunma', () => {
  it('harita ve sayı harita adresini, günün kaydı kendi adresini açar; öteki hâllerde uygulama düz açılır', () => {
    expect(rules).toContain('ADDRESS_PREFIX = "tr.kisisel.turkiyeatlasi://widget/"');
    expect(rules).toContain('MAP_ADDRESS = ADDRESS_PREFIX + "harita"');
    expect(provider).toContain('setOnClickPendingIntent(android.R.id.background, openAddress(context, REQUEST_MAP, WidgetRules.MAP_ADDRESS))');
    expect(provider).toMatch(/R\.id\.widget_day,\s*day == null \? openApp\(context\) : openAddress\(context, REQUEST_DAY, WidgetRules\.ADDRESS_PREFIX \+ day\.route\)/);
    expect(method(provider, 'private static RemoteViews unprepared(')).toContain('setOnClickPendingIntent(android.R.id.background, openApp(context))');
  });

  it('niyet yalnızca kendi etkinliğimizi açar, değiştirilemez; istek kodları ayrıdır', () => {
    const open = method(provider, 'private static PendingIntent open(');
    expect(provider.match(/PendingIntent\.get\w+\(/g)).toEqual(['PendingIntent.getActivity(']);
    expect(open).toContain('intent.setClass(context, MainActivity.class);');
    expect(open).toContain('PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT');
    expect(provider).not.toContain('FLAG_MUTABLE');
    expect(method(provider, 'private static PendingIntent openAddress(')).toContain('new Intent(Intent.ACTION_VIEW, Uri.parse(address))');
    expect(method(provider, 'private static PendingIntent openApp(')).toMatch(/new Intent\(Intent\.ACTION_MAIN\);\s*intent\.addCategory\(Intent\.CATEGORY_LAUNCHER\);/);
    const codes = [...provider.matchAll(/int REQUEST_\w+ = (\d+);/g)].map((match) => match[1]);
    expect(new Set(codes).size).toBe(3);
    expect(codes).toHaveLength(3);
  });
});

describe('ana etkinlik', () => {
  const create = method(java('MainActivity'), 'protected void onCreate(');
  const before = create.slice(0, create.indexOf('super.onCreate(savedInstanceState);'));

  it("widget eklentisini super.onCreate'ten önce kaydeder", () => {
    expect(before).toContain('registerPlugin(AtlasWidgetPlugin.class);');
  });

  it("eski widget dokunuşunu super.onCreate'ten önce temizler; kayıtlı durum ya da son uygulamalar bayrağı, ikisinden biri yeter", () => {
    expect(before).toMatch(
      /replayed = savedInstanceState != null \|\| \(intent\.getFlags\(\) & Intent\.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY\) != 0;\s*if \(replayed && WidgetRules\.isWidgetAddress\(intent\.getDataString\(\)\)\) \{\s*setIntent\(new Intent\(Intent\.ACTION_MAIN\)\);\s*\}\s*$/,
    );
  });

  it("widget'tan gelmeyen niyete dokunmaz", () => {
    expect(create.match(/setIntent\(/g)).toHaveLength(1);
    expect(method(rules, 'static boolean isWidgetAddress(')).toContain('address != null && address.startsWith(ADDRESS_PREFIX)');
  });
});

describe('widget eklentisi', () => {
  it("adı AtlasWidget'tır; yöntemleri status, refresh ve pin'dir, hiçbiri girdi okumaz", () => {
    expect(plugin).toMatch(/@CapacitorPlugin\(name = "AtlasWidget"\)\s*public class AtlasWidgetPlugin extends Plugin/);
    expect([...plugin.matchAll(/@PluginMethod\s+public void (\w+)\(PluginCall call\)/g)].map((match) => match[1])).toEqual(['status', 'refresh', 'pin']);
    expect(plugin.match(/@PluginMethod/g)).toHaveLength(3);
    expect(plugin).not.toMatch(/call\.(?:get|has)\w*\(/);
    expect(names(plugin, /status\.put\("(\w+)"/g)).toEqual(['canPin', 'count']);
  });

  it('her yöntem hatayı yakalar ve widget-unavailable koduyla döner', () => {
    expect(plugin).toContain('UNAVAILABLE = "widget-unavailable"');
    for (const name of ['status', 'refresh', 'pin']) {
      expect(method(plugin, `public void ${name}(`)).toMatch(/try \{[\s\S]*\} catch \(Exception error\) \{\s*call\.reject\("[^"]+", UNAVAILABLE, error\);\s*return;\s*\}\s*call\.resolve\(\w*\);/);
    }
    const rejections = plugin.match(/call\.reject\([^;]*;/g);
    expect(rejections.every((text) => /, UNAVAILABLE[,)]/.test(text))).toBe(true);
  });
});

describe('kaynak başvuruları', () => {
  it('widget dosyalarının ve Java kodunun andığı her kaynak tanımlıdır', () => {
    const files = ['AndroidManifest.xml', 'res/xml/atlas_widget.xml', ...['values', 'values-night'].flatMap((folder) => ['widget_colors', 'widget_styles'].map((name) => `res/${folder}/${name}.xml`)), ...LAYOUTS.map((name) => `res/layout/${name}.xml`), ...['', 'acik_', 'koyu_'].map((name) => `res/drawable/widget_${name}background.xml`)];
    const used = [
      ...files.flatMap((file) => [...xml(file).matchAll(/@(color|drawable|layout|string|style|xml)\/(\w+)/g)]),
      ...provider.matchAll(/(?<!android\.)R\.(color|drawable|layout|string)\.(\w+)/g),
    ].filter((match) => /^(?:widget_|atlas_widget|AtlasWidget)/.test(match[2]));
    const values = ['strings', 'widget_colors', 'widget_styles'].map((name) => xml(`res/values/${name}.xml`)).join('\n');
    const isDefined = ([, type, name]) =>
      new RegExp(`<${type} name="${name}"|<item name="${name}" type="${type}"`).test(values) ||
      [`${type}/${name}.xml`, `${type}-nodpi/${name}.png`].some((path) => existsSync(new URL(`res/${path}`, main)));
    expect(used.length).toBeGreaterThan(40);
    expect(used.filter((match) => !isDefined(match)).map((match) => match[0])).toEqual([]);
  });
});
