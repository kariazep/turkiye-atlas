// Yalnızca testlerin kullandığı yardımcı: üst satırdaki arama düğmesinin beklentileri (F1-07). search.test.tsx ve
// preparing.test.tsx aynı beklentileri bu işlevle dener; uygulama kodundan içe aktarılmaz.
import { expect } from 'vitest';
import { strings } from '../strings';

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

function mainRegion(markup: string): string {
  const start = markup.indexOf('<main');
  const end = markup.indexOf('</main>');
  expect(start).toBeGreaterThanOrEqual(0);
  return markup.slice(start, end);
}

// Kayıt sayfasının altındaki ilçe bağlantısı da Ara'yı açar; arama düğmesi değildir, sayılmaz.
const DISTRICT_LINK = /<a [^>]*>[^<]* ilçesinde \d+ kayıt daha<\/a>/g;

function searchLinks(markup: string): string[] {
  const rest = markup.replace(DISTRICT_LINK, '');
  return [...rest.matchAll(/<a [^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes('href="#/ara"'));
}

// Üstte tek arama bağlantısı (#/ara, adı "Ara", büyüteç, renk temadan), başlıktan önce; alt gezinme dört sekme.
export function expectSearchButton(markup: string): void {
  const main = mainRegion(markup);
  const links = searchLinks(main);
  expect(links).toHaveLength(1);
  expect(links[0]).toContain(`aria-label="${esc(strings.nav.search)}"`);
  expect(links[0]).toContain('size-touch');
  expect(links[0]).toContain('text-ink');
  const anchor = /<a [^>]*href="#\/ara"[^>]*>([\s\S]*?)<\/a>/.exec(main)?.[1] ?? '';
  expect(anchor).toContain('<svg aria-hidden="true"');
  expect(anchor).toContain('stroke="currentColor"');
  expect(anchor).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  // Düğme başlık satırının üstündeki satırdadır; başlık altına girmez.
  expect(main.indexOf('href="#/ara"')).toBeLessThan(main.indexOf('<h1'));
  // Alt gezinme dört sekme olarak kalır; arama sekme değildir.
  const nav = /<nav data-bottom-nav=""[^>]*>[\s\S]*?<\/nav>/.exec(markup)?.[0] ?? '';
  expect([...nav.matchAll(/<a [^>]*>/g)]).toHaveLength(4);
  expect(nav).not.toContain('#/ara');
}
