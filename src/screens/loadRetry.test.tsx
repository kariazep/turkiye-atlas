// Okunamayan defter dosyası: uyarının altındaki "Yeniden dene". Gerçek denetleyici ve depo, bellekteki dosyayla.
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import { JournalNotice } from '../components/JournalNotice';
import { createJournalController, type JournalController } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, parseJournalFile, serializeJournal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { strings } from '../strings';

const { journal: text } = strings;
const SAVED = serializeJournal(addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01'));

let cleanup = () => {};
afterEach(() => {
  cleanup();
  cleanup = () => {};
});

// Okuması "heals" çağrılana kadar hata veren defter dosyası.
async function open() {
  const files = createMemoryAdapter({ [CURRENT_FILE]: SAVED });
  const read = files.readText;
  const reads = vi.spyOn(files, 'readText').mockImplementation(() => Promise.reject(new Error('okunamıyor')));
  const writes = [vi.spyOn(files, 'writeText'), vi.spyOn(files, 'rename'), vi.spyOn(files, 'remove')];
  const controller: JournalController = createJournalController({ storage: createJournalStorage(files) });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <main tabIndex={-1}>
        <JournalNotice />
      </main>
    </JournalProvider>,
  );
  cleanup = () => {
    unmount();
    controller.dispose();
  };
  await act(async () => {});
  return {
    files,
    controller,
    reads,
    writeCount: () => writes.reduce((sum, spy) => sum + spy.mock.calls.length, 0),
    heals: () => void reads.mockImplementation(read),
  };
}

const find = (test: (node: FakeNode) => boolean) => page.descendants().find(test);
const button = () => find((node) => node.nodeName === 'BUTTON') as FakeNode;
const statusLine = () => find((node) => node.attributes.get('role') === 'status') as FakeNode;
const tap = () =>
  act(async () => {
    button().focus();
    button().dispatch('click');
  });

describe('okunamayan defter: “Yeniden dene”', () => {
  it('uyarı, 48 pikselik düğme ve boş duran durum satırıyla gelir', async () => {
    await open();
    expect(page.textContent).toContain(text.notices['load-failed']);
    expect(button().textContent).toBe(text.retryLoad);
    expect(button().attributes.get('class')).toContain('min-h-touch');
    expect(statusLine().textContent).toBe('');
  });

  it('okuma düzelince uyarı kalkar, odak ana bölgeye geçer ve sonraki değişiklik diske yazılır', async () => {
    const app = await open();
    // Boş defterde kalan değişiklik, okunan defterin üzerine yazılmaz.
    act(() => app.controller.setWish('yer', '23-buzluk-magarasi', true));
    app.heals();
    await tap();
    expect(button()).toBeUndefined();
    expect(page.textContent).not.toContain(text.notices['load-failed']);
    expect(document.activeElement).toBe(find((node) => node.nodeName === 'MAIN'));
    expect(app.controller.getState()).toMatchObject({ notice: null, saveState: 'idle', undoable: null });
    expect(app.writeCount()).toBe(0);
    expect(app.files.files.get(CURRENT_FILE)).toBe(SAVED);

    await act(async () => {
      app.controller.setWish('yer', '23-buzluk-magarasi', true);
      await app.controller.flush();
    });
    const { entries } = parseJournalFile(app.files.files.get(CURRENT_FILE) as string).journal;
    expect(Object.keys(entries).sort()).toEqual(['yer:23-buzluk-magarasi', 'yer:23-harput-kalesi']);
  });

  it('yine okunamazsa uyarı kalır, bu duyurulur, kaydetme kapalı kalır ve dosyaya dokunulmaz', async () => {
    const app = await open();
    await tap();
    expect(page.textContent).toContain(text.notices['load-failed']);
    expect(statusLine().textContent).toBe(text.retryLoadFailed);
    expect(statusLine().attributes.get('aria-live')).toBe('polite');
    expect(button().attributes.has('aria-disabled')).toBe(false);
    await act(async () => {
      app.controller.setWish('yer', '23-buzluk-magarasi', true);
      expect(await app.controller.flush()).toBeNull();
    });
    expect(app.controller.getState().notice).toBe('load-failed');
    expect(app.writeCount()).toBe(0);
    expect([...app.files.files]).toEqual([[CURRENT_FILE, SAVED]]);
  });

  it('okuma sürerken düğme edilgendir ve ikinci dokunuş ikinci okumayı başlatmaz; önceki sonuç silinir', async () => {
    const app = await open();
    await tap();
    let fail = () => {};
    app.reads.mockClear();
    app.reads.mockImplementation(() => new Promise<string>((_resolve, reject) => void (fail = () => reject(new Error('yine')))));
    await tap();
    expect(button().attributes.get('aria-disabled')).toBe('true');
    expect(button().attributes.has('disabled')).toBe(false);
    expect(statusLine().textContent).toBe('');
    await tap();
    expect(app.reads).toHaveBeenCalledTimes(1);
    await act(async () => fail());
    expect(statusLine().textContent).toBe(text.retryLoadFailed);
    expect(button().attributes.has('aria-disabled')).toBe(false);
  });

  it('defter okunmuşken yeniden okumaz', async () => {
    const app = await open();
    app.heals();
    await tap();
    app.reads.mockClear();
    await act(async () => expect(await app.controller.retryLoad()).toBe(true));
    expect(app.reads).not.toHaveBeenCalled();
  });
});
