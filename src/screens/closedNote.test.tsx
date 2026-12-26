// Kapandı notu ekranlarda: kayıt sayfasındaki düğme, etiket ve duyuru; satırlardaki etiket; "Nerede yenir"; rotadaki durak.
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { all, choose, nameOf, openApp, shown, tap, target, manageApps, wait, write } from './app.testHelper';
import { enterAddress, page } from './dom.testHelper';
import { atlasByPlate } from '../data/atlas/index.ts';
import { venuesForFood } from '../data/atlas/lookup';
import { EMPTY_JOURNAL, MAX_CLOSED, type Journal } from '../lib/journal/model';
import { strings } from '../strings';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));

const { closedNote: text, reportIssue, allVenuesClosed } = strings.record;
const [CASTLE, LAKE, KEBAN, OWN] = ['yer:23-harput-kalesi', 'yer:23-hazar-golu', 'yer:23-keban-baraji', 'yer:kmja3kb12'];
const CASTLE_HASH = '#/il/23/yer/23-harput-kalesi';
const OWN_HASH = '#/il/23/yer/kmja3kb12';
const NAME = 'Harput Kalesi';
const [LIST, TRIP] = ['lmja3k9z0', 'gmja3k2x1'];
// Yalnızca mekânı olan iki lezzet: iki mekânlı ve tek mekânlı.
const [KOFTE, PATILA] = ['23-harput-koftesi', '23-patila'];
const venuesOf = (food: string) => venuesForFood(atlasByPlate[23], food);

const journal: Journal = {
  ...EMPTY_JOURNAL,
  own: { [OWN]: { name: 'Dedemin bağı', province: 23, lat: 38.44512, lon: 39.3124 } },
  lists: { [LIST]: { name: 'Kaleler', color: 'navy', items: [CASTLE, OWN] } },
  trips: { [TRIP]: { name: 'Aralık', start: '2026-12-20', end: '2026-12-25', route: { stops: [LAKE, CASTLE, KEBAN], manual: true } } },
  entries: { [CASTLE]: { visits: [{ date: '2026-12-21', rating: 4 }] }, [LAKE]: { wish: '2026-12-01' } },
};
const closedJournal: Journal = { ...journal, closed: [CASTLE] };

manageApps();

const live = () => all('p').find((node) => node.attributes.get('aria-live') === 'polite')?.textContent;
const reportHref = () => target(reportIssue)?.attributes.get('href');
const rowOf = (name: string) => all('li').find((node) => node.querySelector('a')?.textContent.includes(name))?.textContent;
// Uygulamanın kendi beklemesi olmadan tek dokunuş.
const quickTap = (name: string) => act(async () => void target(name)?.dispatch('click'));

