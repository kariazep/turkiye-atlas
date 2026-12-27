// Ekran hata sınırı uygulamaya bağlıdır: gerçek App'te bir ekran çökünce alt gezinme çizili ve çalışır kalır.
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, page } from './screens/dom.testHelper';
import { App } from './App';
import { createMemoryAdapter } from './lib/journal/storage';
import { PREFS_FILE, createPrefsController } from './lib/prefs/controller';
import { strings } from './strings';

vi.mock('./screens/NearbyScreen', () => ({
  NearbyScreen: () => {
    throw new Error('ekran çöktü');
  },
}));

const all = (name: string) => page.descendants().filter((node) => node.nodeName === name);
const headings = () => all('H1').map((node) => node.textContent);

let unmount = () => {};
afterEach(() => {
  unmount();
  vi.restoreAllMocks();
});

describe('App: ekran hata sınırı', () => {
  it('çöken ekranın yerine kurtarma çizilir; alt çubuktan başka sekme açılır', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const prefs = createPrefsController(createMemoryAdapter({ [PREFS_FILE]: '{"schemaVersion":1,"introSeen":true}' }));
    await prefs.load();
    await act(async () => {
      unmount = mount(<App prefsController={prefs} />);
    });
    expect(headings()).toEqual([strings.errorScreen.title]);
    expect(all('NAV')).toHaveLength(1);

    const tab = all('NAV')[0].descendants().find((node) => node.nodeName === 'A' && node.textContent === strings.nav.provinces);
    await act(async () => void tab?.dispatch('click'));
    expect(headings()).toHaveLength(1);
    expect(headings()).not.toContain(strings.errorScreen.title);
    expect(window.location.hash).toBe('#/iller');
    expect(all('NAV')).toHaveLength(1);
  });
});
