// Yazıyla büyüyen kaplar (İller'in plaka sütunu; Defterim, gezi sayfası ile yıl özetinin paylaştığı sayaç ızgarası) ve
// genişliğe göre küçülen il adı başlığı.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SAMPLE_TRIP_JOURNAL } from '../lib/journal/sampleJournal.testHelper';
import { readyState } from '../lib/journal/controller';
import { JournalProvider } from '../lib/journal/react';
import { tripSummary } from '../lib/journal/trips';
import { atlasByPlate } from '../data/atlas/index.ts';
import { provinces } from '../data/provinces';
import { DEFAULT_SECTION } from '../lib/route';
import { JournalScreen } from './JournalScreen';
import { ProvincePassportScreen } from './ProvincePassportScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { TripBody } from './trips/TripBody';
import { YearScreen } from './YearScreen';
import { classesOf, descendants, parseMarkup } from './a11yRules.testHelper';

const draw = (node: React.ReactNode) =>
  parseMarkup(renderToStaticMarkup(<JournalProvider initialState={readyState(SAMPLE_TRIP_JOURNAL)}>{node}</JournalProvider>));

describe('plaka sütunu', () => {
  it('genişliği yazıyla büyüyen w-plate’tir, sabit w-8 değildir; iki hane bölünmez', () => {
    const plates = descendants(draw(<ProvincesScreen />)).filter(({ attrs }) => attrs['aria-label']?.startsWith('Plaka '));
    expect(plates).toHaveLength(81);
    for (const plate of plates) {
      const classes = classesOf(plate);
      expect(classes).toEqual(expect.arrayContaining(['w-plate', 'shrink-0', 'text-body', 'wrap-normal']));
      expect(classes.filter((name) => /^w-(?!plate$)/.test(name))).toEqual([]);
    }
  });
});

describe('sayaç ızgarası', () => {
  const gridOf = (node: React.ReactNode) => {
    const grids = descendants(draw(node)).filter((item) => item.tag === 'dl');
    expect(grids).toHaveLength(1);
    return classesOf(grids[0]);
  };

  it('Defterim, gezi sayfası ve yıl özeti aynı ızgarayı kullanır; sütun sayısı sabit değildir, dikey dolgu ekranındır', () => {
    const [id] = Object.keys(SAMPLE_TRIP_JOURNAL.trips ?? {});
    const summary = tripSummary(SAMPLE_TRIP_JOURNAL, id, atlasByPlate)!;
    const journal = gridOf(<JournalScreen />);
    const trip = gridOf(<TripBody journal={SAMPLE_TRIP_JOURNAL} summary={summary} />);
    const year = gridOf(<YearScreen year={2026} today={() => new Date('2026-12-30T12:00:00')} />);
    const padding = (classes: string[]) => classes.filter((name) => /^p[tby]-/.test(name));
    const shared = (classes: string[]) => classes.filter((name) => !/^p[tby]-/.test(name));
    expect([journal, trip, year].map(padding)).toEqual([['pb-5'], ['pb-5'], ['pt-4']]);
    expect(shared(trip)).toEqual(shared(journal));
    expect(shared(year)).toEqual(shared(journal));
    expect(journal).toEqual(expect.arrayContaining(['grid', 'grid-cols-counters', 'text-meta', 'px-margin', 'gap-1']));
    for (const classes of [journal, trip, year]) {
      expect(classes.filter((name) => /^grid-cols-\d/.test(name))).toEqual([]);
    }
  });
});

describe('il adı başlığı', () => {
  const province = provinces.find(({ name }) => name === 'Kahramanmaraş')!;

  it.each([
    ['il sayfası', <ProvinceScreen province={province} section={DEFAULT_SECTION} />],
    ['pasaport sayfası', <ProvincePassportScreen province={province} />],
  ])('%s başlığa adın genişliğini verir', (_screen, node) => {
    const headings = descendants(draw(node)).filter((item) => item.tag === 'h1');
    expect(headings).toHaveLength(1);
    expect(headings[0].attrs.style).toBe('--title-word-em:8.24');
    expect(classesOf(headings[0])).toEqual(expect.arrayContaining(['title-word-fit', 'text-title', 'wrap-anywhere']));
  });
});
