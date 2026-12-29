// Paylaşım eklentisinin Java yüzü. Uygulama vazgeçmeyi yalnızca eklentinin iptal iletisinden tanır
// (src/lib/share/shareMenu.ts, CANCEL_PATTERN); eklenti güncellenip ileti değişirse her vazgeçme hata görünür.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const plugin = readFileSync(
  new URL('../node_modules/@capacitor/share/android/src/main/java/com/capacitorjs/plugins/share/SharePlugin.java', import.meta.url),
  'utf8',
).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

describe('paylaşım eklentisi', () => {
  it('iptal iletisi "Share canceled" kalmalı; değiştiyse shareMenu.ts’teki CANCEL_PATTERN güncellenmeli', () => {
    expect(plugin).toContain('call.reject("Share canceled")');
  });
});
