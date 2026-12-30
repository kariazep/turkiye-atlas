// Yazdırma köprüsünün Java yüzü. Bu ortamda derlenmez; metninden, uygulamanın düşmemesini ve eklentinin bulunmasını
// sağlayan kurallar denetlenir. Uygulamanın bildirimi ve paylaşılan klasörler köprü için değişmez.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const main = new URL('../android/app/src/main/', import.meta.url);
const read = (path) => readFileSync(new URL(path, main), 'utf8');
const java = (name) => read(`java/tr/kisisel/turkiyeatlasi/${name}.java`).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
const digest = (path) => createHash('sha256').update(read(path)).digest('hex');

describe('yazdırma eklentisi', () => {
  const plugin = java('AtlasPrintPlugin');

  it("adı AtlasPrint'tir; JavaScript'e açılan tek yöntem print'tir ve yalnızca işin adını okur", () => {
    expect(plugin).toMatch(/@CapacitorPlugin\(name = "AtlasPrint"\)\s*public class AtlasPrintPlugin extends Plugin/);
    expect(plugin.match(/@PluginMethod\s+public void \w+\(PluginCall call\)/g)).toEqual([expect.stringMatching(/public void print\(PluginCall call\)$/)]);
    expect(plugin.match(/@PluginMethod/g)).toHaveLength(1);
    expect(plugin.match(/call\.get\w+\([^)]*\)/g)).toEqual(['call.getString("jobName")']);
  });

  it('ekran ana iş parçacığında açılır; hata uygulamayı düşürmez, print-unavailable koduyla döner', () => {
    const [, method, screen] = plugin.split(/(?:public|private) void /);
    expect(method).toMatch(/executeOnMainThread\(\(\) -> openPrintScreen\(call, jobName\)\)/);
    expect(method).not.toMatch(/PrintManager|getWebView/);
    expect(screen).toMatch(/^openPrintScreen[^{]*\{\s*try \{[\s\S]*createPrintDocumentAdapter\(jobName\)[\s\S]*\} catch \(Exception \w+\) \{/);
    expect(plugin).toContain('UNAVAILABLE = "print-unavailable"');
    const rejections = plugin.match(/call\.reject\([^;]*;/g) ?? [];
    expect(rejections).toHaveLength(3);
    expect(rejections.every((text) => /, UNAVAILABLE[,)]/.test(text))).toBe(true);
  });

  it('A4 ister; izin, dosya, ağ ya da günlük kullanmaz', () => {
    expect(plugin).toContain('PrintAttributes.MediaSize.ISO_A4');
    expect(plugin).not.toMatch(/ermission|java\.io|java\.net|\bLog\b|Logger|Intent/);
  });
});

describe('diske zorlama eklentisi', () => {
  const plugin = java('AtlasFilePlugin');

  it("adı AtlasFile'dır; JavaScript'e açılan tek yöntem sync'tir ve yalnızca dosya adını okur", () => {
    expect(plugin).toMatch(/@CapacitorPlugin\(name = "AtlasFile"\)\s*public class AtlasFilePlugin extends Plugin/);
    expect(plugin.match(/@PluginMethod\s+public void \w+\(PluginCall call\)/g)).toEqual([expect.stringMatching(/public void sync\(PluginCall call\)$/)]);
    expect(plugin.match(/@PluginMethod/g)).toHaveLength(1);
    expect(plugin.match(/call\.get\w+\([^)]*\)/g)).toEqual(['call.getString("name")']);
  });

  it('yalnız özel klasördeki düz bir adı kabul eder; dosya yoksa reddeder', () => {
    expect(plugin).toMatch(/name == null \|\| name\.isEmpty\(\) \|\| name\.contains\("\/"\) \|\| name\.contains\("\\\\"\) \|\| name\.equals\("\."\) \|\| name\.equals\("\.\."\)/);
    expect(plugin).toMatch(/"invalid-name"[\s\S]*new File\(getContext\(\)\.getFilesDir\(\), name\)[\s\S]*!file\.isFile\(\)[\s\S]*"missing"/);
  });

  it('dosyayı okumak için açıp diske zorlar, kesen ya da yazan hiçbir yol kullanmaz; hata sync-failed koduyla döner', () => {
    expect(plugin).toMatch(/try \(FileInputStream stream = new FileInputStream\(file\)\) \{\s*stream\.getFD\(\)\.sync\(\);\s*\} catch \(Exception \w+\) \{/);
    expect(plugin).toContain('"sync-failed"');
    expect(plugin).not.toMatch(/FileOutputStream|RandomAccessFile|FileWriter|\.delete\(|renameTo|\bLog\b|Logger/);
  });

  it('üç reddin her biri hemen döner; sync-failed reddi catch içindedir, başarı yalnız catch bloğundan sonra bildirilir', () => {
    expect(plugin.match(/call\.reject\([^;]*;(\s*return;)?/g)).toEqual(
      ['invalid-name', 'missing', 'sync-failed'].map((code) => expect.stringMatching(new RegExp(`"${code}"[^;]*\\);\\s*return;$`))),
    );
    expect(plugin).toMatch(/\} catch \(Exception \w+\) \{\s*call\.reject\([^;]*"sync-failed"[^;]*\);\s*return;\s*\}\s*call\.resolve\(\);\s*\}\s*\}\s*$/);
    expect(plugin.match(/call\.resolve/g)).toHaveLength(1);
  });

  it("super.onCreate'ten önce kaydedilir", () => {
    const body = java('MainActivity');
    const registered = body.indexOf('registerPlugin(AtlasFilePlugin.class);');
    expect(registered).toBeGreaterThan(0);
    expect(body.indexOf('super.onCreate(savedInstanceState);')).toBeGreaterThan(registered);
  });
});

describe('ana etkinlik', () => {
  it("eklentiyi super.onCreate'ten önce kaydeder; sonra kaydedilen eklenti köprüye girmezdi", () => {
    const body = java('MainActivity');
    const registered = body.indexOf('registerPlugin(AtlasPrintPlugin.class);');
    expect(registered).toBeGreaterThan(0);
    expect(body.indexOf('super.onCreate(savedInstanceState);')).toBeGreaterThan(registered);
  });

  it('uygulamanın kendi Java dosyaları bilinenlerdir: diske zorlama, yazdırma, ayarlar, widget ve ana etkinlik', () => {
    expect(readdirSync(new URL('java/', main), { recursive: true }).filter((name) => /\.\w+$/.test(name)).map((name) => name.split(/[\\/]/).at(-1)).sort()).toEqual([
      'AtlasFilePlugin.java',
      'AtlasPrintPlugin.java',
      'AtlasSettingsPlugin.java',
      'AtlasWidgetPlugin.java',
      'AtlasWidgetProvider.java',
      'MainActivity.java',
      'WidgetRules.java',
    ]);
  });
});

describe('uygulamanın bildirimi', () => {
  // Bilerek yapılan bir değişiklikte özet de burada yenilenir: izinler ve paylaşılan klasörler fark edilmeden değişmesin.
  // Bildirimin son değişikliği ana ekran widget'ının alıcısıdır; tek fark olduğunu android-widget.test.mjs denetler.
  // Paylaşılan klasörlerin son değişikliği kökün önbellekteki paylas/ klasörüne daraltılmasıdır; içeriği
  // android-share.test.mjs denetler.
  it('bildirim ve paylaşılan klasörler fark edilmeden değişmedi', () => {
    expect(digest('AndroidManifest.xml')).toBe('bd4ce9ff3a7ef87175eba2b5728cf3c1e07a84aaf306d36cbb221513b05d506c');
    expect(digest('res/xml/file_paths.xml')).toBe('aacce307875fa17a4ee21bc95a9d77703ef8549a13cf2d3459e17a91c84a8adb');
  });
});
