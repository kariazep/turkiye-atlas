// Yarışma ekranı: giriş ve kapsam, yanıt kilidi, soruyu geçme, bitiş, en iyi sonuç, yarım turun sürmesi. Gerçek react-dom
// istemcisi küçük bir DOM taklidiyle çalışır; ekran okuyucunun okuyuşu ve yerleşim telefonda denenir.
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserBack, enterAddress, mount, page, type FakeNode } from './dom.testHelper';
import { App } from '../App';
import { MarkSheetProvider } from '../components/MarkSheet';
import { atlasByPlate } from '../data/atlas/index';
import { provinces } from '../data/provinces';
import { LOADING_STATE, createJournalController, readyState, type JournalState } from '../lib/journal/controller';
import { journalCounters } from '../lib/journal/derived';
import { EMPTY_JOURNAL, isWished, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { PrefsProvider } from '../lib/prefs/react';
import { QUIZ_LENGTH } from '../lib/quiz';
import { currentQuestion, quizScore } from '../lib/quizGame';
import { SAMPLE_ROUND, finishedGame, gameAtKind, optionFor, playedGame, sampleRandom } from '../lib/quizGame.testHelper';
import { QuizProvider, createQuizStore, type QuizState } from '../lib/quizState';
import { strings } from '../strings';
import { descendants, parseMarkup, textOf } from './a11yRules.testHelper';
import { JournalScreen } from './JournalScreen';
import { QuizScreen } from './QuizScreen';

const text = strings.quiz;
const nameOfPlate = (plate: number) => provinces[plate - 1].name;

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
  page.activeElement = page.body;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const random = sampleRandom();

function Current() {
  const { route } = useNavigation();
  return route.name === 'quiz' ? <QuizScreen random={random} /> : route.name === 'journal' ? <JournalScreen /> : <h1>{route.name}</h1>;
}

interface World {
  journal?: Journal | JournalState;
  quiz?: Partial<QuizState>;
  // Ayar dosyasındaki en iyi sonuç.
  best?: number;
  hash?: string;
}

async function start({ journal = EMPTY_JOURNAL, quiz, best, hash = '#/yarisma' }: World = {}) {
  const book = createJournalController({
    storage: createJournalStorage(createMemoryAdapter()),
    initialState: 'status' in journal ? journal : readyState(journal),
  });
  book.load = () => Promise.resolve();
  const files = createMemoryAdapter(best === undefined ? {} : { [PREFS_FILE]: JSON.stringify({ schemaVersion: 1, quizBest: best }) });
  const writeText = vi.fn(files.writeText);
  const prefs = createPrefsController({ ...files, writeText });
  await prefs.load();
  const store = createQuizStore(quiz);
  cleanup.push(
    mount(
      <JournalProvider controller={book}>
        <PrefsProvider controller={prefs}>
          <NavigationProvider>
            <QuizProvider store={store}>
              <MarkSheetProvider>
                <Current />
              </MarkSheetProvider>
            </QuizProvider>
          </NavigationProvider>
        </PrefsProvider>
      </JournalProvider>,
      hash,
    ),
    book.dispose,
  );
  const saved = () => JSON.parse(files.files.get(PREFS_FILE) ?? '{}').quizBest as number | undefined;
  return { book, store, writeText, saved };
}

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const all = (tag: string) => page.descendants().filter((node) => node.nodeName === tag);
const texts = (tag: string) => all(tag).map((node) => node.textContent.trim());
const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;

function target(name: string): FakeNode {
  const found = page.descendants().filter((node) => /^(BUTTON|A)$/.test(node.nodeName) && nameOf(node) === name);
  expect(found, name).toHaveLength(1);
  return found[0];
}

// Bekleme olmadan: önceki dokunuşun hemen ardından gelen dokunuş.
const press = (node: FakeNode) =>
  act(async () => {
    node.focus();
    node.dispatch('click');
  });

async function tap(name: string) {
  await wait(350);
  await press(target(name));
}

// Ekrandaki sorunun dört seçeneği, çizim sırasıyla.
const optionNodes = () => {
  const names = provinces.map(({ name }) => name);
  return all('BUTTON').filter((node) => names.includes(node.textContent.split(strings.separator)[0]));
};
const heading = () => all('H1')[0];
const live = () => page.descendants().filter((node) => node.attributes.get('aria-live') === 'polite');
const focused = () => page.activeElement;

// Verilen sayıda ilde birer yeri gidilmiş defter.
const visitedIn = (count: number) => journalWith(Object.fromEntries(provinces.slice(0, count).map(({ plate }) => [recordKeys(plate, 'yer')[0], ['2026-05-01']])));

const playRound = async (correct: number) => {
  for (let index = 0; index < QUIZ_LENGTH; index += 1) {
    await tap(nameOfPlate(optionFor(SAMPLE_ROUND, index, index < correct)));
    await tap(index === QUIZ_LENGTH - 1 ? text.finish : text.next);
  }
};

// Bütün yanıtları aynı olan turun bitiş ekranı.
async function finish(correct: boolean) {
  const world = await start({ quiz: { game: playedGame(Array<boolean>(9).fill(correct)) } });
  await tap(nameOfPlate(optionFor(SAMPLE_ROUND, 9, correct)));
  await tap(text.finish);
  return world;
}

describe('giriş', () => {
  it('başlık, açıklama, iki çip ve “Başla”; hiç oynanmadıysa en iyi sonuç yazmaz', async () => {
    await start();
    expect(texts('H1')).toEqual(['Yarışma']);
    expect(texts('P')).toEqual(['Atlasın kayıtlarından 10 soru. Süre yok.', 'Gittiğin il 10 olunca açılır.']);
    expect([target('Bütün Türkiye'), target('Gittiğim iller')].map((chip) => chip.attributes.get('aria-pressed'))).toEqual(['true', 'false']);
    expect(target('Başla').attributes.has('disabled')).toBe(false);
  });

  it('en iyi sonuç ayarlardan yazılır', async () => {
    await start({ best: 8 });
    expect(texts('P')).toContain('En iyi sonucun: 8/10');
  });

  it('“Gittiğim iller” 9 ilde pasiftir ve nedeni yazar, 10 ilde açıktır; il sayısı Defterim’dekidir', async () => {
    for (const count of [9, 10]) {
      const journal = visitedIn(count);
      expect(journalCounters(journal, atlasByPlate).provinces).toBe(count);
      await start({ journal });
      expect(target('Gittiğim iller').attributes.has('disabled'), String(count)).toBe(count === 9);
      expect(texts('P').includes('Gittiğin il 10 olunca açılır.'), String(count)).toBe(count === 9);
      cleanup.splice(0).forEach((run) => run());
    }
  });

  it('“Gittiğim iller” seçilince doğru yanıtların hepsi gidilen illerdendir; “Bütün Türkiye”de tur sınırsızdır', async () => {
    const { store } = await start({ journal: SAMPLE_JOURNAL });
    await tap('Gittiğim iller');
    await tap('Başla');
    const visited = new Set(Object.keys(SAMPLE_JOURNAL.entries).map((key) => Number(/:(\d+)-/.exec(key)?.[1])));
    const { round } = store.getState().game ?? finishedGame(0);
    expect(round.plates).toEqual(visited);
    expect(round.questions.every(({ plate }) => visited.has(plate))).toBe(true);
    cleanup.splice(0).forEach((run) => run());

    const whole = await start({ journal: SAMPLE_JOURNAL });
    await tap('Başla');
    expect(whole.store.getState().game?.round.plates).toBeNull();
  });

  it('seçimden sonra il sayısı 10’un altına inerse “Bütün Türkiye” seçilidir ve tur onunla başlar', async () => {
    const { store } = await start({ journal: visitedIn(9), quiz: { scope: 'visited' } });
    expect(target('Bütün Türkiye').attributes.get('aria-pressed')).toBe('true');
    await tap('Başla');
    expect(store.getState().game?.round.plates).toBeNull();
  });

  it.each([
    ['yükleniyor', LOADING_STATE, [], []],
    ['okunamayan defter', readyState(EMPTY_JOURNAL, 'load-failed'), [strings.journal.notices['load-failed'], ''], [strings.journal.retryLoad]],
  ] as const)('defter %s: yalnızca başlık (ve bildirim) çizilir', async (_state, journal, paragraphs, offered) => {
    await start({ journal });
    expect(texts('H1')).toEqual(['Yarışma']);
    expect(texts('P')).toEqual(paragraphs);
    expect(all('BUTTON').map((node) => node.textContent).filter(Boolean)).toEqual(offered);
  });
});

describe('soru', () => {
  it('lezzet: soru, kaydın adı, türü ve dört il; ilçe ve anlatım yanıttan önce yazmaz', async () => {
    const game = gameAtKind('lezzet');
    const question = currentQuestion(game);
    if (question?.type !== 'lezzet') throw new Error('lezzet sorusu yok');
    await start({ quiz: { game } });
    expect(heading().textContent).toBe(`Bu lezzet hangi ilin? ${question.record.name}`);
    expect(texts('P')).toContain(`${game.index + 1}/10 · ${game.index} DOĞRU`);
    expect(texts('P').some((line) => line.startsWith('Tescilli '))).toBe(true);
    expect(optionNodes().map((node) => node.textContent)).toEqual(question.options.map(nameOfPlate));
    expect(texts('P')).not.toContain(question.record.description);
    expect(texts('BUTTON')).not.toContain(text.skip);
  });

  it('yer: “Bu yer hangi ilde?” ve yerin türü', async () => {
    const game = gameAtKind('yer');
    const question = currentQuestion(game);
    if (question?.type !== 'yer') throw new Error('yer sorusu yok');
    await start({ quiz: { game } });
    expect(heading().textContent).toBe(`Bu yer hangi ilde? ${question.record.name}`);
    expect(texts('P')).toContain(strings.placeKinds[question.record.kind]);
    await tap(nameOfPlate(question.plate));
    expect(texts('P')).toContain(question.record.why);
  });

  it('il biçimi: çizimin okunuşu ili söylemez; çizim ilin haritadaki yoludur', async () => {
    await start({ quiz: { game: gameAtKind('il') } });
    expect(heading().textContent).toBe('Bu biçim hangi il?');
    const drawing = page.descendants().filter((node) => node.attributes.get('role') === 'img');
    expect(drawing.map((node) => node.attributes.get('aria-label'))).toEqual(['İl biçimi çizimi']);
    expect(drawing[0].attributes.get('viewbox')).toMatch(/^[\d.]+ [\d.]+ [\d.]+ [\d.]+$/);
    expect(drawing[0].childNodes.flatMap((node) => [...node.attributes.keys()])).not.toContain('data-plate');
  });

  it('lezzet türleri cümle içinde küçük harfledir', () => {
    const { foodCategories } = strings;
    expect((['tatli', 'icecek', 'kiler', 'diger'] as const).map((kind) => text.foodMeta(kind, foodCategories[kind]))).toEqual([
      'Tescilli tatlı',
      'Tescilli içecek',
      'Tescilli kiler ürünü',
      'Tescilli lezzet',
    ]);
  });
});

describe('yanıt', () => {
  const game = gameAtKind('lezzet');
  const { index } = game;
  const right = nameOfPlate(optionFor(SAMPLE_ROUND, index, true));
  const wrong = nameOfPlate(optionFor(SAMPLE_ROUND, index, false));

  it('yanlış yanıtta doğrusu ve verilen yanıt yazıyla ve simgeyle belirtilir; kaydın anlatımı gelir', async () => {
    await start({ quiz: { game } });
    await tap(wrong);
    const labels = optionNodes().map((node) => node.textContent);
    expect(labels.filter((label) => label.includes(strings.separator)).sort()).toEqual([`${right} · doğrusu bu`, `${wrong} · senin yanıtın`].sort());
    expect(optionNodes().filter((node) => node.querySelector('svg')).length).toBe(2);
    const question = SAMPLE_ROUND.questions[index];
    expect(question.type === 'lezzet' && texts('P').includes(question.record.description)).toBe(true);
  });

  it('doğru yanıtta “senin yanıtın” yazmaz ve sayı artar', async () => {
    await start({ quiz: { game } });
    await tap(right);
    expect(optionNodes().map((node) => node.textContent).filter((label) => label.includes(strings.separator))).toEqual([`${right} · doğrusu bu`]);
    expect(texts('P')).toContain(`${index + 1}/10 · ${index + 1} DOĞRU`);
  });

  it('ikinci dokunuş sayılmaz: aynı anda, hemen ardından ve sonra; dokunmayla ve klavyeyle', async () => {
    const { store } = await start({ quiz: { game } });
    await wait(350);
    const [first, second] = [target(wrong), target(right)];
    // İki tıklama tek işte: arada çizim olmasa da ikincisi sayılmaz.
    await act(async () => {
      first.dispatch('click', true, 0);
      second.dispatch('click', true, 0);
    });
    const { game: locked } = store.getState();
    expect(locked?.answers).toHaveLength(index + 1);
    for (const [ms, detail] of [[0, 1], [0, 0], [400, 1], [5000, 0]]) {
      await wait(ms);
      await act(async () => optionNodes().forEach((node) => void node.dispatch('click', true, detail)));
      expect(store.getState().game).toBe(locked);
    }
    expect(optionNodes().map((node) => node.attributes.get('aria-disabled'))).toEqual(['true', 'true', 'true', 'true']);
  });

  it('sonuç yanıttan önce de belgede olan canlı bölgede okunur; odak “Sonraki soru”dadır', async () => {
    await start({ quiz: { game } });
    const [region, ...others] = live();
    expect(others).toEqual([]);
    expect(region.textContent).toBe('');
    await tap(wrong);
    expect(live()[0] === region).toBe(true);
    expect(region.textContent).toBe(`Yanlış. Doğrusu: ${right}.`);
    expect(focused().textContent).toBe('Sonraki soru');
    await tap('Sonraki soru');
    expect(live()[0] === region).toBe(true);
    expect(region.textContent).toBe('');
    expect(focused() === heading()).toBe(true);
  });

  it('“Sonraki soru”nun çift dokunuşu yeni soruyu yanıtlamaz', async () => {
    const { store } = await start({ quiz: { game } });
    await tap(right);
    await tap('Sonraki soru');
    await press(optionNodes()[3]);
    expect(store.getState().game?.answers).toHaveLength(index + 1);
    await wait(350);
    await press(optionNodes()[3]);
    expect(store.getState().game?.answers).toHaveLength(index + 2);
  });

  it('son soruda düğme “Sonucu gör”dür', async () => {
    await start({ quiz: { game: playedGame(Array<boolean>(9).fill(true)) } });
    await tap(nameOfPlate(optionFor(SAMPLE_ROUND, 9, true)));
    expect(focused().textContent).toBe('Sonucu gör');
  });
});

describe('“Bu soruyu geç”', () => {
  it('yalnızca yanıtlanmamış il biçimi sorusundadır; yerine başka türden soru gelir, odak yeni sorudadır', async () => {
    const game = gameAtKind('il');
    const { store } = await start({ quiz: { game } });
    await tap('Bu soruyu geç');
    const after = store.getState().game;
    expect(after && currentQuestion(after)?.type).not.toBe('il');
    expect(after?.round.questions).toHaveLength(QUIZ_LENGTH);
    expect(after?.index).toBe(game.index);
    expect(texts('BUTTON')).not.toContain('Bu soruyu geç');
    expect(focused() === heading()).toBe(true);
    cleanup.splice(0).forEach((run) => run());

    await start({ quiz: { game } });
    await tap(nameOfPlate(optionFor(SAMPLE_ROUND, game.index, true)));
    expect(texts('BUTTON')).not.toContain('Bu soruyu geç');
  });
});

describe('bitiş', () => {
  it('on soru oynanır: sonuç, turda sorulanlar ve bağlantıları; ilk sonuç “Yeni en iyi sonucun.”', async () => {
    const { store, saved } = await start({ quiz: { game: playedGame([]) } });
    await playRound(7);
    expect(texts('H1')).toEqual(['7/10']);
    expect(focused() === heading()).toBe(true);
    expect(texts('P')).toContain('Yeni en iyi sonucun.');
    expect([saved(), store.getState().game && quizScore(store.getState().game ?? finishedGame(0))]).toEqual([7, 7]);
    const links = all('LI').map((row) => row.querySelector('a')?.attributes.get('href'));
    expect(links).toEqual(
      SAMPLE_ROUND.questions.map((question) =>
        question.type === 'il' ? `#/il/${question.plate}` : `#/il/${question.plate}/${question.type}/${encodeURIComponent(question.record.id)}`,
      ),
    );
    expect(all('LI').map((row) => row.textContent.includes('İl biçimi'))).toEqual(SAMPLE_ROUND.questions.map(({ type }) => type === 'il'));
  });

  it('en iyi sonuç yalnızca aşılınca, son yanıtla birlikte yazılır', async () => {
    for (const [score, line, writes] of [
      [6, 'En iyi sonucun: 8/10', 0],
      [8, 'En iyi sonucun: 8/10', 0],
      [9, 'Yeni en iyi sonucun.', 1],
    ] as const) {
      const played = Array.from({ length: 9 }, (_, i) => i < score);
      const { writeText, saved } = await start({ best: 8, quiz: { game: playedGame(played, 8) } });
      await tap(nameOfPlate(optionFor(SAMPLE_ROUND, 9, false)));
      expect(writeText, String(score)).toHaveBeenCalledTimes(writes);
      expect(saved()).toBe(Math.max(8, score));
      await tap('Sonucu gör');
      expect(texts('P'), String(score)).toContain(line);
      cleanup.splice(0).forEach((run) => run());
    }
  });

  it('daireden istek eklenir; işaretli kayıt gibi defterin olağan sayfası açılır', async () => {
    const { book } = await finish(true);
    const asked = SAMPLE_ROUND.questions.find(({ type }) => type === 'yer');
    if (asked?.type !== 'yer') throw new Error('yer sorusu yok');
    await tap(strings.mark.markLabel(asked.record.name));
    await tap(strings.mark.wish.yer);
    expect(isWished(book.getState().journal, 'yer', asked.record.id)).toBe(true);
    expect(Object.keys(book.getState().journal.entries)).toEqual([`yer:${asked.record.id}`]);
    expect(texts('H1')).toEqual(['10/10']);
  });

  it('“Yeniden oyna” aynı kapsamla yeni tur başlatır', async () => {
    const { store } = await finish(false);
    await tap('Yeniden oyna');
    const { game } = store.getState();
    expect([game?.index, game?.answers, game?.round === SAMPLE_ROUND]).toEqual([0, [], false]);
    expect(focused() === heading()).toBe(true);
  });
});

describe('“Gittiğim iller” tur sürerken kapanınca', () => {
  it('“Yeniden oyna” girişi “Bütün Türkiye” seçili ve ikinci seçeneğin koşulu yazılı açar', async () => {
    const { store } = await start({ journal: visitedIn(9), quiz: { scope: 'visited', game: playedGame(Array<boolean>(QUIZ_LENGTH - 1).fill(true)) } });
    await tap(nameOfPlate(optionFor(SAMPLE_ROUND, QUIZ_LENGTH - 1, true)));
    await tap(text.finish);
    await tap('Yeniden oyna');
    expect(store.getState().game).toBeNull();
    expect([target('Bütün Türkiye').attributes.get('aria-pressed'), target('Gittiğim iller').attributes.has('disabled')]).toEqual(['true', true]);
    expect(texts('P')).toContain('Gittiğin il 10 olunca açılır.');
    // Dokunulan düğme kayboldu; giriş baştan okunur.
    expect([heading().textContent, focused() === heading()]).toEqual(['Yarışma', true]);
    await tap('Başla');
    expect(store.getState().game?.round.plates).toBeNull();
  });
});

describe('yarım tur', () => {
  it('başka ekrana gidip dönünce kaldığı yerden sürer; tek geri tuşu sorudan soruya gitmez, ekrandan çıkar', async () => {
    const { store } = await start({ hash: '#/defterim' });
    await enterAddress('#/yarisma');
    await tap('Başla');
    for (let i = 0; i < 3; i += 1) {
      await wait(350);
      await press(optionNodes()[0]);
      await tap('Sonraki soru');
    }
    const { game } = store.getState();
    const shown = heading().textContent;
    expect(game?.index).toBe(3);
    await browserBack('#/defterim');
    expect(texts('H1')).toEqual(['Defterim']);
    await enterAddress('#/yarisma');
    expect(heading().textContent).toBe(shown);
    expect(store.getState().game).toBe(game);
    // Açılışta odak kapılmaz.
    expect(focused() === heading()).toBe(false);
  });

  it('biten tur, satırından açılan kayıttan geri dönünce durur; ekran yeniden açılınca giriş gelir', async () => {
    const { store } = await finish(true);
    await wait(350);
    await press(all('LI')[0].querySelector('a') as FakeNode);
    expect(texts('H1')).not.toEqual(['10/10']);
    await browserBack('#/yarisma');
    expect(texts('H1')).toEqual(['10/10']);
    const { game } = store.getState();
    cleanup.splice(0).forEach((run) => run());

    page.activeElement = page.body;
    await start({ quiz: { game } });
    expect(texts('H1')).toEqual(['Yarışma']);
    expect(focused() === page.body).toBe(true);
  });
});

describe('kaynak ve uygulama', () => {
  it('rastgele sayı yalnızca ekranda, tek yerde üretilir', () => {
    const sources = import.meta.glob<string>(['/src/lib/quiz*.{ts,tsx}', '/src/screens/QuizScreen.tsx', '/src/screens/quiz/*.tsx', '!/src/**/*.test.{ts,tsx}', '!/src/**/*.testHelper.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    const uses = Object.entries(sources).flatMap(([path, code]) =>
      [...code.matchAll(/Math\.random/g)].filter(({ index }) => !code.slice(code.lastIndexOf('\n', index), index).includes('//')).map(() => path),
    );
    expect(Object.keys(sources).length).toBeGreaterThan(4);
    expect(uses).toEqual(['/src/screens/QuizScreen.tsx']);
  });

  it('sorular atlastandır: turdaki her kayıt atlasın kendi nesnesidir', () => {
    for (const question of SAMPLE_ROUND.questions) {
      if (question.type !== 'il') {
        const { foods, places } = atlasByPlate[question.plate];
        expect([...foods, ...places]).toContain(question.record);
      }
    }
  });

  it('kutunun değeri: en iyi sonuç ya da “10 soru”', () => {
    expect([undefined, 0, 8, 10].map(text.boxValue)).toEqual(['10 soru', 'en iyi 0/10', 'en iyi 8/10', 'en iyi 10/10']);
  });

  it('#/yarisma uygulamada Yarışma’yı açar; alt gezinmede Defterim etkindir', () => {
    window.location.hash = '#/yarisma';
    const root = parseMarkup(renderToStaticMarkup(<App />));
    const byTag = (tag: string) => descendants(root).filter((item) => item.tag === tag);
    expect(byTag('h1').map(textOf)).toEqual(['Yarışma']);
    expect(byTag('a').filter(({ attrs }) => attrs['aria-current'] === 'page').map(textOf)).toEqual(['Defterim']);
  });
});
