// İşaret sayfasının theme.css'teki kuralları (Vitest, .css içe aktarmasını boşalttığı için dosya diskten okunur).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8');

describe('işaret sayfası açıkken', () => {
  it("karartı mürekkebin yüzde 35'idir ve CSS değişkenine bağlı değildir", () => {
    const ink = /--color-ink: #(\w\w)(\w\w)(\w\w);/.exec(css)?.slice(1).map((part) => parseInt(part, 16));
    const backdrop = /dialog::backdrop \{([^}]*)\}/.exec(css)?.[1].trim();
    expect(backdrop).toBe(`background-color: rgb(${ink?.join(' ')} / 35%);`);
  });

  it('arkadaki ekran kaymaz', () => {
    expect(css).toMatch(/:root:has\(dialog\[open\]\) \{\s*overflow: hidden;\s*\}/);
  });
});
