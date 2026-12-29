// Kendi yerinle yapılanlar: işaretleme, istek, puan, not, geri al, liste; rotadaki durağı; giriş yerlerinden form.
// Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { all, choose, nameOf, openApp, shown, tap, target, manageApps, values, wait, write } from './app.testHelper';
import { browserBack, enterAddress, page } from './dom.testHelper';
import { atlasByPlate } from '../data/atlas/index.ts';
import { atlasFor } from '../data/atlas/merged';
import { stopIndex } from '../data/atlas/stops';
import { EMPTY_JOURNAL, tripByDate, type Journal } from '../lib/journal/model';
import { SAMPLE_JOURNAL } from '../lib/journal/sampleJournal.testHelper';
import type { SavedRoute } from '../lib/prefs/savedRoute';
import { strings } from '../strings';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));

const { itinerary: text, mark, ownPlace } = strings;
const [OWN, HARPUT, HAZAR, KEBAN] = ['yer:kmja3kb12', 'yer:23-harput-kalesi', 'yer:23-hazar-golu', 'yer:23-keban-baraji'];
const OWN_HASH = '#/il/23/yer/kmja3kb12';
const own = { [OWN]: { name: 'Dedemin bağı', province: 23, district: 'Sivrice', lat: 38.44512, lon: 39.3124 } } as const;
const LIST = 'lmja3k9z0';
const TRIP = 'gmja3k2x1';

manageApps();

const open = (hash: string, world: Parameters<typeof openApp>[1] = {}) => openApp(hash, { journal: { ...EMPTY_JOURNAL, own }, ...world });

describe('işaretleme', () => {
  it('“Gittim” formu açar: puan ve not yazılır, ziyaret diskte durur; “Geri al” yalnızca onu siler', async () => {
    const { journal, onDisk } = await open(OWN_HASH, { journal: { ...EMPTY_JOURNAL, own, trips: { [TRIP]: { name: 'Aralık', start: '2026-12-20', end: '2026-12-25' } } } });
    await tap(mark.word.yer);
    expect(page.querySelector('dialog')?.textContent).toContain('Dedemin bağı');
    await act(async () => void all('button').find((node) => /4/.test(nameOf(node)) && page.querySelector('dialog')?.contains(node))?.dispatch('click'));
    await write('textarea', 'Üzüm bol.');
    await tap(mark.done);
    expect(journal().entries[OWN].visits).toEqual([{ date: '2026-12-23', rating: 4, note: 'Üzüm bol.' }]);
    expect(onDisk()).toEqual(journal());
    // Gezisi tarihten gelir.
    expect(tripByDate(journal(), '2026-12-23')).toBe(TRIP);
    expect(shown()).toContain('23.12.2026');
  });

  it('istek eklenir, kaldırılır ve geri alınır', async () => {
    const { journal } = await open(OWN_HASH);
    await tap(mark.wish.yer);
    expect(journal().entries[OWN]).toEqual({ wish: '2026-12-23' });
    await tap(strings.undo.action);
    expect(journal().entries[OWN]).toBeUndefined();
    expect(journal().own).toEqual(own);
  });

  it('liste satırının dairesinden de işaretlenir', async () => {
    const { journal } = await open('#/il/23');
    await tap(mark.markLabel('Dedemin bağı'));
    await tap(mark.word.yer);
    await tap(mark.done);
    expect(journal().entries[OWN].visits).toEqual([{ date: '2026-12-23' }]);
  });

  it('kayıt sayfasından listeye eklenir; listede görünür', async () => {
    const { journal } = await open(OWN_HASH, { journal: { ...EMPTY_JOURNAL, own, lists: { [LIST]: { name: 'Bağlar', color: 'pine' } } } });
    await tap(strings.lists.addToList);
    await act(async () => void all('button').find((node) => node.textContent.includes('Bağlar'))?.dispatch('click', true, 0));
    expect(journal().lists?.[LIST].items).toEqual([OWN]);
    await enterAddress(`#/liste/${LIST}`);
    expect(shown()).toContain('Dedemin bağı');
  });

  it('damgaya bir yer kalan ilde kendi yerini işaretlemek kutlama açmaz; atlasın yeri açar', async () => {
    const malatya: Journal = { ...SAMPLE_JOURNAL, own: { [OWN]: { name: 'Kayısı bahçesi', province: 44 } } };
    const { journal } = await open('#/il/44/yer/kmja3kb12', { journal: malatya });
    await tap(mark.word.yer);
    await tap(mark.done);
    expect(journal().entries[OWN].visits).toHaveLength(1);
    expect(shown()).not.toContain('Malatya tamam');
    const next = atlasByPlate[44].places.find(({ id }) => !journal().entries[`yer:${id}`]);
    await enterAddress(`#/il/44/yer/${next?.id}`);
    await tap(mark.word.yer);
    await tap(mark.done);
    expect(shown()).toContain('Malatya tamam');
  });
});

