// Kaynak dosyalardan okunan erişilebilirlik kuralları: sayfa dili, tek hareket ve testlerdeki örnek sınıfların
// pakete girmemesi.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readRules, themeCss } from './themeCss.testHelper.mjs';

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

// Bir metindeki hareket kullanımları: geçiş, canlandırma, kareler ve yumuşak kaydırma; sınıf, CSS bildirimi, React stili
// ve betikten çağrı biçimleriyle. Canlandırma sınıfı adıyla döner.
const motionIn = (text) =>
  text.match(
    /\btransition|view-?transition|\banimate-(?:\[[^\]]*\]|[\w-]+)|\banimation|\.animate\(|@keyframes|\bscroll-smooth|\bscroll-behavior|\bscrollBehavior|\bbehavior:\s*['"]smooth/gi,
  ) ?? [];

// Uygulamadaki tek canlandırma ve onu kullanabilen dosyalar (src/ altında).
const ANIMATION = 'animate-stamp-press';
const ANIMATED_FILES = ['components/CelebrationSheet.tsx', 'components/Mark.tsx'];

// Bileşende izin verilmeyen kullanımlar.
const componentProblems = (name, text) =>
  motionIn(text)
    .filter((word) => word !== ANIMATION || !ANIMATED_FILES.includes(name))
    .map((word) => `${name}: ${word}`);

// theme.css'te izin verilenler: iki azaltma kuralının bildirimleri, tek canlandırmanın adı ve kareleri.
const REDUCING = (rule) =>
  rule.parents.includes('@media (prefers-reduced-motion: reduce)') || rule.selector.startsWith(":root[data-motion='reduced'],");
const THEME_ALLOWED = [`--${ANIMATION}`, '@keyframes stamp-press'];
const themeProblems = (css) =>
  readRules(css)
    .filter((rule) => !REDUCING(rule))
    .flatMap(({ selector, declarations }) => [selector, ...Object.entries(declarations).map(([name, value]) => (THEME_ALLOWED.includes(name) ? name : `${name}: ${value}`))])
    .filter((text) => !THEME_ALLOWED.includes(text) && motionIn(text).length > 0);

// Uygulamanın kaynak dosyaları: theme.css ve testler dışında.
const sources = readdirSync(new URL('src/', root), { recursive: true })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => /\.(tsx?|css)$/.test(name) && !/\.(test|testHelper)\.tsx?$/.test(name) && name !== 'theme.css')
  .map((name) => [name, readFileSync(new URL(`src/${name}`, root), 'utf8')]);

describe('hareket', () => {
  it('bileşenlerde mühür basışı dışında geçiş ve canlandırma yok; o da yalnızca izinli dosyalarda', () => {
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.flatMap(([name, text]) => componentProblems(name, text))).toEqual([]);
  });

  it('izinli dosyaların her biri canlandırmayı bir kez yazar', () => {
    const uses = sources.flatMap(([name, text]) => motionIn(text).map(() => name));
    expect(uses.sort()).toEqual(ANIMATED_FILES);
  });

  it("theme.css'te yalnızca mühür basışı ve hareketi azaltan iki kural vardır", () => {
    expect(readRules().filter(REDUCING)).toHaveLength(2);
    expect(themeProblems(themeCss)).toEqual([]);
  });

  it('kare tanımı, geçiş ya da başka canlandırma eklenirse tarama yakalar', () => {
    const [allowed] = ANIMATED_FILES;
    const text = sources.find(([name]) => name === allowed)?.[1];
    expect(componentProblems(allowed, text)).toEqual([]);
    for (const [added, found] of [
      ['@keyframes parla { to { opacity: 0 } }', '@keyframes'],
      ['className="transition-colors"', 'transition'],
      ['className="animate-pulse"', 'animate-pulse'],
      ['className="animate-stamp-press-2"', 'animate-stamp-press-2'],
    ]) {
      expect(componentProblems(allowed, `${text}\n${added}`), added).toEqual([`${allowed}: ${found}`]);
    }
    // İzinli ad, izinli olmayan dosyada.
    expect(componentProblems('components/RecordRow.tsx', `className="${ANIMATION}"`)).toEqual([`components/RecordRow.tsx: ${ANIMATION}`]);
    for (const [added, found] of [
      ['@keyframes parla { to { opacity: 0; } }', ['@keyframes parla']],
      ['.satir { transition: opacity 1s; }', ['transition: opacity 1s']],
      ['.satir { animation: stamp-press 1s; }', ['animation: stamp-press 1s']],
      ['html { scroll-behavior: smooth; }', ['scroll-behavior: smooth']],
    ]) {
      expect(themeProblems(`${themeCss}\n${added}`), added).toEqual(found);
    }
    expect(themeProblems(themeCss.replace(`--${ANIMATION}:`, `--animate-parla: parla 1s;\n--${ANIMATION}:`))).toEqual(['--animate-parla: parla 1s']);
  });

  it('tarama hareketin bütün yazılışlarını tanır', () => {
    for (const text of [
      'className="transition-colors"',
      'className="transition"',
      "'active:animate-pulse'",
      'className="animate-[parla_1s]"',
      'className="[animation:parla_1s]"',
      'className="[transition:opacity_1s]"',
      'className="motion-safe:scroll-smooth"',
      'className="[scroll-behavior:smooth]"',
      '@keyframes parla {',
      'transition: opacity 1s',
      "style={{ animationName: 'parla' }}",
      "style={{ scrollBehavior: 'smooth' }}",
      'row.animate([], 200)',
      "scrollIntoView({ behavior: 'smooth' })",
      'document.startViewTransition(',
    ]) {
      expect(motionIn(text), text).toHaveLength(1);
    }
    expect(motionIn("scrollIntoView({ block: 'center' })")).toEqual([]);
  });
});

// Liste renginin kullanımları: sınıf, değişken ya da adı çalışırken kurulan sınıf.
const LIST_COLORS = ['navy', 'pine', 'mustard', 'purple', 'teal', 'brown'];
const listColorsIn = (text) => text.match(new RegExp(`[\\w-]*\\blist-(?:${LIST_COLORS.join('|')}|\\$\\{)`, 'g')) ?? [];

describe('liste renkleri', () => {
  it('yalnızca listenin karesinde, zemin olarak kullanılır: yazıda, çizgide ve başka dosyada geçmez', () => {
    const uses = sources.flatMap(([name, text]) => listColorsIn(text).map((use) => `${name}: ${use}`));
    expect(uses).toEqual(LIST_COLORS.map((color) => `components/ListSwatch.tsx: bg-list-${color}`));
    // theme.css'te de yalnızca tanımlanır, bir kuralda kullanılmaz.
    expect(themeCss).not.toContain('var(--color-list-');
  });

  it('tarama başka kullanımları yakalar', () => {
    for (const [text, found] of [
      ['className="text-list-navy"', 'text-list-navy'],
      ['className="active:border-list-teal/50"', 'border-list-teal'],
      ["style={{ color: 'var(--color-list-pine)' }}", '--color-list-pine'],
      ['className={`fill-list-${color}`}', 'fill-list-${'],
    ]) {
      expect(listColorsIn(text), text).toEqual([found]);
    }
  });
});
