// F1-06 Harita ekranı: boyanan iller, "x/81 İL" sayacı, il sayfasına bağlantılar, alt gezinme.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { provinces } from '../data/provinces';
import { turkeyMap } from '../data/turkeyMap';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, removeVisit, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { strings } from '../strings';
import { MapScreen } from './MapScreen';

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

// Konum sağlayıcısı olmadan çizilir: harita konum istemez.
function render(node: ReactNode, state: JournalState): string {
  return renderToStaticMarkup(<JournalProvider initialState={state}>{node}</JournalProvider>);
}

interface ProvinceShape {
  plate: number;
  href: string;
  label: string;
  className: string;
}

// Her il: <a href aria-label><path data-plate class/></a>.
function shapes(markup: string): ProvinceShape[] {
  return [...markup.matchAll(/<a href="([^"]*)" aria-label="([^"]*)"><path ([^>]*)><\/path><\/a>/g)].map((m) => ({
    href: m[1],
    label: m[2],
    plate: Number(/data-plate="(\d+)"/.exec(m[3])?.[1]),
    className: /class="([^"]*)"/.exec(m[3])?.[1] ?? '',
  }));
}

function svgRegion(markup: string): string {
  const match = /<svg viewBox="[^"]*" role="group"[\s\S]*?<\/svg>/.exec(markup);
  expect(match).not.toBeNull();
  return match?.[0] ?? '';
}

const KALE = '23-harput-kalesi';
const KOFTE = '23-harput-koftesi';
const elazigMarked: Journal = addVisit(EMPTY_JOURNAL, 'yer', KALE, '2026-10-01');