describe('rotadaki kendi yerin', () => {
  const wished = (...keys: string[]): Journal['entries'] => Object.fromEntries(keys.map((key) => [key, { wish: '2026-12-01' }]));
  const journal: Journal = { ...EMPTY_JOURNAL, own, entries: { ...wished(OWN, KEBAN, HAZAR), [HARPUT]: { visits: [{}] } } };
  const route: SavedRoute = { stops: [HARPUT, OWN, HAZAR] };
  const nameOfStop = (key: string) => stopIndex(atlasFor(journal)).get(key)?.name ?? key;

  it('her rota işleminden sonra durur: ekle, çıkar, taşı, sırala, başlangıç, gidilenleri çıkar', async () => {
    const { saved } = await open('#/rotam', { journal, route });
    expect(shown()).toContain('3 DURAK');
    const holds = (step: string) => expect(saved()?.stops, step).toContain(OWN);
    await tap(text.addStops);
    await tap(text.addLabel(nameOfStop(KEBAN)));
    holds('ekle');
    expect(saved()?.stops).toHaveLength(4);
    await tap(text.removeLabel(nameOfStop(HAZAR)));
    holds('çıkar');
    await tap(text.close);
    await choose(text.starts.first);
    holds('başlangıç');
    await tap(text.sort);
    holds('sırala');
    const [first] = saved()?.stops ?? [];
    await tap(text.moveDown(nameOfStop(first)));
    expect(saved()).toMatchObject({ manual: true, start: 'first' });
    holds('taşı');
    await tap(text.removeVisited);
    expect([...(saved()?.stops ?? [])].sort()).toEqual([KEBAN, OWN].sort());
  });

  it('defter okunamadıysa rota okunur, değiştiren hiçbir düğme yoktur ve ayar dosyası değişmez; defter düzelince duraklar yerindedir', async () => {
    const broken = await open('#/rotam', { journal: EMPTY_JOURNAL, notice: 'load-failed', route: { ...route, manual: true } });
    const before = broken.prefsText();
    expect(shown()).toContain(strings.journal.notices['load-failed']);
    // Atlasın iki durağı görünür, kendi yerin bilinmez.
    expect(shown()).toContain('2 DURAK');
    const buttons = all('main')[0].descendants().filter(({ nodeName }) => nodeName === 'BUTTON').map(nameOf);
    expect(buttons.filter((name) => name !== strings.viewToggle.list && name !== strings.viewToggle.map && !name.startsWith('Geri'))).toEqual([strings.journal.retryLoad]);
    expect(all('select')).toEqual([]);
    await tap(strings.viewToggle.map);
    expect(target(text.addStops)).toBeUndefined();
    await wait(1000);
    expect(broken.prefsText()).toBe(before);
    broken.close();

    const fixed = await open('#/rotam', { journal, route: broken.saved() });
    expect(shown()).toContain('3 DURAK');
    expect(fixed.saved()?.stops).toEqual(route.stops);
  });

  it('okunamayan defterde yalnızca kendi yerlerinden kurulu rota “boş” denmez', async () => {
    await open('#/rotam', { journal: EMPTY_JOURNAL, notice: 'load-failed', route: { stops: [OWN] } });
    expect(shown()).not.toContain(text.empty);
  });

  const editing = () => [text.addStops, text.sort, text.removeVisited, strings.tripRoute.move].filter((name) => target(name));

  it.each(['corrupt-set-aside', 'from-previous'] as const)(
    'defter eksik açıldıysa (%s) ve rotada bilinmeyen kendi yerin varsa rota yalnızca okunur; yedek geri yüklenince durak yerinde, düğmeler geri gelir',
    async (notice) => {
      const { controller, prefsText, saved } = await open('#/rotam', { journal: EMPTY_JOURNAL, notice, route: { ...route, manual: true } });
      const before = prefsText();
      expect(shown()).toContain(strings.journal.notices[notice]);
      expect(shown()).toContain('2 DURAK');
      const buttons = all('main')[0].descendants().filter(({ nodeName }) => nodeName === 'BUTTON').map(nameOf);
      expect(buttons.filter((name) => name !== strings.viewToggle.list && name !== strings.viewToggle.map && !name.startsWith('Geri'))).toEqual([]);
      expect(all('select')).toEqual([]);
      await wait(1000);
      expect(prefsText()).toBe(before);

      await act(async () => void (await controller.replaceJournal(journal)));
      expect(shown()).toContain('3 DURAK');
      expect(shown()).not.toContain(strings.journal.notices[notice]);
      await tap(text.sort);
      expect([...(saved()?.stops ?? [])].sort()).toEqual([...route.stops].sort());
    },
  );

  it.each(['corrupt-set-aside', 'from-previous'] as const)('defter eksik açıldıysa (%s) bilinmeyen kendi yerin yokken Rotam bugünkü gibi değiştirilir', async (notice) => {
    const atlasOnly = await open('#/rotam', { journal: EMPTY_JOURNAL, notice, route: { stops: [HARPUT, HAZAR] } });
    expect(shown()).not.toContain(strings.journal.notices[notice]);
    expect(editing()).toEqual([text.addStops, text.sort, strings.tripRoute.move]);
    await tap(text.sort);
    expect(atlasOnly.saved()?.stops).toHaveLength(2);
    atlasOnly.close();

    // Eski kopya yeri taşıyorsa durak bilinir ve durur.
    const known = await open('#/rotam', { journal, notice, route });
    expect(editing()).toEqual([text.addStops, text.sort, text.removeVisited, strings.tripRoute.move]);
    await tap(text.sort);
    expect(known.saved()?.stops).toContain(OWN);
    known.close();

    await open('#/rotam', { journal: EMPTY_JOURNAL, notice });
    expect(shown()).toContain(text.empty);
    expect(editing()).toEqual([text.addStops]);
  });

  it.each(['corrupt-set-aside', 'from-previous'] as const)('defter eksik açıldıysa (%s) yalnızca bilinmeyen kendi yerinden kurulu rota “boş” denmez', async (notice) => {
    await open('#/rotam', { journal: EMPTY_JOURNAL, notice, route: { stops: [OWN] } });
    expect(shown()).not.toContain(text.empty);
    expect(editing()).toEqual([]);
  });

  it('kaydetme kapalıyken (geçiş kopyası yazılamadı) kendi yerlerin bilinir: Rotam değiştirilebilir ve durak durur', async () => {
    const { saved } = await open('#/rotam', { journal, notice: 'migration-blocked', route });
    await tap(text.sort);
    expect(saved()?.stops).toContain(OWN);
  });
});

