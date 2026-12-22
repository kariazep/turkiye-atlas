// Tanıtımın tarayıcıya bağlanan yanları: açılış, adımlar, odak, geri tuşu, kapanış ve "görüldü" kaydı. Gerçek react-dom
// istemcisi küçük bir DOM taklidiyle çalışır.
import { act, useLayoutEffect } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import { App } from '../App';
import { EmptyArt } from '../components/EmptyArt';
import { IntroProvider } from '../components/Intro';
import { useIntro } from '../components/introContext';
import { handleBackButton } from '../lib/backButton';
import { createJournalController, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { closeOpenOverlay } from '../lib/overlay';
import { PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { EMPTY_PREFS } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';

const STEPS = [
  ['81 il cebinde', 'Gezilecek yerler, lezzetler ve mekânlar telefonunda durur; İnternet gerekmez.'],
  [
    'Daireye dokun',
    'Gittiğin yere Gittim, gitmek istediğine Gitmek istiyorum de; tarih, puan ve notun defterinde kalır.',
  ],
  ['Yedek almayı unutma', "Kayıtların yalnızca bu telefonda durur. Ayarlar'dan arada bir yedek al."],
];
// Adımların çizimleri: harita ve iğne, daireler, defter ve ok.
const STEP_DRAWINGS = (['map', 'mark', 'backup'] as const).map(
  (name) => / d="([^"]*)"/.exec(renderToStaticMarkup(<EmptyArt name={name} />))?.[1],
);
const SEEN_FILE = '{"schemaVersion":1,"introSeen":true}';
const VISITED: Journal = { schemaVersion: 2, entries: { 'yer:23-harput-kalesi': { visits: [{ date: '2026-08-14' }] } } };

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 22, 15, 30) });
  onBehind.mockClear();
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

let openIntro: () => void;
// Tanıtımın arkasında kalan bağlantının tıklama işleyicisi.
const onBehind = vi.fn();
// Ana bölge, tanıtımı elle açan düğme (Ayarlar'daki gibi) ve arkada kalan bir bağlantı (alt gezinmedeki gibi).
function Page() {
  const { open } = useIntro();
  useLayoutEffect(() => {
    openIntro = open;
  }, [open]);
  return (
    <main tabIndex={-1}>
      <button type="button" onClick={open}>
        Aç
      </button>
      <a href="#/defterim" onClick={onBehind}>
        Arkadaki
      </a>
    </main>
  );
}

interface StartOptions {
  // Ayar dosyası; verilmezse dosya yok.
  file?: string;
  journal?: Partial<JournalState>;
  failWrite?: boolean;
}

async function start({ file, journal, failWrite = false }: StartOptions = {}) {
  const memory = createMemoryAdapter(file === undefined ? {} : { [PREFS_FILE]: file });
  const prefs = createPrefsController(
    failWrite ? { ...memory, writeText: () => Promise.reject(new Error('disk dolu')) } : memory,
  );
  const markIntroSeen = vi.spyOn(prefs, 'markIntroSeen');
  const showModal = vi.spyOn(FakeNode.prototype, 'showModal');
  const controller = createJournalController({
    storage: createJournalStorage(createMemoryAdapter()),
    initialState: { ...readyState(EMPTY_JOURNAL), ...journal },
  });
  cleanup.push(
    mount(
      <JournalProvider controller={controller}>
        <PrefsProvider controller={prefs}>
          <IntroProvider>
            <Page />
          </IntroProvider>
        </PrefsProvider>
      </JournalProvider>,
    ),
    controller.dispose,
  );
  await act(async () => prefs.load());
  return { memory, prefs, controller, markIntroSeen, showModal };
}

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const dialog = () => page.querySelector('dialog');

function button(text: string): FakeNode {
  const found = (dialog() ?? page)
    .descendants()
    .filter((node) => node.nodeName === 'BUTTON' && node.textContent === text);
  expect(found, text).toHaveLength(1);
  return found[0];
}

function tap(text: string) {
  const target = button(text);
  return act(async () => {
    target.focus();
    target.dispatch('click');
  });
}

// Çift dokunuş korumasının süresi geçtikten sonra dokunur; "close" olayı da gelir.
async function tapLater(text: string) {
  await wait(350);
  await tap(text);
  await wait(0);
}

const byId = (id: string | undefined) => page.descendants().find((node) => node.attributes.get('id') === id);
const buttons = () => dialog()?.descendants().filter((node) => node.nodeName === 'BUTTON') ?? [];
const onMain = () => page.activeElement === page.querySelector('main');

