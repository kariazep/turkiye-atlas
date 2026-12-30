// Odak uçtan uca, gerçek ekranlarla: il sayfasındaki satırdan kayda gidip dönünce odak o satırın bağlantısındadır;
// geç yüklenen ekranda parça gelince de ana bölgededir.
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { all, manageApps, openApp, tap, wait } from '../screens/app.testHelper';
import { browserBack, enterAddress, mount, page } from '../screens/dom.testHelper';
import { strings } from '../strings';
import { EMPTY_JOURNAL } from './journal/model';
import { createMemoryAdapter } from './journal/storage';
import { createPrefsController } from './prefs/controller';
import { EXPORT_ROUTE, NEARBY_ROUTE, PROVINCES_ROUTE, formatRoute } from './route';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));

manageApps();

const PROVINCE = '#/il/23';
const RECORD = '#/il/23/yer/23-harput-kalesi';

describe('il sayfasından kayda', () => {
  it('gidince odak ana bölgede, dönünce o satırın bağlantısındadır', async () => {
    await openApp(PROVINCE);
    const row = () => all('a').find((node) => node.attributes.get('href') === RECORD);
    await act(async () => {
      row()?.focus();
      row()?.dispatch('click');
    });
    await wait(500);
    expect(window.location.hash).toBe(RECORD);
    expect(page.activeElement).toBe(page.querySelector('main'));
    await browserBack(PROVINCE);
    await wait(500);
    expect(row()).toBeDefined();
    expect(page.activeElement).toBe(row());
  });
});

describe('silinen kendi yerin adresi (kayıt ekranı il sayfasına yönlendirir)', () => {
  const OWN_RECORD = '#/il/23/yer/kmja3kb12';
  const own = { 'yer:kmja3kb12': { name: 'Dedemin bağı', province: 23 } };

  it('silip geri dönünce ve adres elle açılınca odak il sayfasının ana bölgesindedir', async () => {
    await openApp(PROVINCE, { journal: { ...EMPTY_JOURNAL, own } });
    const row = all('a').find((node) => node.attributes.get('href') === OWN_RECORD);
    await act(async () => {
      row?.focus();
      row?.dispatch('click');
    });
    await tap(strings.ownPlace.edit);
    await tap(strings.ownPlace.delete);
    await tap(strings.ownPlace.delete);
    expect(window.location.hash).toBe(PROVINCE);
    for (const arrive of [() => browserBack(OWN_RECORD), () => enterAddress(OWN_RECORD)]) {
      await arrive();
      await wait(500);
      expect(window.location.hash).toBe(PROVINCE);
      expect(page.activeElement).toBe(page.querySelector('main'));
    }
  });
});

describe('alt gezinmede açık sekme', () => {
  it('yeniden dokunmak giriş eklemez, odak sekmede kalır; tek geri önceki ekrana döner', async () => {
    const prefs = createPrefsController(createMemoryAdapter(), { schemaVersion: 1, introSeen: true });
    const unmount = mount(<App prefsController={prefs} />, formatRoute(NEARBY_ROUTE));
    await wait(500);
    const href = formatRoute(PROVINCES_ROUTE);
    const tab = () =>
      all('nav')
        .flatMap((nav) => nav.descendants())
        .find((node) => node.attributes.get('href') === href);
    const touch = async () => {
      await act(async () => {
        tab()?.focus();
        tab()?.dispatch('click');
      });
      await wait(500);
    };
    await touch();
    expect(window.location.hash).toBe(href);
    const length = window.history.length;
    await touch();
    await touch();
    expect(window.history.length).toBe(length);
    expect(page.activeElement).toBe(tab());
    await act(async () => window.history.back());
    await wait(500);
    expect(window.location.hash).toBe(formatRoute(NEARBY_ROUTE));
    unmount();
  });
});

describe('geç yüklenen ekran', () => {
  it('Ayarlar’dan Dışa aktar’a gidince, parça geldikten sonra odak ana bölgededir', async () => {
    const prefs = createPrefsController(createMemoryAdapter(), { schemaVersion: 1, introSeen: true });
    const unmount = mount(<App prefsController={prefs} />, '#/ayarlar');
    await wait(500);
    const href = formatRoute(EXPORT_ROUTE);
    const link = all('a').find((node) => node.attributes.get('href') === href);
    await act(async () => {
      link?.focus();
      link?.dispatch('click');
    });
    await wait(500);
    expect(window.location.hash).toBe(href);
    // Yedek ekranda değil, yüklenen ekranda: bölümleri çizilmiştir.
    expect(page.textContent).toContain(strings.exports.pointsSection.label);
    expect(page.activeElement).toBe(page.querySelector('main'));
    unmount();
  });
});
