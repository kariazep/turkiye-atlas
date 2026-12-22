// theme.css'i diskten okuyup seçici seçici ayıran küçük okuyucu; yalnızca testler kullanır (Vitest, src/ içinden
// içe aktarılan CSS'i boşaltır). Genel bir CSS ayrıştırıcısı değildir: yalnızca bu dosyanın biçimini tanır.
import { readFileSync } from 'node:fs';

// Yorumlar atılır: açıklamadaki renk ya da kural kullanım değildir.
export const themeCss = readFileSync(new URL('../../src/theme.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

export const PALETTE_SELECTORS = {
  light: '@theme',
  lightHigh: ":root[data-contrast='high']",
  dark: ":root[data-theme='dark']",
  darkHigh: ":root[data-theme='dark'][data-contrast='high']",
};

// Bütün kurallar: seçici (ya da @kural), içinde durduğu @kurallar ve doğrudan bildirimleri.
export function readRules(css = themeCss) {
  const rules = [];
  const open = [];
  let text = '';
  for (const char of css) {
    if (char === '{') {
      const rule = { selector: text.split(';').at(-1).trim().replace(/\s+/g, ' '), parents: open.map((item) => item.selector), declarations: {} };
      rules.push(rule);
      open.push(rule);
      text = '';
    } else if (char === '}' || (char === ';' && open.length > 0)) {
      const colon = text.indexOf(':');
      if (colon > 0) {
        open.at(-1).declarations[text.slice(0, colon).trim()] = text.slice(colon + 1).trim();
      }
      if (char === '}') {
        open.pop();
      }
      text = '';
    } else {
      text += char;
    }
  }
  return rules;
}

// Aynı seçicinin iki kez yazılması ikinci bir kaynak olurdu; tek kural beklenir.
export function ruleOf(selector, parents = null) {
  const found = readRules().filter(
    (rule) => rule.selector === selector && (parents === null || JSON.stringify(rule.parents) === JSON.stringify(parents)),
  );
  if (found.length !== 1) {
    throw new Error(`theme.css: "${selector}" için ${found.length} kural var, 1 olmalı`);
  }
  return found[0].declarations;
}

// Bir takımın renkleri: { paper: '#f3eddf', … }
export function paletteOf(name) {
  return Object.fromEntries(
    Object.entries(ruleOf(PALETTE_SELECTORS[name]))
      .filter(([property]) => property.startsWith('--color-'))
      .map(([property, value]) => [property.slice('--color-'.length), value]),
  );
}