describe('üç adım', () => {
  it('her adımın başlığı, cümlesi, çizimi, sayacı ve düğmeleri; odak her adımda başlıktadır', async () => {
    await start();
    for (const [index, [title, body]] of STEPS.entries()) {
      const root = dialog() as FakeNode;
      expect(root.querySelector('h2')?.textContent).toBe(title);
      expect(root.descendants().filter((node) => node.nodeName === 'P').map((node) => node.textContent)).toEqual([body, `${index + 1}/3Adım ${index + 1} / 3`]);
      expect(root.querySelector('path')?.attributes.get('d')).toBe(STEP_DRAWINGS[index]);
      expect(buttons().map((node) => node.textContent)).toEqual(['Atla', index === 2 ? 'Başla' : 'İleri']);
      expect(page.activeElement === root.querySelector('h2')).toBe(true);
      if (index < 2) {
        await tapLater('İleri');
      }
    }
    expect(new Set(STEP_DRAWINGS).size).toBe(3);
  });

  it('görünen sayaç ekran okuyucudan gizlidir; okunan biçimi başlığın açıklamasıdır', async () => {
    await start();
    const visible = dialog()?.descendants().find((node) => node.nodeName === 'SPAN' && node.textContent === '1/3');
    expect(visible?.attributes.get('aria-hidden')).toBe('true');
    const spoken = byId(dialog()?.querySelector('h2')?.attributes.get('aria-describedby'));
    expect(spoken?.textContent).toBe('Adım 1 / 3');
    expect(spoken?.attributes.get('class')).toBe('sr-only');
  });

  it('çift dokunuş adım atlatmaz, son adımı kapatmaz', async () => {
    await start();
    await tapLater('İleri');
    await tap('İleri');
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Daireye dokun');
    await tapLater('İleri');
    await tap('Başla');
    await wait(0);
    expect(dialog()?.open).toBe(true);
  });
});

describe('sayfanın kendisi', () => {
  it('<dialog> showModal ile bir kez açılır, adı başlığa bağlıdır', async () => {
    const { showModal } = await start();
    await tapLater('İleri');
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(dialog()?.open).toBe(true);
    expect(byId(dialog()?.attributes.get('aria-labelledby'))?.textContent).toBe('Daireye dokun');
  });

  it('zemin kâğıt rengidir; düğmeler dokunma hedefi taşır; canlandırma, kart ve gölge yoktur', async () => {
    await start();
    const root = dialog() as FakeNode;
    const classes = [root, ...root.descendants()].map((node) => node.attributes.get('class') ?? '');
    expect(classes[0].split(' ')).toContain('bg-paper');
    expect(classes.join(' ')).not.toMatch(/animate-|transition|duration-|shadow|\bborder/);
    for (const node of buttons()) {
      expect(node.attributes.get('class')).toMatch(/\bmin-h-touch\b/);
    }
  });
});

// Tanıtımı kapatan yollar. Esc'i tarayıcı işler: sayfayı kapatır ve "close" olayını gönderir.
const ways: Record<string, () => Promise<void>> = {
  Atla: () => tapLater('Atla'),
  'son adımda Başla': async () => {
    await tapLater('İleri');
    await tapLater('İleri');
    await tapLater('Başla');
  },
  'geri tuşu': async () => {
    await act(async () => void closeOpenOverlay());
    await wait(0);
  },
  Esc: async () => {
    await act(async () => dialog()?.close());
    await wait(0);
  },
};

describe('kapanış', () => {
  for (const [name, close] of Object.entries(ways)) {
    it(`${name}: tanıtım kapanır, görüldüğü bir kez kaydedilir, odak ana bölgededir`, async () => {
      const { memory, markIntroSeen } = await start();
      expect(dialog()?.open).toBe(true);
      expect(markIntroSeen).not.toHaveBeenCalled();
      await close();
      expect(dialog()).toBeNull();
      expect(markIntroSeen).toHaveBeenCalledTimes(1);
      expect(memory.files.get(PREFS_FILE)).toContain('"introSeen": true');
      expect(onMain()).toBe(true);
      expect(closeOpenOverlay()).toBe(false);
    });
  }

  it('kayıt yazılamasa da kapanır ve o oturumda yeniden açılmaz', async () => {
    const { prefs, markIntroSeen } = await start({ failWrite: true });
    await tapLater('Atla');
    await wait(1000);
    expect(dialog()).toBeNull();
    expect(prefs.getState()?.introSeen).toBe(true);
    expect(markIntroSeen).toHaveBeenCalledTimes(1);
  });
});

