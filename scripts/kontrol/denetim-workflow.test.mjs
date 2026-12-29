// "Denetim" iş akışının korumaları: Gradle önbelleği yalnızca okunur, yetki ve yeniden deneme dardır. Ayrıca bütün iş
// akışlarında eylemler SHA ile sabittir.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const text = readFileSync('.github/workflows/denetim.yml', 'utf8').replace(/\r\n/g, '\n');
// Açıklama satırları olmadan.
const code = text.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
// Bir iş ya da dosya parçasının adımları.
const stepsOf = (part) => part.split(/^ {6}- /m).slice(1);
const androidJob = code.split(/^ {2}android:$/m)[1]?.split(/^ {2}\S/m)[0] ?? '';
const usesGradleCache = (item) => /^ {10}cache: gradle$/m.test(item);

describe('“Denetim” iş akışı', () => {
  it('Gradle önbelleğini kullanan her adım onu yalnızca okur', () => {
    for (const item of stepsOf(code).filter(usesGradleCache)) expect(item).toMatch(/^ {10}cache-read-only: true$/m);
    const cached = stepsOf(androidJob).filter(usesGradleCache);
    expect(cached.map((item) => item.split('\n')[0])).toEqual(['name: Java 21 kur']);
    // Dosyadaki her "cache: gradle" yukarıda denetlenen adımdadır.
    expect(code.match(/cache: *['"]?gradle/g)).toHaveLength(1);
  });

  it('yetkisi yalnızca depoyu okumaktır; gizli değişken yoktur', () => {
    expect(code).toMatch(/^permissions:\n {2}contents: read\n(?! )/m);
    expect(code.match(/permissions:/g)).toHaveLength(1);
    expect(text).not.toContain('secrets.');
  });

  it('release derlemesi 429 yanıtında döngüsüz, yani en çok bir kez yeniden denenir', () => {
    const release = stepsOf(androidJob).find((item) => item.startsWith('name: İmzasız release derlemesi\n'));
    expect(release).toContain('Received status code 429');
    expect(release).not.toMatch(/\b(for|while|until)\s/);
  });
});

// Liste elle tutulmaz, klasör okunur: sonradan eklenen iş akışı da denetlenir.
describe('bütün iş akışları', () => {
  const WORKFLOW_DIR = '.github/workflows';
  const files = readdirSync(WORKFLOW_DIR).filter((name) => /\.ya?ml$/.test(name));
  // "uses" anahtarlı satırlar (anahtar tırnaklı da olabilir), dosya adıyla. Yorumlar, satır sonundakiler de, atılır:
  // yorumda duran SHA sabitleme sayılmaz.
  const uses = files.flatMap((file) =>
    readFileSync(`${WORKFLOW_DIR}/${file}`, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.replace(/(^|\s)#.*$/, ''))
      .filter((line) => /\buses["']?\s*:/.test(line))
      .map((line) => `${file}: ${line.trim()}`),
  );

  it('hazır adımlar tam SHA ile sabittir', () => {
    // Boş klasör ya da hiç "uses:" çıkmaması denetimi boşa geçirmesin.
    expect(files.length).toBeGreaterThan(0);
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(/@[0-9a-f]{40}(\s|$)/);
  });
});