describe('Harita ekranı', () => {
  it('hiç işaret yokken: 81 il yolu, hiçbiri boyalı değil, "0/81 İL" ve boş metin', () => {
    const markup = render(<MapScreen />, readyState(EMPTY_JOURNAL));
    const list = shapes(markup);
    expect(list).toHaveLength(81);
    expect(svgRegion(markup).match(/<path /g)).toHaveLength(81);
    expect(list.map((shape) => shape.plate)).toEqual(provinces.map((province) => province.plate));
    for (const shape of list) {
      expect(shape.className).toContain('fill-paper-alt');
      expect(shape.className).not.toContain('fill-accent');
    }
    expect(markup).not.toContain('fill-accent');
    expect(markup).toContain(`>${esc('0/81 İL')}</p>`);
    expect(markup).toContain(esc(strings.map.empty));
    expect(strings.map.empty).toBe(
      'Henüz işaretlediğin bir il yok. Gittiğin yeri ya da yediğin lezzeti işaretleyince il boyanır.',
    );
    expect(markup).not.toContain(esc('iz bıraktın'));
  });

  it('başlık "Harita", geri düğmesi yok, kaynak satırı görünür', () => {
    const markup = render(<MapScreen />, readyState(EMPTY_JOURNAL));
    expect(markup).toContain(`>${esc(strings.map.title)}</h1>`);
    expect(strings.map.title).toBe('Harita');
    expect(markup).not.toContain(`aria-label="${esc(strings.nav.back)}"`);
    expect(markup).toContain(`>${esc('Harita: Natural Earth (kamu malı)')}</p>`);
  });

  it("Elazığ'da bir kayıt işaretliyken yalnızca 23 boyanır; \"1/81 İL\" ve özet cümlesi", () => {
    const markup = render(<MapScreen />, readyState(elazigMarked));
    const list = shapes(markup);
    expect(list).toHaveLength(81);
    const painted = list.filter((shape) => shape.className.includes('fill-accent'));
    expect(painted.map((shape) => shape.plate)).toEqual([23]);
    expect(list.filter((shape) => shape.className.includes('fill-paper-alt'))).toHaveLength(80);
    expect(markup).toContain(`>${esc('1/81 İL')}</p>`);
    expect(markup).toContain(esc('81 ilden 1 tanesinde iz bıraktın.'));
    expect(markup).not.toContain(esc(strings.map.empty));
  });

  it('aynı ilde birden çok işaret tek il sayılır; işaret kaldırılınca boya gider', () => {
    const twoMarks = addVisit(elazigMarked, 'lezzet', KOFTE, '2026-10-05');
    const markup = render(<MapScreen />, readyState(twoMarks));
    expect(markup).toContain(`>${esc('1/81 İL')}</p>`);
    expect(shapes(markup).filter((shape) => shape.className.includes('fill-accent'))).toHaveLength(1);
    const cleared = removeVisit(removeVisit(twoMarks, 'yer', KALE, 0), 'lezzet', KOFTE, 0);
    const after = render(<MapScreen />, readyState(cleared));
    expect(after).toContain(`>${esc('0/81 İL')}</p>`);
    expect(after).not.toContain('fill-accent');
  });

  it('atlasta olmayan bir kaydın işareti ili boyamaz', () => {
    const ghost = addVisit(EMPTY_JOURNAL, 'yer', '06-olmayan-yer', '2026-10-01');
    const markup = render(<MapScreen />, readyState(ghost));
    expect(markup).not.toContain('fill-accent');
    expect(markup).toContain(`>${esc('0/81 İL')}</p>`);
  });

  it('her il kendi il sayfasına bağlantıdır; erişilebilir ad il adı ve işaret durumu', () => {
    const markup = render(<MapScreen />, readyState(elazigMarked));
    for (const shape of shapes(markup)) {
      expect(shape.href).toBe(`#/il/${shape.plate}`);
      const name = provinces[shape.plate - 1].name;
      expect(shape.label).toBe(esc(shape.plate === 23 ? `${name}, işaretli` : name));
    }
    expect(strings.map.provinceLabel('Elazığ', true)).toBe('Elazığ, işaretli');
    expect(strings.map.provinceLabel('Elazığ', false)).toBe('Elazığ');
  });

  it('SVG verideki viewBox ile, tam genişlikte; çizgi ölçekten bağımsız ve renkler temadan', () => {
    const svg = svgRegion(render(<MapScreen />, readyState(elazigMarked)));
    expect(svg).toContain(`viewBox="${turkeyMap.viewBox}"`);
    expect(svg).toMatch(/^<svg [^>]*class="block h-auto w-full"/);
    // 81 il ve üstte gidilmiş tek ilin (23) sınırı.
    expect(svg.match(/vector-effect="non-scaling-stroke"/g)).toHaveLength(82);
    expect(svg.match(/stroke-map-border(?!-)/g)).toHaveLength(80);
    expect(svg.match(/stroke-map-border-visited/g)).toHaveLength(2);
    expect(svg).not.toContain('stroke-divider');
    expect(svg).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(svg).not.toContain('fill="');
  });

  it('ek bilgi satırları ve sayaç metinleri kart metniyle aynı', () => {
    expect(strings.map.countLabel(12)).toBe('12/81 İL');
    expect(strings.map.summary(12)).toBe('81 ilden 12 tanesinde iz bıraktın.');
    expect(strings.map.source).toBe('Harita: Natural Earth (kamu malı)');
    expect(strings.nav.map).toBe('Harita');
  });

  it('defter yüklenirken yalnızca başlık: sayaç ve boyanmamış harita görünmez', () => {
    const markup = render(<MapScreen />, LOADING_STATE);
    expect(markup).toContain(`>${esc(strings.map.title)}</h1>`);
    expect(markup).not.toContain('/81 İL');
    expect(markup).not.toContain('<svg viewBox="0 0 1000');
  });

  it('alt gezinmede Harita etkin', () => {
    const markup = render(<MapScreen />, readyState(EMPTY_JOURNAL));
    const nav = /<nav data-bottom-nav=""[^>]*>[\s\S]*?<\/nav>/.exec(markup)?.[0] ?? '';
    const current = [...nav.matchAll(/<a [^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes('aria-current="page"'));
    expect(current).toHaveLength(1);
    expect(current[0]).toContain('href="#/harita"');
  });
});