describe('kapanıştan sonraki çift dokunuş', () => {
  const link = (text: string) =>
    page.descendants().find((node) => node.nodeName === 'A' && node.textContent === text) as FakeNode;
  // detail: dokunuşta 1, klavyeyle basışta 0. Dönen değer: tarayıcının kendi davranışı (href) engellendi mi.
  async function click(target: FakeNode, detail = 1) {
    let prevented = false;
    await act(async () => {
      prevented = target.dispatch('click', true, detail).defaultPrevented;
    });
    return prevented;
  }

  const openings: Record<string, () => Promise<void>> = {
    'kendiliğinden açılan': async () => void (await start()),
    'elle açılan': async () => {
      await start({ file: SEEN_FILE });
      await tap('Aç');
    },
  };
  for (const [opening, open] of Object.entries(openings)) {
    for (const [name, close] of Object.entries(ways)) {
      it(`${opening} tanıtım, ${name}: dokunuş 350 ms arkadaki bağlantıya ulaşmaz, sonra ulaşır`, async () => {
        await open();
        await close();
        expect(dialog()).toBeNull();
        expect(await click(link('Arkadaki'))).toBe(true);
        await wait(349);
        expect(await click(link('Arkadaki'))).toBe(true);
        expect(onBehind).not.toHaveBeenCalled();
        await wait(1);
        expect(await click(link('Arkadaki'))).toBe(false);
        expect(onBehind).toHaveBeenCalledTimes(1);
      });
    }

    it(`${opening} tanıtım kapanınca klavyeyle basış beklemez`, async () => {
      await open();
      await tapLater('Atla');
      expect(await click(link('Arkadaki'), 0)).toBe(false);
      expect(onBehind).toHaveBeenCalledTimes(1);
    });
  }

  it('"close" olayı daha gelmeden düşen dokunuş da yutulur', async () => {
    await start();
    await wait(350);
    await tap('Atla');
    expect(await click(link('Arkadaki'))).toBe(true);
    expect(onBehind).not.toHaveBeenCalled();
  });

  it('koruma sürerken yeniden açılan tanıtımın düğmeleri 350 ms sonra çalışır', async () => {
    await start({ file: SEEN_FILE });
    await tap('Aç');
    await tapLater('Atla');
    await wait(100);
    await click(button('Aç'), 0);
    await tapLater('İleri');
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Daireye dokun');
  });

  it('sağlayıcı sökülünce belgede tıklama dinleyicisi kalmaz', async () => {
    const count = () => page.listeners.filter((item) => item.type === 'click').length;
    const before = count();
    await start();
    expect(count()).toBe(before + 1);
    cleanup.splice(0).forEach((run) => run());
    expect(count()).toBe(before);
  });

  it('uygulamada alt gezinme açılmaz; hemen ardından açılan işaret sayfasının düğmeleri 350 ms sonra çalışır', async () => {
    const prefs = createPrefsController(createMemoryAdapter());
    await prefs.load();
    cleanup.push(mount(<App prefsController={prefs} />, '#/il/23/yer/23-harput-kalesi'));
    await wait(0);
    const title = page.querySelector('h1')?.textContent;
    await tapLater('Atla');
    expect(await click(link('Defterim'))).toBe(true);
    expect(page.querySelector('h1')?.textContent).toBe(title);
    // Sayfa klavyeyle, koruma sürerken açılır.
    await click(button('Gittim'), 0);
    expect(dialog()?.open).toBe(true);
    await tapLater('Bitti');
    expect(dialog()).toBeNull();
    // İşaret sayfasının kendi kapanış koruması da sürer ve biter.
    expect(await click(link('Defterim'))).toBe(true);
    await wait(350);
    await click(link('Defterim'));
    expect(page.querySelector('h1')?.textContent).toBe('Defterim');
  });
});

describe('kendiliğinden açılma', () => {
  it('görülmüşse, defterde kayıt ya da bildirim varsa açılmaz', async () => {
    await start({ file: SEEN_FILE });
    expect(dialog()).toBeNull();
    cleanup.splice(0).forEach((run) => run());
    await start({ journal: { journal: VISITED } });
    expect(dialog()).toBeNull();
    cleanup.splice(0).forEach((run) => run());
    await start({ journal: { notice: 'load-failed' } });
    expect(dialog()).toBeNull();
  });

  it('oturum içinde defterini boşaltan kullanıcının önüne çıkmaz', async () => {
    const { controller } = await start({ journal: { journal: VISITED } });
    await act(async () => void controller.removeVisit('yer', '23-harput-kalesi', 0));
    expect(controller.getState().journal.entries).toEqual({});
    expect(dialog()).toBeNull();
  });
});

