// Paylaşımın Android yüzü: eklentinin Java kaynağı ve dosya sağlayıcısının kökleri. Uygulama vazgeçmeyi yalnızca
// eklentinin iptal iletisinden tanır (src/lib/share/shareMenu.ts, CANCEL_PATTERN); eklenti güncellenip ileti değişirse
// her vazgeçme hata görünür.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHARE_FOLDER } from '../src/lib/share/cleanup';

const plugin = readFileSync(
  new URL('../node_modules/@capacitor/share/android/src/main/java/com/capacitorjs/plugins/share/SharePlugin.java', import.meta.url),
  'utf8',
).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

describe('paylaşım eklentisi', () => {
  it('iptal iletisi "Share canceled" kalmalı; değiştiyse shareMenu.ts’teki CANCEL_PATTERN güncellenmeli', () => {
    expect(plugin).toContain('call.reject("Share canceled")');
  });
});

describe('dosya sağlayıcısının kökleri', () => {
  const paths = readFileSync(new URL('../android/app/src/main/res/xml/file_paths.xml', import.meta.url), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?xml[^>]*\?>/, '');
  // <paths> dışındaki her öğe: [adı, özellikleri]. Özellikler sıralı çift listesidir: yinelenen ad kaybolmaz.
  const elements = [...paths.matchAll(/<(?!\/|paths[\s>])([\w-]+)([^>]*)>/g)].map(([, tag, attributes]) => [
    tag,
    [...attributes.matchAll(/([\w:]+)\s*=\s*["']([^"']*)["']/g)].map(([, key, value]) => [key, value]).sort(),
  ]);

  it('tek kök vardır: önbellekteki paylaşım klasörü (SHARE_FOLDER)', () => {
    expect(elements).toEqual([
      [
        'cache-path',
        [
          ['name', 'shared_files'],
          ['path', `${SHARE_FOLDER}/`],
        ],
      ],
    ]);
  });

  it('kök dosyası tektir: başka kaynak kümesi ya da sürüm klasörü onu ezmez', () => {
    const found = readdirSync(new URL('../android/app/src/', import.meta.url), { recursive: true })
      .map((path) => path.replaceAll('\\', '/'))
      .filter((path) => path.split('/').at(-1) === 'file_paths.xml');
    expect(found).toEqual(['main/res/xml/file_paths.xml']);
  });

  it('paylaşılan depolama, dosya klasörü ya da aygıtın kökü açılmaz', () => {
    expect(paths).not.toMatch(/<(external-path|external-files-path|external-cache-path|external-media-path|files-path|root-path)\b/);
  });
});