describe('gezideki kendi yerin', () => {
  const BAKERY = 'mekan:kmja3kb13';
  const TAG = `${ownPlace.tag} · `;
  const places = { ...own, [BAKERY]: { name: 'Köşedeki fırın', province: 44 } };
  const stops: string[] = [HARPUT, OWN, HAZAR];
  const inTrip: Journal = {
    ...EMPTY_JOURNAL,
    own: places,
    trips: { [TRIP]: { name: 'Aralık', start: '2026-12-20', end: '2026-12-25', route: { stops } } },
    lists: { [LIST]: { name: 'Bağlar', color: 'pine', items: [OWN] }, lmja3k9z1: { name: 'Göller', color: 'navy', items: [HAZAR] } },
    entries: { [OWN]: { visits: [{ date: '2026-12-21', rating: 5 }] }, [BAKERY]: { visits: [{}] }, [HARPUT]: { visits: [{ date: '2026-12-21' }] }, [KEBAN]: { wish: '2026-12-01' }, [HAZAR]: { wish: '2026-12-01' } },
  };
  const rowOf = (name: string) => all('li').find((node) => node.textContent.startsWith(name))?.textContent;

  it('gezi sayfasında sayılır, gününde etiketiyle durur; tarihsizi bağlanıp çıkarılır', async () => {
    const { journal } = await open(`#/gezi/${TRIP}`, { journal: inTrip });
    const counters = () => page.querySelector('dl')?.textContent;
    expect(counters()).toBe('Gün1İl1Yer2Lezzet0Mekân0');
    expect(rowOf('Dedemin bağı')).toContain(`${TAG}Diğer · 5/5`);
    await tap(strings.trips.undatedTitle);
    expect(all('li').at(-1)?.textContent).toContain(`Köşedeki fırın${ownPlace.tag}`);
    await tap(strings.trips.linkLabel('Köşedeki fırın'));
    expect(journal().entries[BAKERY].visits).toEqual([{ trip: TRIP }]);
    expect(counters()).toBe('Gün1İl2Yer2Lezzet0Mekân1');
    await tap(strings.trips.unlinkLabel('Köşedeki fırın'));
    expect(journal().entries[BAKERY].visits).toEqual([{}]);
  });

  it('takvimin gününde sayılır ve açılan listede etiketiyle görünür; tarihsizi notta sayılır', async () => {
    const { calendar } = strings.trips;
    await open('#/geziler', { journal: inTrip });
    await tap(calendar.calendar);
    expect(shown()).toContain(calendar.undated(1));
    await tap(calendar.daySpoken(21, 12, 2026, 2, ['Aralık']));
    expect(rowOf('Dedemin bağı')).toContain(`${TAG}Elazığ · Diğer`);
  });

  it('Ara’nın liste süzgecinde görünür ve listesiyle bulunur; ilinde kaydı kalmayan liste süzgeçten düşer', async () => {
    const { search } = strings;
    await open('#/ara', { journal: { ...inTrip, lists: { [LIST]: { name: 'Fırınlar', color: 'pine', items: [BAKERY] }, lmja3k9z1: inTrip.lists?.lmja3k9z1 ?? { name: 'Göller', color: 'navy' } } } });
    await tap(search.filtersLabel);
    await choose('Fırınlar');
    expect(rowOf('Köşedeki fırın')).toContain(ownPlace.tag);
    // Fırın Malatya'dadır.
    await choose('Malatya');
    expect(rowOf('Köşedeki fırın')).toBeDefined();
    await choose('Elazığ');
    const lists = all('option').map(({ textContent }) => textContent).filter((name) => /Fırınlar|Göller/.test(name));
    expect(lists).toEqual(['Göller']);
  });

  // Gezinin rotası ile kendi yerin aynı dosyadadır: yedek kopyadan açılan defterde de birlikte bilinirler.
  it.each([undefined, 'from-new', 'from-previous', 'corrupt-set-aside'] as const)('gezinin rotasında her işlemden sonra durur (bildirim: %s): ekle, çıkar, taşı, sırala, başlangıç, gidilenleri çıkar; defterin dosyasında da', async (notice) => {
    const wished: Journal = { ...inTrip, entries: { ...inTrip.entries, [OWN]: { wish: '2026-12-01' } } };
    const { journal, onDisk } = await open(`#/gezi/${TRIP}/rota`, { journal: wished, notice });
    const route = () => journal().trips?.[TRIP].route;
    const nameOfStop = (key: string) => stopIndex(atlasFor(wished)).get(key)?.name ?? key;
    expect(shown()).toContain('3 DURAK');
    const holds = (step: string) => expect(route()?.stops, step).toContain(OWN);
    await tap(text.addStops);
    expect(target(text.removeLabel('Dedemin bağı'))).toBeDefined();
    await tap(text.addLabel(nameOfStop(KEBAN)));
    holds('ekle');
    await tap(text.removeLabel(nameOfStop(HAZAR)));
    holds('çıkar');
    await tap(text.close);
    await choose(text.starts.first);
    holds('başlangıç');
    await tap(text.sort);
    holds('sırala');
    await tap(text.moveDown(nameOfStop(route()?.stops[0] ?? '')));
    expect(route()).toMatchObject({ manual: true, start: 'first' });
    holds('taşı');
    await tap(text.removeVisited);
    expect([...(route()?.stops ?? [])].sort()).toEqual([KEBAN, OWN].sort());
    expect(onDisk()).toEqual(journal());
  });

  it.each(['load-failed', 'migration-blocked'] as const)('defter kaydedilemiyorsa (%s) gezinin rotası değiştirilemez, durak durur', async (notice) => {
    const { journal } = await open(`#/gezi/${TRIP}/rota`, { journal: inTrip, notice });
    expect([text.addStops, text.sort, text.removeVisited].filter((name) => target(name))).toEqual([]);
    expect(all('select')).toEqual([]);
    expect(journal()).toBe(inTrip);
  });

  it('Rotam’dan geziye taşınırken gider', async () => {
    const empty: Journal = { ...inTrip, trips: { [TRIP]: { name: 'Aralık', start: '2026-12-20', end: '2026-12-25' } } };
    const { journal, saved } = await open('#/rotam', { journal: empty, route: { stops: [HARPUT, OWN] } });
    await tap(strings.tripRoute.move);
    await act(async () => void all('button').find((node) => node.textContent.startsWith('Aralık'))?.dispatch('click', true, 0));
    await wait(1000);
    expect(journal().trips?.[TRIP].route?.stops).toEqual([HARPUT, OWN]);
    expect(saved()?.stops ?? []).toEqual([]);
    expect(window.location.hash).toBe(`#/gezi/${TRIP}/rota`);
  });
});

