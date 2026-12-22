// Kaynak dosyalardan okunan erişilebilirlik kuralları: sayfa dili, hareketsizlik ve testlerdeki örnek sınıfların
// pakete girmemesi.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readRules } from './themeCss.testHelper.mjs';

const root = new URL('../../', import.meta.url);

describe('sayfa dili', () => {
  it('index.html Türkçedir; ekran okuyucu metni Türkçe seslendirir', () => {
    const html = readFileSync(new URL('index.html', root), 'utf8');
    expect(html.match(/<html\b[^>]*>/g)).toEqual(['<html lang="tr">']);
  });
});

describe('sınıf taraması', () => {
  // Yorumlar atılmadan okunur: yönergedeki "/**/" yorum sanılırdı.
  const css = readFileSync(new URL('src/theme.css', root), 'utf8');
  // "@source not" yolları theme.css'e göredir; "**" klasörleri, "*" tek adı karşılar.
  const ignored = [...css.matchAll(/^@source not "([^"]+)";$/gm)].map(([, glob]) => {
    const path = new URL(glob, 'file:///src/').pathname.slice(1);
    const pattern = path.replaceAll('.', '\\.').replaceAll('**/', '<klasörler>').replaceAll('*', '[^/]*').replaceAll('<klasörler>', '(?:[^/]+/)*');
    return new RegExp(`^${pattern}$`);
  });
  const files = ['src', 'scripts'].flatMap((folder) =>
    readdirSync(new URL(`${folder}/`, root), { recursive: true }).map((name) => `${folder}/${name.replaceAll('\\', '/')}`),
  );

  it('test dosyaları ve yardımcıları taranmaz (örnek sınıflar pakete girmez), öteki dosyalar taranır', () => {
    const isTest = (name) => /\.(?:test|testHelper)\.(?:tsx?|mjs)$/.test(name);
    expect(files.filter(isTest).length).toBeGreaterThan(50);
    expect(files.filter((name) => ignored.some((pattern) => pattern.test(name)))).toEqual(files.filter(isTest));
  });
});

// Bir metindeki hareket kullanımları.
const motionIn = (text) => text.match(/\btransition|\banimate-|@keyframes/gi) ?? [];

describe('hareket', () => {
  it('bileşenlerde geçiş ve canlandırma yok', () => {
    const files = readdirSync(new URL('src/', root), { recursive: true })
      .map((name) => name.replaceAll('\\', '/'))
      .filter((name) => /\.(tsx?|css)$/.test(name) && !/\.(test|testHelper)\.tsx?$/.test(name) && name !== 'theme.css');
    expect(files.length).toBeGreaterThan(50);
    const found = files.flatMap((name) => motionIn(readFileSync(new URL(`src/${name}`, root), 'utf8')).map((word) => `${name}: ${word}`));
    expect(found).toEqual([]);
  });

  it("theme.css'te yalnızca hareketi azaltan kuralda geçer", () => {
    const outside = readRules().filter(({ parents }) => !parents.includes('@media (prefers-reduced-motion: reduce)'));
    expect(outside.length).toBeGreaterThan(10);
    const found = outside.flatMap(({ selector, declarations }) => motionIn([selector, ...Object.entries(declarations).flat()].join(' ')));
    expect(found).toEqual([]);
  });

  it('tarama geçişi, canlandırmayı ve kareleri tanır', () => {
    for (const text of ['className="transition-colors"', "'active:animate-pulse'", '@keyframes parla {', 'transition: opacity 1s']) {
      expect(motionIn(text), text).toHaveLength(1);
    }
  });
});