describe('elle açma', () => {
  it('koşula bakmadan açar; açılışı da kapanışı da görüldü kaydına dokunmaz, odak ana bölgeye geçer', async () => {
    for (const options of [{ file: SEEN_FILE }, { journal: { journal: VISITED } }] satisfies StartOptions[]) {
      const { memory, prefs, markIntroSeen } = await start(options);
      const before = [prefs.getState(), memory.files.get(PREFS_FILE)];
      await tap('Aç');
      expect(dialog()?.open).toBe(true);
      expect(page.activeElement.textContent).toBe('81 il cebinde');
      await tapLater('Atla');
      expect(dialog()).toBeNull();
      expect(onMain()).toBe(true);
      expect(markIntroSeen).not.toHaveBeenCalled();
      expect([prefs.getState(), memory.files.get(PREFS_FILE)]).toEqual(before);
      cleanup.splice(0).forEach((run) => run());
    }
  });

  it('her açılışta ilk adımdan başlar', async () => {
    await start({ file: SEEN_FILE });
    await tap('Aç');
    await tapLater('İleri');
    await tapLater('Atla');
    // Kapanış koruması bitmeden düğmeye dokunulamaz.
    await tapLater('Aç');
    expect(dialog()?.querySelector('h2')?.textContent).toBe('81 il cebinde');
  });

  it('kendiliğinden açılmış tanıtım açıkken çağrılırsa bir şey değişmez: kapanınca yine kaydedilir', async () => {
    const { markIntroSeen } = await start();
    await act(async () => openIntro());
    await tapLater('Atla');
    expect(markIntroSeen).toHaveBeenCalledTimes(1);
  });

  it('sağlayıcı yokken bir şey yapmaz', async () => {
    cleanup.push(mount(<Page />));
    await tap('Aç');
    expect(dialog()).toBeNull();
  });
});

describe('uygulamada', () => {
  it('ilk açılışta gelir; geri tuşu yalnızca onu kapatır, ekran değişmez; dolu ayarda gelmez', async () => {
    const actions = { closeOverlay: closeOpenOverlay, goBack: vi.fn(), minimize: vi.fn() };
    const load = async (file?: string) => {
      const prefs = createPrefsController(createMemoryAdapter(file ? { [PREFS_FILE]: file } : {}));
      await prefs.load();
      cleanup.push(mount(<App prefsController={prefs} />, '#/ayarlar'));
      await wait(0);
      return prefs;
    };
    const prefs = await load();
    expect(dialog()?.open).toBe(true);
    const screen = page.querySelector('h1')?.textContent;
    await act(async () => handleBackButton({ canGoBack: true }, actions));
    await wait(0);
    expect(dialog()).toBeNull();
    expect(page.querySelector('h1')?.textContent).toBe(screen);
    expect(actions.goBack).not.toHaveBeenCalled();
    expect(actions.minimize).not.toHaveBeenCalled();
    expect(prefs.getState()?.introSeen).toBe(true);
    cleanup.splice(0).forEach((run) => run());
    await load(SEEN_FILE);
    expect(dialog()).toBeNull();
  });

  it('ayarlar geç okunursa açık işaret sayfasının üstüne çıkmaz, görüldü sayılmaz; geri tuşu sayfayı kapatır; sonraki açılışta gelir', async () => {
    const memory = createMemoryAdapter();
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prefs = createPrefsController({ ...memory, exists: (path) => held.then(() => memory.exists(path)) });
    const markIntroSeen = vi.spyOn(prefs, 'markIntroSeen');
    const titles = () =>
      page.descendants().filter((node) => node.nodeName === 'DIALOG' && node.open).map((node) => node.querySelector('h2')?.textContent);
    cleanup.push(mount(<App prefsController={prefs} />, '#/il/23'));
    await wait(0);
    const circle = page.descendants().find((node) => node.nodeName === 'BUTTON' && node.attributes.get('aria-label')?.startsWith('Harput Kalesi')) as FakeNode;
    await act(async () => void circle.dispatch('click'));
    expect(prefs.getState()).toBeNull();
    expect(titles()).toEqual(['Harput Kalesi']);

    await act(async () => {
      release();
      await prefs.load();
    });
    expect(prefs.getState()).toEqual(EMPTY_PREFS);
    expect(titles()).toEqual(['Harput Kalesi']);

    const actions = { closeOverlay: closeOpenOverlay, goBack: vi.fn(), minimize: vi.fn() };
    await act(async () => handleBackButton({ canGoBack: true }, actions));
    await wait(1000);
    expect(titles()).toEqual([]);
    expect(actions.goBack).not.toHaveBeenCalled();
    expect(markIntroSeen).not.toHaveBeenCalled();
    expect(memory.files.has(PREFS_FILE)).toBe(false);

    cleanup.splice(0).forEach((run) => run());
    const next = createPrefsController(memory);
    await next.load();
    cleanup.push(mount(<App prefsController={next} />, '#/il/23'));
    await wait(0);
    expect(titles()).toEqual(['81 il cebinde']);
  });
});