describe('giriş yerleri', () => {
  it('Ara: aranan metin ada, seçili il ile taşınır', async () => {
    await open('#/ara');
    await write('input', '  Dedemin eski bahçesi ');
    await wait(500);
    await tap(ownPlace.addFromSearch);
    expect(window.location.hash).toBe('#/yerim/yeni');
    expect(values()).toMatchObject({ [ownPlace.name]: 'Dedemin eski bahçesi', [ownPlace.province]: ownPlace.notChosen });
    await browserBack('#/ara');
    await tap(strings.search.filtersLabel);
    await choose('Elazığ');
    await tap(strings.search.emptyTitle);
    await tap(ownPlace.addFromSearch);
    expect(values()).toMatchObject({ [ownPlace.name]: 'Dedemin eski bahçesi', [ownPlace.province]: 'Elazığ' });
  });

  it('Ara: 80 harften uzun metin adın sınırına kısalır', async () => {
    await open('#/ara');
    await write('input', 'x'.repeat(120));
    await wait(500);
    await tap(ownPlace.addFromSearch);
    expect(values()[ownPlace.name]).toBe('x'.repeat(80));
  });

  it('il sayfası: Gezilecek ve Mekânlar’ın sonunda, il ve tür dolu; öteki bölümlerde yoktur', async () => {
    await open('#/il/44');
    const pressed = () => all('button').filter((node) => node.attributes.get('aria-pressed') === 'true').map(({ textContent }) => textContent);
    await tap(ownPlace.add);
    expect([values()[ownPlace.province], pressed()]).toEqual(['Malatya', [ownPlace.types.yer]]);
    await enterAddress('#/il/44/mekanlar');
    await tap(ownPlace.add);
    expect([values()[ownPlace.province], pressed()]).toEqual(['Malatya', [ownPlace.types.mekan]]);
    await enterAddress('#/il/44/lezzetler');
    expect(target(ownPlace.add)).toBeUndefined();
  });

  it('“Kendi yerlerin”: boşken kendi metni ve bağlantı; önceki girişin değerleri taşınmaz', async () => {
    await open('#/il/44', { journal: EMPTY_JOURNAL });
    await tap(ownPlace.add);
    await enterAddress('#/liste/kendi-yerlerin');
    expect(shown()).toContain('Atlasta olmayan bir yeri kendin ekleyebilirsin.');
    await tap(ownPlace.add);
    expect(values()).toMatchObject({ [ownPlace.name]: '', [ownPlace.province]: ownPlace.notChosen });
  });

  it.each(['load-failed', 'migration-blocked'] as const)('kaydetme kapalıyken (%s) hiçbirinde bağlantı yoktur', async (notice) => {
    await open('#/il/44', { notice });
    expect(target(ownPlace.add)).toBeUndefined();
    await enterAddress('#/liste/kendi-yerlerin');
    expect(target(ownPlace.add)).toBeUndefined();
    await enterAddress('#/ara');
    await write('input', 'qqqq');
    await wait(500);
    expect(shown()).toContain(strings.search.emptyTitle);
    expect(target(ownPlace.addFromSearch)).toBeUndefined();
  });

  it('kendi yerinin sayfasındaki “Düzenle” formunu açar', async () => {
    await open(OWN_HASH);
    await tap(ownPlace.edit);
    expect(window.location.hash).toBe('#/yerim/yer/kmja3kb12');
  });
});
