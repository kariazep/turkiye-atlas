// Widget'ın koyu harita resminin renkleri: koyu takımın değerleridir, hangi takım seçili olursa olsun değişmez.
import { describe, expect, it } from 'vitest';
import { fakePainter } from '../../src/lib/share/card.testHelper.ts';
import { widgetMaps } from '../../src/lib/widget/mapImage.ts';
import { PALETTE_SELECTORS, paletteOf, readRules, ruleOf } from './themeCss.testHelper.mjs';

const PREFIX = '--widget-dark-';
const colors = Object.fromEntries(
  Object.entries(ruleOf(':root'))
    .filter(([name]) => name.startsWith(PREFIX))
    .map(([name, value]) => [name.slice(PREFIX.length), value]),
);

// Takım seçiliyken kök öğede geçerli olan değişkenler.
const variablesOf = (theme) => ({ ...ruleOf('@theme'), ...ruleOf(':root'), ...ruleOf(PALETTE_SELECTORS[theme]) });

describe("widget'ın koyu haritası", () => {
  it('zemin, ikincil zemin ve vurgu koyu takımınkidir; tek ek renk il sınırıdır', () => {
    const { outline, ...shared } = colors;
    const { paper, 'paper-alt': paperAlt, accent } = paletteOf('dark');
    expect(shared).toEqual({ paper, 'paper-alt': paperAlt, accent });
    expect(outline).toBe('#55635b');
  });

  it('yalnızca kök öğede bir kez tanımlanır', () => {
    const owners = readRules().filter(({ declarations }) => Object.keys(declarations).some((name) => name.startsWith('--widget-')));
    expect(owners.map(({ selector }) => selector)).toEqual([':root']);
  });

  it('iki resim uygulamanın temasından bağımsızdır: açık resim kartın, koyu resim bu dört rengi kullanır', async () => {
    const drawnIn = async (theme) => {
      const variables = variablesOf(theme);
      const { deps, calls } = fakePainter((name) => variables[name] ?? '');
      const { light, dark } = widgetMaps([23, 44], deps);
      await light.paint();
      const lightCalls = calls.splice(0);
      await dark.paint();
      const used = (list) => [...new Set(list.flatMap(({ name, fillStyle, strokeStyle }) => (name === 'fill' ? [fillStyle] : name === 'stroke' ? [strokeStyle] : [])))].sort();
      return { names: [light.name, dark.name], light: used(lightCalls), dark: used(calls) };
    };
    const expected = await drawnIn('light');
    const root = ruleOf(':root');
    expect(expected.light).toEqual(['accent', 'outline', 'paper', 'paper-alt'].map((name) => root[`--card-${name}`]).sort());
    expect(expected.dark).toEqual(Object.values(colors).sort());
    for (const theme of ['lightHigh', 'dark', 'darkHigh']) {
      expect(await drawnIn(theme), theme).toEqual(expected);
    }
  });
});
