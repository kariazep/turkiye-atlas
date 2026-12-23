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

describe('ana etkinlik', () => {
  it("eklentiyi super.onCreate'ten önce kaydeder; sonra kaydedilen eklenti köprüye girmezdi", () => {
    const body = java('MainActivity');
    const registered = body.indexOf('registerPlugin(AtlasPrintPlugin.class);');
    expect(registered).toBeGreaterThan(0);
    expect(body.indexOf('super.onCreate(savedInstanceState);')).toBeGreaterThan(registered);
  });

  it('uygulamanın kendi Java dosyaları yalnızca ikisidir', () => {
    expect(readdirSync(new URL('java/', main), { recursive: true }).filter((name) => /\.\w+$/.test(name)).map((name) => name.split(/[\\/]/).at(-1)).sort()).toEqual([
      'AtlasPrintPlugin.java',
      'MainActivity.java',
    ]);
  });
});

describe('uygulamanın bildirimi', () => {
  // Bilerek yapılan bir değişiklikte özet de burada yenilenir: izinler ve paylaşılan klasörler fark edilmeden değişmesin.
  it('bildirim ve paylaşılan klasörler yazdırma için değişmedi', () => {
    expect(digest('AndroidManifest.xml')).toBe('bb6fa9ff0c24587284f66e6ff68325dccc88fd0253bc82d9dd3b373f17d07cb4');
    expect(digest('res/xml/file_paths.xml')).toBe('a46ed43ef65c90cb6778f4581decf3556e3f0055aad8f36d69dae16f9a0e99aa');
  });
});
