// useJournal'ın denetleyiciye bağlanması: hedef ve eşik işlemleri gerçekten defteri değiştirir ve kaydeder.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { createJournalController, readyState, type JournalController } from './controller';
import { EMPTY_JOURNAL, parseJournalFile } from './model';
import { JournalProvider, useJournal, type JournalApi } from './react';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from './storage';

const controllers: JournalController[] = [];
afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
});

// Sağlayıcının içindeki bir bileşenin gördüğü işlemler.
function connect() {
  const memory = createMemoryAdapter();
  const controller = createJournalController({ storage: createJournalStorage(memory), initialState: readyState(EMPTY_JOURNAL) });
  controllers.push(controller);
  const seen: JournalApi[] = [];
  function Capture() {
    seen.push(useJournal());
    return null;
  }
  renderToStaticMarkup(
    <JournalProvider controller={controller}>
      <Capture />
    </JournalProvider>,
  );
  return { api: seen[0], controller, onDisk: () => parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal };
}

describe('useJournal', () => {
  it('setGoal yılın hedefini koyar ve kaldırır', async () => {
    const { api, controller, onDisk } = connect();
    api.setGoal(2027, 'provinces', 12);
    expect(controller.getState().journal.goals).toEqual({ '2027': { provinces: 12 } });
    await controller.flush();
    expect(onDisk().goals).toEqual({ '2027': { provinces: 12 } });
    api.setGoal(2027, 'provinces', null);
    expect(controller.getState().journal.goals).toBeUndefined();
  });

  it('setStampThreshold eşiği yazar', async () => {
    const { api, controller, onDisk } = connect();
    api.setStampThreshold({ places: 10, foods: 1 });
    expect(controller.getState().journal.stamp).toEqual({ places: 10, foods: 1 });
    await controller.flush();
    expect(onDisk().stamp).toEqual({ places: 10, foods: 1 });
  });

  it('createOwnMany yerleri birlikte ekler, dönen anahtarlarla deleteOwnMany birlikte siler', async () => {
    const { api, controller, onDisk } = connect();
    const keys = api.createOwnMany('yer', [{ name: 'Bağ', province: 23 }, { name: 'Bahçe', province: 44 }]) ?? [];
    await controller.flush();
    expect(keys.map((key) => onDisk().own?.[key]?.name)).toEqual(['Bağ', 'Bahçe']);
    api.deleteOwnMany(keys);
    expect(controller.getState().journal.own).toBeUndefined();
  });
});
