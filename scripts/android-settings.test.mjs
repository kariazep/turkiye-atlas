// Ayar köprüsünün Java yüzü. Bu ortamda derlenmez; metninden, yalnızca iki ayar sayfasını açtığı, uygulamayı düşürmediği
// ve eklentinin bulunduğu denetlenir.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const java = (name) =>
  readFileSync(new URL(`../android/app/src/main/java/tr/kisisel/turkiyeatlasi/${name}.java`, import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
    '',
  );

describe('ayar eklentisi', () => {
  const plugin = java('AtlasSettingsPlugin');

  it("adı AtlasSettings'tir; JavaScript'e açılan iki yöntem vardır ve girdi okumazlar", () => {
    expect(plugin).toMatch(/@CapacitorPlugin\(name = "AtlasSettings"\)\s*public class AtlasSettingsPlugin extends Plugin/);
    expect([...plugin.matchAll(/@PluginMethod\s+public void (\w+)\(PluginCall call\)/g)].map((match) => match[1])).toEqual(['openApp', 'openLocation']);
    expect(plugin.match(/@PluginMethod/g)).toHaveLength(2);
    expect(plugin).not.toMatch(/call\.get/);
  });

  it('yalnızca iki Settings eylemini açar; başka eylem, niyet kurma yolu ya da bayrak yoktur', () => {
    expect(plugin.match(/\bSettings\.\w+/g)).toEqual(['Settings.ACTION_APPLICATION_DETAILS_SETTINGS', 'Settings.ACTION_LOCATION_SOURCE_SETTINGS']);
    expect(plugin.match(/new Intent\([^;]*;/g)).toEqual([
      'new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, address));',
      'new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));',
    ]);
    expect(plugin).not.toMatch(/Intent\.|\.setAction|\.setData|\.setClass|\.setComponent|Flags|startService|sendBroadcast|ForResult/);
    expect(plugin.match(/startActivity\w*\(/g)).toEqual(['startActivity(']);
    // Uygulamanın sayfası kendi paket adıyla açılır.
    expect(plugin).toContain('Uri.fromParts("package", getContext().getPackageName(), null)');
  });

  it('açılamayan sayfa uygulamayı düşürmez, settings-unavailable koduyla döner', () => {
    expect(plugin).toMatch(/try \{\s*getActivity\(\)\.startActivity\(intent\);\s*\} catch \(Exception error\) \{\s*call\.reject\("[^"]*", UNAVAILABLE, error\);\s*return;\s*\}\s*call\.resolve\(\);/);
    expect(plugin).toContain('UNAVAILABLE = "settings-unavailable"');
    expect(plugin.match(/call\.reject\(/g)).toHaveLength(1);
  });

  it('izin, dosya, ağ ya da günlük kullanmaz', () => {
    expect(plugin).not.toMatch(/ermission|java\.io|java\.net|\bLog\b|Logger|System\.out|printStackTrace/);
  });

  it("super.onCreate'ten önce kaydedilir", () => {
    const body = java('MainActivity');
    const registered = body.indexOf('registerPlugin(AtlasSettingsPlugin.class);');
    expect(registered).toBeGreaterThan(0);
    expect(body.indexOf('super.onCreate(savedInstanceState);')).toBeGreaterThan(registered);
  });
});