describe('kayıt sayfası', () => {
  it.each([
    ['atlasın kaydı', CASTLE_HASH, CASTLE],
    ['kendi yerin', OWN_HASH, OWN],
  ])('%s: dokununca işaretlenir ve kaydedilir, yeniden dokununca kalkar; düğme aynıdır, odak yerinde kalır, yeni hâl okunur', async (_, hash, key) => {
    const { journal: current, onDisk } = await openApp(hash, { journal });
    expect(shown()).not.toContain(text.tag);
    expect(live()).toBe('');
    const button = target(text.mark);
    await tap(text.mark);
    expect(current()).toEqual({ ...journal, closed: [key] });
    expect(onDisk()).toEqual(current());
    expect(shown()).toContain(text.tag);
    expect(all('p').map(({ textContent }) => textContent)).toContain(text.hint);
    expect(target(text.unmark)).toBe(button);
    expect(page.activeElement).toBe(button);
    expect(live()).toBe(`${text.tag}. ${text.hint}`);
    await tap(text.unmark);
    expect(current()).toStrictEqual(journal);
    expect(onDisk()).toStrictEqual(journal);
    expect(shown()).not.toContain(text.tag);
    expect(shown()).not.toContain(text.hint);
    expect(page.activeElement).toBe(button);
    expect(live()).toBe(text.unmarked);
  });

  it('düğme “Hata bildir”in üstündedir; adresi işaretli ve işaretsiz kayıtta birebir aynıdır', async () => {
    await openApp(CASTLE_HASH, { journal });
    const names = () => page.descendants().filter(({ nodeName }) => /^(A|BUTTON)$/.test(nodeName)).map(nameOf);
    const before = reportHref();
    expect(before).toMatch(/^https:\/\/github\.com\//);
    expect(names().indexOf(reportIssue)).toBe(names().indexOf(text.mark) + 1);
    await tap(text.mark);
    expect(names().indexOf(reportIssue)).toBe(names().indexOf(text.unmark) + 1);
    expect(reportHref()).toBe(before);
  });

  it('çift dokunuşun ikincisi işareti geri almaz, kayan bağlantıya da işlemez', async () => {
    const { journal: current } = await openApp(CASTLE_HASH, { journal });
    await quickTap(text.mark);
    await quickTap(text.unmark);
    expect(current().closed).toEqual([CASTLE]);
    await tap(text.unmark);
    await quickTap(text.mark);
    expect(current().closed).toEqual([CASTLE]);
    await wait(500);
    await quickTap(text.unmark);
    const prevented: boolean[] = [];
    const tapReport = () => act(async () => void prevented.push(target(reportIssue)?.dispatch('click').defaultPrevented ?? false));
    await tapReport();
    await wait(500);
    await tapReport();
    expect(prevented).toEqual([true, false]);
  });

  it('lezzette yoktur', async () => {
    await openApp('#/il/23/lezzet/23-patila', { journal });
    expect(target(text.mark)).toBeUndefined();
    expect(target(reportIssue)).toBeDefined();
  });

  it.each(['load-failed', 'migration-blocked'] as const)('%s: düğme yoktur; kaydetme kapalıyken not yine okunur', async (notice) => {
    await openApp(CASTLE_HASH, { journal: notice === 'load-failed' ? EMPTY_JOURNAL : closedJournal, notice });
    expect([target(text.mark), target(text.unmark)]).toEqual([undefined, undefined]);
    expect(target(reportIssue)).toBeDefined();
    expect(shown().includes(text.tag) && shown().includes(text.hint)).toBe(notice === 'migration-blocked');
  });

  it('500 notta düğme pasiftir, nedeni yazar; işaretli kayıtta kaldırılabilir', async () => {
    const others = Array.from({ length: MAX_CLOSED - 1 }, (_, index) => `mekan:x${1000 + index}`);
    await openApp(CASTLE_HASH, { journal: { ...journal, closed: [...others, 'yer:x1'] } });
    expect(target(text.mark)?.attributes.has('disabled')).toBe(true);
    expect(shown()).toContain(text.limit(MAX_CLOSED));
    const { journal: current } = await openApp(CASTLE_HASH, { journal: { ...journal, closed: [...others, CASTLE] } });
    await tap(text.unmark);
    expect(current().closed).toHaveLength(MAX_CLOSED - 1);
  });
});

describe('“Nerede yenir”', () => {
  it('kapandı dediğin mekân lezzetin sayfasında yoktur; hepsi kapandıysa nedeni yazar; işaret kalkınca döner', async () => {
    const [first, second] = venuesOf(KOFTE);
    const all = venuesOf(PATILA);
    const shownRows = () => all.map(({ name }) => rowOf(name) !== undefined);
    const last = all[all.length - 1];
    const { controller } = await openApp(`#/il/23/lezzet/${KOFTE}`, { journal: { ...journal, closed: [`mekan:${first.id}`] } });
    expect([rowOf(first.name), rowOf(second.name)]).toEqual([undefined, expect.stringContaining(second.name)]);
    await enterAddress(`#/il/23/lezzet/${PATILA}`);
    expect(all.length).toBeGreaterThan(1);
    expect(shownRows()).toEqual(all.map(() => true));
    // Açık mekân kaldıkça neden yazmaz; sonuncusu da kapanınca yazar.
    for (const [index, venue] of all.entries()) {
      expect(shown()).not.toContain(allVenuesClosed);
      await act(async () => controller.setClosed(`mekan:${venue.id}`, true));
      expect(shownRows()).toEqual(all.map((_, other) => other > index));
    }
    expect(shown()).toContain(allVenuesClosed);
    await act(async () => controller.setClosed(`mekan:${last.id}`, false));
    expect(shownRows()).toEqual(all.map((venue) => venue === last));
    expect(shown()).not.toContain(allVenuesClosed);
  });
});

describe('satırlar', () => {
  it('il listesinde, Ara’da, Defterim’de, listede, gezide ve takvimde etiketiyle durur; işaret kalkınca etiket de kalkar', async () => {
    const { controller } = await openApp('#/il/23', { journal: closedJournal });
    const screens: [string, () => Promise<void>][] = [
      ['il listesi', () => enterAddress('#/il/23')],
      ['Ara', async () => {
        await enterAddress('#/ara');
        await write('input', NAME);
        await wait(500);
      }],
      ['Defterim', () => enterAddress('#/defterim')],
      ['liste', () => enterAddress(`#/liste/${LIST}`)],
      ['gezi', () => enterAddress(`#/gezi/${TRIP}`)],
      ['takvim', async () => {
        const { calendar } = strings.trips;
        await enterAddress('#/geziler');
        await tap(calendar.calendar);
        await tap(calendar.daySpoken(21, 12, 2026, 1, ['Aralık']));
      }],
    ];
    for (const [name, open] of screens) {
      await open();
      expect(rowOf(NAME), name).toContain(text.tag);
    }
    await act(async () => controller.setClosed(CASTLE, false));
    for (const [name, open] of screens) {
      await open();
      expect(rowOf(NAME), name).toBeDefined();
      expect(rowOf(NAME), name).not.toContain(text.tag);
    }
  });

  it('kendi yerinin satırında iki söz birden yazar', async () => {
    await openApp(`#/liste/${LIST}`, { journal: { ...journal, closed: [OWN] } });
    expect(rowOf('Dedemin bağı')).toMatch(new RegExp(`${strings.ownPlace.tag}.*${text.tag}`));
  });
});

describe('rotadaki durak', () => {
  const { itinerary } = strings;
  const names = () => all('li').map((node) => node.querySelector('a')?.textContent ?? '').filter((name) => /Harput|Hazar|Keban/.test(name));

  it.each([
    ['Rotam', '#/rotam'],
    ['gezi rotası', `#/gezi/${TRIP}/rota`],
  ])('%s: görünmez olur ama dosyada durur; işlem yapılmadan işaret kalkarsa yerine döner', async (_, hash) => {
    const route = { stops: [LAKE, CASTLE, KEBAN], manual: true } as const;
    const { controller, journal: current, saved } = await openApp(hash, { journal, route });
    const before = names();
    expect(before).toHaveLength(3);
    await act(async () => controller.setClosed(CASTLE, true));
    expect(shown()).toContain('2 DURAK');
    expect(names().join()).not.toContain(NAME);
    expect([saved()?.stops, current().trips?.[TRIP].route?.stops]).toEqual([route.stops, route.stops]);
    await act(async () => controller.setClosed(CASTLE, false));
    expect(names()).toEqual(before);
  });

  it('sonraki rota işleminde düşer', async () => {
    const { saved } = await openApp('#/rotam', { journal: closedJournal, route: { stops: [LAKE, CASTLE, KEBAN] } });
    await choose(itinerary.starts.first);
    expect([...(saved()?.stops ?? [])].sort()).toEqual([LAKE, KEBAN].sort());
  });
});
