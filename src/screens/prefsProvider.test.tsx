// Ayar sağlayıcısı: main.tsx'in kurduğu denetleyici ekranlara aynen ulaşır; seçim oradan yapılır ve orada görünür.
import { act, useLayoutEffect } from 'react';
import { expect, it } from 'vitest';
import { mount, page } from './dom.testHelper';
import { App } from '../App';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { createMemoryAdapter } from '../lib/journal/storage';
import { PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { fingerprint } from '../lib/prefs/prefs';
import { PrefsProvider, usePrefs, type PrefsApi } from '../lib/prefs/react';
import { SETTINGS_ROUTE, formatRoute } from '../lib/route';
import { strings } from '../strings';

let api: PrefsApi | null = null;

function Capture() {
  const current = usePrefs();
  useLayoutEffect(() => {
    api = current;
  });
  return null;
}

it('dışarıdan verilen denetleyici kullanılır; görünüm ve tanıtım işlemleri kancadan çalışır', async () => {
  const memory = createMemoryAdapter({ [PREFS_FILE]: '{"schemaVersion":1,"appearance":{"theme":"dark"}}' });
  const controller = createPrefsController(memory);
  await controller.load();
  const unmount = mount(
    <PrefsProvider controller={controller}>
      <Capture />
    </PrefsProvider>,
  );
  expect(api?.prefs?.appearance?.theme).toBe('dark');
  await act(async () => {
    await api?.setAppearance({ textSize: 'large' });
    await api?.markIntroSeen();
  });
  expect(api?.prefs).toStrictEqual(controller.getState());
  expect(JSON.parse(memory.files.get(PREFS_FILE) ?? '')).toStrictEqual({
    schemaVersion: 1,
    appearance: { theme: 'dark', textSize: 'large' },
    introSeen: true,
  });
  unmount();
});

it('uygulama verilen denetleyicinin ayarını gösterir, dosyayı ikinci kez okumaz', async () => {
  const backup = { on: '2026-12-22', fingerprint: fingerprint(EMPTY_JOURNAL) };
  const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify({ schemaVersion: 1, backup }) });
  let reads = 0;
  const controller = createPrefsController({
    ...memory,
    readText: (name) => {
      reads += 1;
      return memory.readText(name);
    },
  });
  await controller.load();
  const unmount = mount(<App prefsController={controller} />, formatRoute(SETTINGS_ROUTE));
  await act(async () => {});
  expect(page.textContent).toContain(strings.settings.lastBackup.same('22.12.2026'));
  expect(reads).toBe(1);
  unmount();
});
