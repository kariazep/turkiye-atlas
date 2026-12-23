// Paylaşım kartının renkleri: açık takımın değerleridir, hangi takım seçili olursa olsun değişmez.
import { describe, expect, it } from 'vitest';
import { fakePainter, measureText } from '../../src/lib/share/card.testHelper.ts';
import { renderCard } from '../../src/lib/share/cardPainter.ts';
import { cardScene } from '../../src/lib/share/cardScene.ts';
import { PALETTE_SELECTORS, paletteOf, readRules, ruleOf } from './themeCss.testHelper.mjs';

const cardColors = Object.fromEntries(
  Object.entries(ruleOf(':root'))
    .filter(([name]) => name.startsWith('--card-'))
    .map(([name, value]) => [name.slice('--card-'.length), value]),
);
const CONTENT = {
  kind: 'trip',
  kicker: 'GEZİM',
  title: 'Karadeniz 2026',
  note: 'Boyalı iller: bu gezide gittiklerim.',
  stats: [{ value: 3, label: 'il' }],
  stamps: [53],
  provinces: [8, 53, 61],
};

// Takım seçiliyken kök öğede geçerli olan değişkenler.
const variablesOf = (theme) => ({ ...ruleOf('@theme'), ...ruleOf(':root'), ...ruleOf(PALETTE_SELECTORS[theme]) });

describe('paylaşım kartının renkleri', () => {
  it('açık takımın değerlerine eşittir; tek ek renk il sınırıdır', () => {
    const { outline, ...shared } = cardColors;
    const light = paletteOf('light');
    expect(Object.keys(shared).sort()).toEqual(['accent', 'divider', 'ink', 'ink-muted', 'on-accent', 'paper', 'paper-alt']);
    expect(shared).toEqual(Object.fromEntries(Object.keys(shared).map((name) => [name, light[name]])));
    expect(outline).toBe('#b9ab8d');
  });

  it('yalnızca kök öğede bir kez tanımlanır: takımlar değiştirmez, sınıf üretilmez', () => {
    const owners = readRules().filter(({ declarations }) => Object.keys(declarations).some((name) => name.startsWith('--card-')));
    expect(owners.map(({ selector }) => selector)).toEqual([':root']);
  });

  it('koyu temada ve yüksek karşıtlıkta aynı kart çizilir', async () => {
    const cardIn = async (theme) => {
      const variables = variablesOf(theme);
      const { deps, calls } = fakePainter((name) => variables[name] ?? '');
      await renderCard(CONTENT, deps);
      return calls;
    };
    const light = await cardIn('light');
    expect(light.length).toBeGreaterThan(100);
    for (const theme of ['lightHigh', 'dark', 'darkHigh']) {
      expect(variablesOf(theme)['--color-divider'], theme).not.toBe(cardColors.divider);
      expect(await cardIn(theme), theme).toEqual(light);
    }
  });

  it('kart bu renklerin hepsini kullanır, başkasını kullanmaz', () => {
    const used = cardScene(CONTENT, measureText).shapes.flatMap(({ fill, stroke, color }) => [fill, stroke, color]);
    expect([...new Set(used)].filter((name) => name !== undefined).sort()).toEqual(Object.keys(cardColors).sort());
  });
});
