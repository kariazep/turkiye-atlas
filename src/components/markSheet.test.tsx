// İşaret sayfası: hangi durumda ne görünür ve dokunuşlar deftere nasıl yazılır.
// Ortamda DOM yok: sayfa durağan çizilir; çizilen öğelerin işleyicileri JSX üretilirken yakalanıp doğrudan çağrılır.
// <dialog>'un kendi davranışı (dışına dokunma, Esc, odak) tarayıcı işidir, burada denenmez.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas, venuesForFood } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { createJournalController, readyState, type JournalController } from '../lib/journal/controller';
import { MAX_VISITS, type JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import type { RecordType } from '../lib/route';
import { strings } from '../strings';
import { MarkButton } from './Mark';
import { DeleteVisit, MarkSheetContent, MarkSheetProvider } from './MarkSheet';
import { MarkSheetActionsContext, useMarkSheet, type MarkSheetActions } from './markSheetContext';
import {
  SHEET_ARM_DELAY_MS,
  dateToRestore,
  isSheetArmed,
  sheetView,
  startVisit,
  toggledRating,
  withVenueMark,
  type SheetTarget,
} from './markSheetLogic';
import { RatingDots } from './Rating';

type Props = Record<string, unknown>;
const jsx = vi.hoisted(() => ({ elements: [] as { type: string; props: Record<string, unknown> }[] }));

vi.mock('react/jsx-dev-runtime', async (importOriginal) => {
  const original = await importOriginal<typeof import('react/jsx-dev-runtime')>();
  const jsxDEV: typeof original.jsxDEV = (type, props, ...rest) => {
    if (typeof type === 'string') {
      jsx.elements.push({ type, props: props as Record<string, unknown> });
    } else if (typeof type === 'function' && type.name === 'DeleteVisit') {
      // Silmenin ikinci adımı durağan çizimde görünmez; işleyicisi bileşenin kendisinden alınır.
      jsx.elements.push({ type: type.name, props: props as Record<string, unknown> });
    }
    return original.jsxDEV(type, props, ...rest);
  };
  return { ...original, jsxDEV };
});

const NOW = new Date(2026, 11, 13, 15, 30);
const TODAY = '2026-12-13';
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const PLACE = '23-harput-kalesi';
const FOOD = '23-harput-koftesi';
const VENUES = venuesForFood(atlas, FOOD);
const [VENUE, OTHER_VENUE] = VENUES;

const controllers: JournalController[] = [];

function open(entries: Record<string, JournalRecord> = {}) {
  const storage = createJournalStorage(createMemoryAdapter(), () => NOW);
  const save = vi.spyOn(storage, 'save');
  const controller = createJournalController({
    storage,
    now: () => NOW,
    initialState: readyState({ schemaVersion: 4, entries }),
  });
  controllers.push(controller);
  return { controller, save, entries: () => controller.getState().journal.entries, undoable: () => controller.getState().undoable };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
  vi.useRealTimers();
});

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

function render(controller: JournalController, node: ReactNode): string {
  jsx.elements.length = 0;
  return renderToStaticMarkup(<JournalProvider controller={controller}>{node}</JournalProvider>);
}

// Sayfanın içini çizer; işleyiciler çizilen son hâle aittir.
function sheet(controller: JournalController, target: SheetTarget) {
  const onDone = vi.fn();
  const onMarkVenue = vi.fn<(on: boolean) => void>();
  const actions = { openRecord: vi.fn(), openVisit: vi.fn(), openNewVisit: vi.fn<MarkSheetActions['openNewVisit']>() };
  const markup = render(
    controller,
    <MarkSheetActionsContext.Provider value={actions}>
      <MarkSheetContent
        target={target}
        titleId="baslik"
        titleRef={{ current: null }}
        isArmed={() => true}
        now={Date.now}
        onMarkVenue={onMarkVenue}
        onDone={onDone}
      />
    </MarkSheetActionsContext.Provider>,
  );
  return { markup, onDone, onMarkVenue, actions };
}

// Bir lezzet ziyaretinin formu, açılıştan kapanışa: her adım formu o anki hâliyle yeniden çizer, kapanış
// sağlayıcının tek kapanış işleyicisinden geçer.
function foodForm(controller: JournalController, index = 0, isNew = false) {
  let target = formOf('lezzet', FOOD, index, isNew);
  return {
    step(action: () => void) {
      const { onMarkVenue } = sheet(controller, target);
      action();
      for (const [on] of onMarkVenue.mock.calls) {
        target = withVenueMark(target, on);
      }
      return sheet(controller, target).markup;
    },
    close() {
      render(controller, <MarkSheetProvider initialTarget={target}>içerik</MarkSheetProvider>);
      closed();
    },
  };
}

// Tarayıcının "close" olayı.
function closed() {
  (element('dialog', () => true).onClose as () => void)();
}

function element(type: string, matches: (props: Props) => boolean): Props {
  const found = jsx.elements.filter((item) => item.type === type && matches(item.props));
  expect(found).toHaveLength(1);
  return found[0].props;
}

function click(text: string) {
  const props = element('button', (item) => item.children === text || item['aria-label'] === text);
  expect(props.disabled).not.toBe(true);
  (props.onClick as () => void)();
}

function change(type: string, matches: (props: Props) => boolean, target: { value?: string; checked?: boolean }) {
  (element(type, matches).onChange as (event: unknown) => void)({ target });
}

const NO_DATE = 'Tarihini hatırlamıyorum';

const isDate = (props: Props) => props.type === 'date';
const isBox = (props: Props) => props.type === 'checkbox';
const isWith = (props: Props) => props.type === 'text' && props.maxLength === 40;
const isWhere = (props: Props) => props.type === 'text' && props.maxLength === 60;

// Sayfadaki düğmelerin yazıları, sırayla.
function buttonTexts(markup: string): string[] {
  return [...markup.matchAll(/<button [^>]*>([^<]*)<\/button>/g)].map((match) => match[1]).filter((text) => text !== '');
}

const visitsOf = (...dates: string[]) => ({ visits: dates.map((date) => ({ date })) });
const formOf = (type: RecordType, id: string, index = 0, isNew = false): SheetTarget => ({ type, id, form: { index, isNew } });

describe('durum dairesi', () => {
  const circle = (entries: Record<string, JournalRecord>, type: RecordType = 'yer', id = PLACE) =>
    render(open(entries).controller, <MarkButton type={type} id={id} name="Ad" />);

  it('işaretsiz: mürekkep kenar, boş', () => {
    const markup = circle({});
    expect(markup).toContain('aria-label="Ad: işaretle ya da istek listene ekle"');
    expect(markup).toContain('border-ink');
    expect(markup).not.toContain('bg-accent');
    expect(markup).not.toContain('<svg');
  });

  it('istekli: vurgu kenar, ortada 7 piksel nokta', () => {
    const markup = circle({ [`yer:${PLACE}`]: { wish: '2026-12-01' } });
    expect(markup).toContain('aria-label="Ad: istek listende, seçenekleri aç"');
    expect(markup).toMatch(/<button [^>]*border-accent bg-transparent/);
    expect(markup).toMatch(/<span aria-hidden="true" class="size-\[7px\] rounded-full bg-accent"><\/span>/);
    expect(markup).not.toContain('<svg');
  });

  it('gidilmiş: vurgu zemin, onay; ad türe göre', () => {
    for (const [type, id, verb] of [['yer', PLACE, 'gittim'], ['lezzet', FOOD, 'yedim'], ['mekan', VENUE.id, 'gittim']] as const) {
      const markup = circle({ [`${type}:${id}`]: visitsOf('2026-01-01') }, type, id);
      expect(markup).toContain(`aria-label="Ad: ${verb} olarak işaretli, seçenekleri aç"`);
      expect(markup).toMatch(/<button [^>]*bg-accent text-on-accent/);
      expect(markup).toContain('<svg');
    }
  });

  it('her durumda sayfayı açar, 44 pikseldir ve kendisi bir şey kaydetmez', () => {
    const cases: Record<string, JournalRecord>[] = [
      {},
      { [`yer:${PLACE}`]: { wish: '2026-12-01' } },
      { [`yer:${PLACE}`]: visitsOf('2026-01-01') },
    ];
    for (const entries of cases) {
      const { controller } = open(entries);
      const before = controller.getState();
      const openRecord = vi.fn();
      const markup = render(
        controller,
        <MarkSheetActionsContext.Provider value={{ openRecord, openNewVisit: vi.fn(), openVisit: vi.fn() }}>
          <MarkButton type="yer" id={PLACE} name="Ad" />
        </MarkSheetActionsContext.Provider>,
      );
      expect(markup).toContain('aria-haspopup="dialog"');
      expect(markup).not.toContain('aria-pressed');
      expect(markup).toContain('size-touch-min');
      (element('button', () => true).onClick as () => void)();
      expect(openRecord.mock.calls).toEqual([['yer', PLACE]]);
      expect(controller.getState()).toBe(before);
    }
  });
});

describe('sayfanın görünümü (karar)', () => {
  const journal = {
    schemaVersion: 4,
    entries: {
      'yer:istek': { wish: '2026-12-01' },
      'yer:gidilen': { visits: [{ date: '2026-08-14', rating: 4 }, { date: '2025-05-03', note: 'n' }] },
      'yer:dolu': { visits: Array.from({ length: MAX_VISITS }, () => ({ date: '2026-01-01' })) },
    },
  } as const;

  it('işaretsiz, istekli ve gidilmiş', () => {
    expect(sheetView(journal, { type: 'yer', id: 'yok' })).toEqual({ kind: 'unmarked' });
    expect(sheetView(journal, { type: 'yer', id: 'istek' })).toEqual({ kind: 'wished', wish: '2026-12-01' });
    expect(sheetView(journal, { type: 'yer', id: 'gidilen' })).toEqual({
      kind: 'visited',
      date: '2026-08-14',
      rating: 4,
      count: 2,
      canAdd: true,
    });
    expect(sheetView(journal, { type: 'yer', id: 'dolu' })).toMatchObject({ canAdd: false });
  });

  it('form, istenen sıradaki ziyareti gösterir; ziyaret yoksa kaydın durumuna döner', () => {
    expect(sheetView(journal, formOf('yer', 'gidilen', 1))).toEqual({
      kind: 'form',
      index: 1,
      isNew: false,
      visit: { date: '2025-05-03', note: 'n' },
    });
    expect(sheetView(journal, formOf('yer', 'gidilen', 2)).kind).toBe('visited');
    expect(sheetView(journal, formOf('yer', 'yok', 0, true)).kind).toBe('unmarked');
  });
});

describe('kaydın durumuna göre sayfa', () => {
  it('işaretsiz: başlık ve türe göre iki düğme', () => {
    const cases: [RecordType, string, string[]][] = [
      ['yer', PLACE, ['Gittim', 'Gitmek istiyorum']],
      ['lezzet', FOOD, ['Yedim', 'Tatmak istiyorum']],
      ['mekan', VENUE.id, ['Gittim', 'Gitmek istiyorum']],
    ];
    for (const [type, id, texts] of cases) {
      const { markup } = sheet(open().controller, { type, id });
      expect(buttonTexts(markup)).toEqual(texts);
      expect(markup).toMatch(/<h2 id="baslik" tabindex="-1"/);
      expect(markup).not.toContain('<input');
    }
    expect(sheet(open().controller, { type: 'yer', id: PLACE }).markup).toContain('>Harput Kalesi</h2>');
  });

  it('“Gitmek istiyorum” bugünün tarihiyle kaydeder ve sayfayı kapatır', () => {
    const { controller, entries } = open();
    const { onDone } = sheet(controller, { type: 'yer', id: PLACE });
    click('Gitmek istiyorum');
    expect(entries()).toEqual({ [`yer:${PLACE}`]: { wish: TODAY } });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('istekli: tarih, “Gittim” ve “İstekten çıkar”; çıkarınca istek kalkar ve sayfa kapanır', () => {
    const { controller, entries } = open({ [`yer:${PLACE}`]: { wish: '2026-12-01' } });
    const { markup, onDone } = sheet(controller, { type: 'yer', id: PLACE });
    expect(markup).toContain('>İstek listende · 01.12.2026</p>');
    expect(buttonTexts(markup)).toEqual(['Gittim', 'İstekten çıkar']);
    click('İstekten çıkar');
    expect(entries()).toEqual({});
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('gidilmiş: özet, “Bir ziyaret daha ekle” ve “Kaydı aç”; puan ve sayı yalnızca varsa', () => {
    const key = `yer:${PLACE}`;
    const summary = (record: JournalRecord) => sheet(open({ [key]: record }).controller, { type: 'yer', id: PLACE }).markup;
    const full = summary({ visits: [{ date: '2026-08-14', rating: 4 }, { date: '2025-05-03' }] });
    expect(full).toContain('>Son: 14.08.2026 · 4/5 · 2 kez</p>');
    expect(buttonTexts(full)).toEqual(['Bir ziyaret daha ekle', 'Kaydı aç']);
    expect(summary({ visits: [{ date: '2026-08-14' }] })).toContain('>Son: 14.08.2026</p>');
    expect(summary({ visits: [{ date: '2026-08-14', rating: 5 }] })).toContain('>Son: 14.08.2026 · 5/5</p>');
    expect(summary(visitsOf('2026-08-14', '2026-01-01'))).toContain('>Son: 14.08.2026 · 2 kez</p>');
  });

  it('özet: tarihi bilinmeyende “Son:” yazılmaz; tarihli ziyaret de varsa o yazılır', () => {
    const summary = (record: JournalRecord) => sheet(open({ [`yer:${PLACE}`]: record }).controller, { type: 'yer', id: PLACE }).markup;
    expect(summary({ visits: [{ rating: 4 }, {}] })).toContain('>Tarihi bilinmiyor · 4/5 · 2 kez</p>');
    expect(summary({ visits: [{}] })).toContain('>Tarihi bilinmiyor</p>');
    for (const visits of [[{}, { date: '2026-08-14' }], [{ date: '2026-08-14' }, {}]]) {
      const markup = summary({ visits });
      expect(markup).toContain('>Son: 14.08.2026 · 2 kez</p>');
      expect(markup).not.toContain('Tarihi bilinmiyor');
    }
  });

  it('“Kaydı aç” deftere dokunmadan sayfayı kapatır', () => {
    const { controller } = open({ [`yer:${PLACE}`]: visitsOf('2026-08-14') });
    const before = controller.getState();
    const { onDone } = sheet(controller, { type: 'yer', id: PLACE });
    click('Kaydı aç');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(controller.getState()).toBe(before);
  });

  it('ziyaret sınırı doluysa “Bir ziyaret daha ekle” pasiftir', () => {
    const full = { [`yer:${PLACE}`]: { visits: Array.from({ length: MAX_VISITS }, () => ({ date: '2026-01-01' })) } };
    sheet(open(full).controller, { type: 'yer', id: PLACE });
    expect(element('button', (props) => props.children === 'Bir ziyaret daha ekle').disabled).toBe(true);
  });
});

describe('“Gittim”', () => {
  it('düğme yeni ziyaret formunu bir kez ister; sayfa kapanmaz', () => {
    const cases: [string, Record<string, JournalRecord>][] = [
      ['Gittim', {}],
      ['Bir ziyaret daha ekle', { [`yer:${PLACE}`]: visitsOf('2026-01-01') }],
    ];
    for (const [text, entries] of cases) {
      const { onDone, actions } = sheet(open(entries).controller, { type: 'yer', id: PLACE });
      click(text);
      expect(actions.openNewVisit.mock.calls).toEqual([['yer', PLACE]]);
      expect(onDone).not.toHaveBeenCalled();
    }
  });

  it('istendiği an bugünün tarihiyle tek ziyaret kaydedilir; form doldurulmasa da durur', async () => {
    const { controller, entries, save } = open({ [`yer:${PLACE}`]: { wish: '2026-01-01' } });
    let actions: MarkSheetActions | undefined;
    function Capture() {
      actions = useMarkSheet();
      return null;
    }
    render(controller, <MarkSheetProvider><Capture /></MarkSheetProvider>);
    actions?.openNewVisit('yer', PLACE);
    expect(save).toHaveBeenCalledTimes(1);
    await controller.flush();
    expect(entries()).toEqual({ [`yer:${PLACE}`]: visitsOf(TODAY) });
    // Atlasta olmayan kayıtta ziyaret eklenmez.
    actions?.openNewVisit('yer', 'yok');
    expect(Object.keys(entries())).toEqual([`yer:${PLACE}`]);
  });

  it('açılan form yeni ziyaretindir; eklenemezse form açılmaz', () => {
    const { controller } = open({ 'yer:a': visitsOf('2026-01-01') });
    expect(startVisit(controller, 'yer', 'a')).toEqual({ type: 'yer', id: 'a', form: { index: 1, isNew: true } });
    expect(startVisit({ addVisit: () => undefined }, 'yer', 'a')).toBeUndefined();
  });
});

describe('ziyaret formu', () => {
  const placeKey = `yer:${PLACE}`;
  const foodKey = `lezzet:${FOOD}`;
  const visit = (controller: JournalController, key: string, index = 0) =>
    controller.getState().journal.entries[key].visits?.[index];

  it('yeni ziyarette alanlar, “Bugünün tarihiyle kaydedildi” ve “Bitti”; silme yok', () => {
    const { controller } = open({ [placeKey]: visitsOf(TODAY) });
    const { markup, onDone } = sheet(controller, formOf('yer', PLACE, 0, true));
    expect(markup).toContain('>Bugünün tarihiyle kaydedildi</p>');
    for (const label of ['TARİH', 'PUAN', 'KİMİNLE', 'NOT']) {
      expect(markup).toContain(`>${label}</`);
    }
    expect(buttonTexts(markup)).toEqual([NO_DATE, 'Bitti']);
    expect(element('textarea', () => true).maxLength).toBe(500);
    click('Bitti');
    expect(onDone).toHaveBeenCalledTimes(1);
    // Tarih değişmişse cümle görünmez.
    const { controller: older } = open({ [placeKey]: visitsOf('2026-12-01') });
    expect(sheet(older, formOf('yer', PLACE, 0, true)).markup).not.toContain('Bugünün tarihiyle kaydedildi');
  });

  it('metin alanlarının çizgisi ikincil yazı renginde (boş alan zeminden seçilsin)', () => {
    const { controller } = open({ [foodKey]: visitsOf(TODAY) });
    const { markup } = sheet(controller, formOf('lezzet', FOOD, 0, true));
    const fields = [...markup.matchAll(/<(?:input|textarea) [^>]*class="([^"]*)"/g)].map((m) => m[1].split(' '));
    // Tarih, kiminle, nerede, not.
    expect(fields).toHaveLength(4);
    for (const names of fields) {
      expect(names).toContain('border-ink-muted');
      expect(names).not.toContain('border-divider');
    }
  });

  it('düzenlemede dolu alanlar ve iki adımlı silme', () => {
    const { controller, entries } = open({
      [placeKey]: { visits: [{ date: '2026-08-14', rating: 3, with: 'Ailemle', note: 'eski not' }, { date: '2025-01-01' }] },
    });
    const { markup, onDone } = sheet(controller, formOf('yer', PLACE));
    expect(markup).not.toContain('Bugünün tarihiyle kaydedildi');
    expect(markup).toContain('value="2026-08-14"');
    expect(element('input', isWith).value).toBe('Ailemle');
    expect(markup).toContain('>eski not</textarea>');
    expect(buttonTexts(markup)).toEqual([NO_DATE, 'Ailemle', 'Bitti', 'Ziyareti sil']);
    click('Ziyareti sil');
    expect(entries()[placeKey].visits).toHaveLength(2);
    expect(onDone).not.toHaveBeenCalled();

    const onDelete = vi.fn();
    const confirm = render(controller, <DeleteVisit isArmed={() => true} now={Date.now} onDelete={onDelete} initialConfirming />);
    expect(confirm).toContain('>Puan ve not silinir.</p>');
    expect(buttonTexts(confirm)).toEqual(['Sil', 'Vazgeç']);
    click('Vazgeç');
    expect(onDelete).not.toHaveBeenCalled();
    // "Sil" onay açıldıktan 350 ms sonra çalışır.
    vi.advanceTimersByTime(349);
    click('Sil');
    expect(onDelete).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    click('Sil');
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('tarih en çok bugündür; ileri ya da boş tarih deftere girmez', () => {
    const { controller, entries } = open({ [placeKey]: visitsOf('2026-08-14') });
    sheet(controller, formOf('yer', PLACE));
    expect(element('input', isDate).max).toBe(TODAY);
    for (const value of ['2026-12-14', '']) {
      change('input', isDate, { value });
      expect(entries()[placeKey]).toEqual(visitsOf('2026-08-14'));
    }
    change('input', isDate, { value: '2026-08-10' });
    expect(entries()[placeKey]).toEqual(visitsOf('2026-08-10'));
  });

  it('“Tarihini hatırlamıyorum” yeni ve eski ziyarette tarih alanının altındadır; seçili olduğu okunur, 44 pikseldir', () => {
    for (const isNew of [true, false]) {
      for (const [date, pressed] of [[TODAY, 'false'], ['2020-08-14', 'false'], [undefined, 'true']] as const) {
        const { controller } = open({ [placeKey]: { visits: [date === undefined ? {} : { date }] } });
        const { markup } = sheet(controller, formOf('yer', PLACE, 0, isNew));
        const [chip] = new RegExp(`<button [^>]*>${NO_DATE}</button>`).exec(markup) ?? [''];
        expect(chip).toContain(`aria-pressed="${pressed}"`);
        for (const name of ['min-h-touch-min', 'max-w-full', 'wrap-anywhere']) {
          expect(chip).toContain(name);
        }
        const order = ['>TARİH</label>', 'type="date"', chip, '>PUAN</p>'].map((part) => markup.indexOf(part));
        expect(order).toEqual([...order].sort((a, b) => a - b));
        expect(order[0]).toBeGreaterThan(0);
      }
    }
  });

  it('çipe dokunmak yalnızca tarihi siler ve hemen kaydeder; tarih alanı boş metin gösterir', () => {
    const details = { rating: 3, with: 'Ailemle', where: { venue: VENUE.id }, note: 'eski not' } as const;
    const { controller, entries, save } = open({ [foodKey]: { visits: [{ date: '2026-08-14', ...details }, { date: '2025-01-01' }] } });
    sheet(controller, formOf('lezzet', FOOD));
    click(NO_DATE);
    expect(entries()).toStrictEqual({ [foodKey]: { visits: [details, { date: '2025-01-01' }] } });
    expect(save).toHaveBeenCalledTimes(1);
    sheet(controller, formOf('lezzet', FOOD));
    expect(element('input', isDate).value).toBe('');
  });

  it('tarihsiz ziyarette boş ya da ileri tarih yok sayılır; geçerli tarih yazılır', () => {
    const { controller, entries } = open({ [placeKey]: { visits: [{ rating: 4 }] } });
    sheet(controller, formOf('yer', PLACE));
    for (const value of ['', '2026-12-14']) {
      change('input', isDate, { value });
      expect(entries()[placeKey]).toStrictEqual({ visits: [{ rating: 4 }] });
    }
    change('input', isDate, { value: '2020-08-14' });
    expect(entries()[placeKey]).toStrictEqual({ visits: [{ date: '2020-08-14', rating: 4 }] });
  });

  it('geri gelecek tarih: hatırlanan; yoksa ya da ileri tarihliyse bugün', () => {
    expect(dateToRestore('2020-08-14', TODAY)).toBe('2020-08-14');
    expect(dateToRestore(TODAY, TODAY)).toBe(TODAY);
    expect(dateToRestore('2026-12-14', TODAY)).toBe(TODAY);
    expect(dateToRestore(undefined, TODAY)).toBe(TODAY);
  });

  it('puan: beş düğme, dokunulan yazılır, seçili olana yeniden dokunmak siler', () => {
    const { controller } = open({ [placeKey]: visitsOf(TODAY) });
    const { markup } = sheet(controller, formOf('yer', PLACE));
    const dots = [...markup.matchAll(/<button [^>]*aria-label="\d puan"[^>]*>/g)].map((match) => match[0]);
    expect(dots).toHaveLength(5);
    for (const [index, dot] of dots.entries()) {
      expect(dot).toContain(`aria-label="${index + 1} puan"`);
      expect(dot).toContain('aria-pressed="false"');
      expect(dot).toContain('size-touch-min');
    }
    click('4 puan');
    expect(visit(controller, placeKey)).toEqual({ date: TODAY, rating: 4 });
    const rated = sheet(controller, formOf('yer', PLACE)).markup;
    expect(rated.match(/size-5 rounded-full border border-ink bg-ink/g)).toHaveLength(4);
    expect(rated.match(/aria-pressed="true"/g)).toHaveLength(1);
    click('4 puan');
    expect(visit(controller, placeKey)).toEqual({ date: TODAY });
    expect(toggledRating(4, 2)).toBe(2);
  });

  it('“Kiminle” çipi alanı doldurur; öneriler son kullanılanlardır', () => {
    const { controller } = open({
      [placeKey]: visitsOf(TODAY),
      'yer:b': { visits: [{ date: '2026-01-01', with: 'Ailemle' }, { date: '2026-02-01', with: 'Arkadaşlarla' }] },
    });
    const { markup } = sheet(controller, formOf('yer', PLACE));
    expect(buttonTexts(markup).slice(0, 3)).toEqual([NO_DATE, 'Arkadaşlarla', 'Ailemle']);
    click('Ailemle');
    expect(visit(controller, placeKey)).toEqual({ date: TODAY, with: 'Ailemle' });
    sheet(controller, formOf('yer', PLACE));
    expect(element('input', isWith).value).toBe('Ailemle');
  });

  it('yazılan metin her tuşta deftere gider ve sayfa kapanışındaki flush ile hemen yazılır', async () => {
    const { controller, save } = open({ [foodKey]: visitsOf(TODAY) });
    sheet(controller, formOf('lezzet', FOOD));
    change('input', isWith, { value: 'Ailemle' });
    change('input', isWhere, { value: 'Evde' });
    change('textarea', () => true, { value: 'yarım kal' });
    expect(visit(controller, foodKey)).toEqual({ date: TODAY, with: 'Ailemle', where: { text: 'Evde' }, note: 'yarım kal' });
    expect(save).not.toHaveBeenCalled();
    await controller.flush();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('“Nerede” yalnızca lezzette vardır; lezzete bağlı mekânlar çiptir', () => {
    for (const [type, id] of [['yer', PLACE], ['mekan', VENUE.id]] as const) {
      const { markup } = sheet(open({ [`${type}:${id}`]: visitsOf(TODAY) }).controller, formOf(type, id));
      expect(markup).not.toContain('>NEREDE<');
    }
    const { markup } = sheet(open({ [foodKey]: visitsOf(TODAY) }).controller, formOf('lezzet', FOOD));
    expect(markup).toContain('>NEREDE</label>');
    expect(buttonTexts(markup)).toEqual([NO_DATE, ...VENUES.map((venue) => esc(venue.name)), 'Bitti', 'Ziyareti sil']);
    // Mekân seçilmeden kutu yok.
    expect(markup).not.toContain('type="checkbox"');
  });

  it('mekân çipi metnin yerine yalnızca mekânı yazar; mekânı işaretlemez', () => {
    const { controller, entries } = open({ [foodKey]: { visits: [{ date: '2026-08-14', where: { text: 'Evde' } }] } });
    sheet(controller, formOf('lezzet', FOOD));
    expect(element('input', isWhere).value).toBe('Evde');
    click(VENUE.name);
    expect(entries()).toEqual({ [foodKey]: { visits: [{ date: '2026-08-14', where: { venue: VENUE.id } }] } });
    const { markup } = sheet(controller, formOf('lezzet', FOOD));
    expect(element('input', isWhere).value).toBe('');
    expect(markup.match(/aria-pressed="true"/g)).toHaveLength(1);
    // Seçili çipe yeniden dokunmak seçimi, metin yazmak da mekânı kaldırır.
    click(VENUE.name);
    expect(visit(controller, foodKey)).toEqual({ date: '2026-08-14' });
    sheet(controller, formOf('lezzet', FOOD));
    click(VENUE.name);
    sheet(controller, formOf('lezzet', FOOD));
    change('input', isWhere, { value: 'Çarşıda' });
    expect(entries()).toEqual({ [foodKey]: { visits: [{ date: '2026-08-14', where: { text: 'Çarşıda' } }] } });
  });
});

describe('“Mekânı da Gittim olarak işaretle”', () => {
  const foodKey = `lezzet:${FOOD}`;
  const venueKey = `mekan:${VENUE.id}`;
  const otherKey = `mekan:${OTHER_VENUE.id}`;
  const chosen = (venue: string, date = '2026-08-14') => ({ [foodKey]: { visits: [{ date, where: { venue } }] } });

  it('önceden seçilmiş mekânda kapalı gelir; mekân o tarihte işaretliyse ya da atlasta yoksa görünmez', () => {
    const { markup } = sheet(open(chosen(VENUE.id)).controller, formOf('lezzet', FOOD));
    expect(markup).toContain(`${strings.mark.markVenueToo}</label>`);
    expect(strings.mark.markVenueToo).toBe('Mekânı da Gittim olarak işaretle');
    expect(element('input', isBox).checked).toBe(false);

    const marked = { ...chosen(VENUE.id), [venueKey]: visitsOf('2026-08-14') };
    expect(sheet(open(marked).controller, formOf('lezzet', FOOD)).markup).not.toContain('type="checkbox"');
    const otherDay = { ...chosen(VENUE.id), [venueKey]: visitsOf('2026-08-13') };
    expect(sheet(open(otherDay).controller, formOf('lezzet', FOOD)).markup).toContain('type="checkbox"');
    // Mekânın ziyaret sınırı doluysa işaretlenemez; kutu da görünmez.
    const full = (count: number) => ({
      ...chosen(VENUE.id),
      [venueKey]: visitsOf(...Array.from({ length: count }, () => '2026-01-01')),
    });
    expect(sheet(open(full(MAX_VISITS)).controller, formOf('lezzet', FOOD)).markup).not.toContain('type="checkbox"');
    expect(sheet(open(full(MAX_VISITS - 1)).controller, formOf('lezzet', FOOD)).markup).toContain('type="checkbox"');
    expect(sheet(open(chosen('99-yok')).controller, formOf('lezzet', FOOD)).markup).not.toContain('type="checkbox"');
  });

  it('çip seçilince açılır, kapatılmışsa yeni seçimde yeniden açılır; kutu deftere dokunmaz', () => {
    const { controller } = open({ [foodKey]: visitsOf('2026-08-14') });
    const form = foodForm(controller);
    form.step(() => click(VENUE.name));
    expect(element('input', isBox).checked).toBe(true);
    const before = controller.getState();
    form.step(() => change('input', isBox, { checked: false }));
    expect(element('input', isBox).checked).toBe(false);
    form.step(() => change('input', isBox, { checked: true }));
    expect(element('input', isBox).checked).toBe(true);
    form.step(() => change('input', isBox, { checked: false }));
    expect(controller.getState()).toBe(before);
    form.step(() => click(OTHER_VENUE.name));
    expect(element('input', isBox).checked).toBe(true);
  });

  it('tarihi bilinmeyen ziyarette yalnızca mekânın hiç ziyareti yokken görünür; kapanışta mekâna tarihsiz ziyaret eklenir', () => {
    const undated = { [foodKey]: { visits: [{ where: { venue: VENUE.id } }] } };
    const boxIn = (entries: Record<string, JournalRecord>) =>
      sheet(open(entries).controller, formOf('lezzet', FOOD)).markup.includes('type="checkbox"');
    expect(boxIn(undated)).toBe(true);
    expect(boxIn({ ...undated, [venueKey]: { wish: '2026-01-01' } })).toBe(true);
    expect(boxIn({ ...undated, [venueKey]: visitsOf('2026-08-14') })).toBe(false);
    expect(boxIn({ ...undated, [venueKey]: { visits: [{}] } })).toBe(false);
    // Tarihli lezzet ziyaretinde mekânın tarihsiz ziyareti o günün ziyareti sayılmaz.
    expect(boxIn({ ...chosen(VENUE.id), [venueKey]: { visits: [{}] } })).toBe(true);

    const { controller, entries, undoable } = open({ ...undated, [venueKey]: { wish: '2026-01-01' } });
    const form = foodForm(controller);
    form.step(() => change('input', isBox, { checked: true }));
    form.close();
    expect(entries()).toStrictEqual({ ...undated, [venueKey]: { visits: [{}] } });
    expect(undoable()?.label).toBe('visit-added');
  });

  it('tarihi bilinmeyen ziyarette mekân zaten ziyaretliyse kapanışta defter değişmez', () => {
    const { controller, entries } = open({ [foodKey]: { visits: [{}] }, [venueKey]: visitsOf('2020-01-01') });
    const form = foodForm(controller);
    expect(form.step(() => click(VENUE.name))).not.toContain('type="checkbox"');
    form.close();
    expect(entries()[venueKey]).toEqual(visitsOf('2020-01-01'));
  });

  it('yanlış çipten sonra doğru çip: kapanınca yalnızca son seçilen mekân işaretlenir', () => {
    const { controller, entries } = open({ [foodKey]: visitsOf('2026-08-14') });
    const form = foodForm(controller);
    form.step(() => click(VENUE.name));
    form.step(() => click(OTHER_VENUE.name));
    expect(Object.keys(entries())).toEqual([foodKey]);
    form.close();
    expect(entries()).toEqual({ ...chosen(OTHER_VENUE.id), [otherKey]: visitsOf('2026-08-14') });
  });

  it('mekândan sonra tarih değişirse mekân yalnızca son tarihle işaretlenir', () => {
    const { controller, entries } = open({ [foodKey]: visitsOf('2026-08-14') });
    const form = foodForm(controller);
    form.step(() => click(VENUE.name));
    form.step(() => change('input', isDate, { value: '2026-08-10' }));
    form.close();
    expect(entries()).toEqual({ ...chosen(VENUE.id, '2026-08-10'), [venueKey]: visitsOf('2026-08-10') });
  });

  it('kutu kapatıldıysa mekân işaretlenmez, seçim yazılı kalır', () => {
    const { controller, entries } = open({ [foodKey]: visitsOf('2026-08-14') });
    const form = foodForm(controller);
    form.step(() => click(VENUE.name));
    form.step(() => change('input', isBox, { checked: false }));
    form.close();
    expect(entries()).toEqual(chosen(VENUE.id));
  });

  it('seçim kaldırıldıysa ya da yerine metin yazıldıysa mekân işaretlenmez', () => {
    for (const undoChoice of [() => click(VENUE.name), () => change('input', isWhere, { value: 'Evde' })]) {
      const { controller, entries } = open({ [foodKey]: visitsOf('2026-08-14') });
      const form = foodForm(controller);
      form.step(() => click(VENUE.name));
      form.step(undoChoice);
      form.close();
      expect(Object.keys(entries())).toEqual([foodKey]);
    }
  });

  it('mekânı önceden seçilmiş ziyaret dokunulmadan kapatılınca defter değişmez', () => {
    const { controller } = open(chosen(VENUE.id));
    const before = controller.getState().journal;
    foodForm(controller).close();
    expect(controller.getState().journal).toBe(before);
  });

  it('mekân o tarihte zaten işaretliyse çip seçilince kutu görünmez, kapanışta ziyaret eklenmez', () => {
    const { controller, entries } = open({ [foodKey]: visitsOf('2026-08-14'), [venueKey]: visitsOf('2026-08-14') });
    const form = foodForm(controller);
    expect(form.step(() => click(VENUE.name))).not.toContain('type="checkbox"');
    form.close();
    expect(entries()).toEqual({ ...chosen(VENUE.id), [venueKey]: visitsOf('2026-08-14') });
  });

  it('sağlayıcı kutunun son değerini kullanır; yineleyen kapanış ikinci kez işaretlemez', () => {
    const { controller, entries } = open(chosen(VENUE.id));
    const target = formOf('lezzet', FOOD);
    render(controller, <MarkSheetProvider initialTarget={withVenueMark(target, true)}>içerik</MarkSheetProvider>);
    vi.advanceTimersByTime(SHEET_ARM_DELAY_MS);
    change('input', isBox, { checked: false });
    closed();
    expect(entries()).toEqual(chosen(VENUE.id));

    render(controller, <MarkSheetProvider initialTarget={target}>içerik</MarkSheetProvider>);
    vi.advanceTimersByTime(SHEET_ARM_DELAY_MS);
    change('input', isBox, { checked: true });
    closed();
    expect(entries()).toEqual({ ...chosen(VENUE.id), [venueKey]: visitsOf('2026-08-14') });
    controller.undo();
    closed();
    expect(entries()).toEqual(chosen(VENUE.id));
  });

  it('ziyaret formda silinince mekân işaretlenmez; sıradaki ziyaret de etkilenmez', () => {
    const next = { date: '2026-08-01', where: { venue: OTHER_VENUE.id } };
    const { controller, entries, undoable } = open({
      [foodKey]: { visits: [{ date: '2026-08-14', where: { venue: VENUE.id } }, next] },
    });
    const marking = withVenueMark(formOf('lezzet', FOOD), true);
    render(controller, <MarkSheetProvider initialTarget={marking}>içerik</MarkSheetProvider>);
    // close() olmayan çok eski WebView: kapanış, silmeden önce ve aynı anda gelir.
    (element('dialog', () => true).ref as { current: unknown }).current = {};
    (element('DeleteVisit', () => true).onDelete as () => void)();
    expect(entries()).toEqual({ [foodKey]: { visits: [next] } });
    expect(undoable()?.label).toBe('visit-removed');
    // Tarayıcının sonradan gelen "close" olayı.
    closed();
    expect(entries()).toEqual({ [foodKey]: { visits: [next] } });
    // Ziyaret defterde yoksa da bir şey yapılmaz.
    controller.removeVisit('lezzet', FOOD, 0);
    render(controller, <MarkSheetProvider initialTarget={marking}>içerik</MarkSheetProvider>);
    closed();
    expect(entries()).toEqual({});
  });

  it('yeni ziyarette kapanıştan sonra geri al lezzeti ve mekânı birlikte eski hâline döndürür', () => {
    const { controller, entries, undoable } = open({ [foodKey]: { wish: '2026-01-01' }, [venueKey]: { wish: '2026-02-01' } });
    const before = controller.getState().journal;
    const index = controller.addVisit('lezzet', FOOD);
    const form = foodForm(controller, index, true);
    form.step(() => click(VENUE.name));
    form.step(() => change('input', isDate, { value: '2026-12-01' }));
    form.close();
    expect(entries()[venueKey]).toEqual(visitsOf('2026-12-01'));
    expect(undoable()?.label).toBe('visit-first');
    controller.undo();
    expect(controller.getState().journal).toBe(before);
  });

  it('düzenlemede kapanıştaki işaretleme “visit-added” olarak geri alınır; kapanışta hemen kaydedilir', () => {
    const { controller, entries, save, undoable } = open(chosen(VENUE.id));
    const form = foodForm(controller);
    form.step(() => change('input', isBox, { checked: true }));
    expect(undoable()).toBeNull();
    form.close();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].entries[venueKey]).toEqual(visitsOf('2026-08-14'));
    expect(undoable()?.label).toBe('visit-added');
    controller.undo();
    expect(entries()).toEqual(chosen(VENUE.id));
  });
});

describe('çift dokunuş koruması', () => {
  // Sayfayı sahte saatle açar; dialog: tarayıcı öğesinin yerine geçen nesne.
  function openAt(entries: Record<string, JournalRecord>, target: SheetTarget = { type: 'yer', id: PLACE }) {
    const opened = open(entries);
    const clock = { ms: 1000 };
    const close = vi.fn();
    render(opened.controller, <MarkSheetProvider initialTarget={target} now={() => clock.ms}>içerik</MarkSheetProvider>);
    const dialog = element('dialog', () => true);
    (dialog.ref as { current: unknown }).current = { close };
    const tapOutside = () => (dialog.onClick as (event: unknown) => void)({ target: dialog, currentTarget: dialog });
    return { ...opened, clock, close, tapOutside };
  }

  it('dokunuş açılıştan 350 ms sonra geçerlidir; geri giden saat sayfayı kilitlemez', () => {
    expect(SHEET_ARM_DELAY_MS).toBe(350);
    expect(isSheetArmed(1000, 1000)).toBe(false);
    expect(isSheetArmed(1000, 1349)).toBe(false);
    expect(isSheetArmed(1000, 1350)).toBe(true);
    expect(isSheetArmed(1000, 999)).toBe(true);
  });

  it('erken dokunuşta işlem düğmeleri deftere yazmaz ve sayfayı kapatmaz; süre geçince çalışır', () => {
    const wished = { [`yer:${PLACE}`]: { wish: '2026-12-01' } };
    const visited = { [`yer:${PLACE}`]: visitsOf('2026-01-01') };
    const cases: [text: string, before: Record<string, JournalRecord>, after: Record<string, JournalRecord>, closes: number][] = [
      ['Gittim', {}, { [`yer:${PLACE}`]: visitsOf(TODAY) }, 0],
      ['Gitmek istiyorum', {}, { [`yer:${PLACE}`]: { wish: TODAY } }, 1],
      ['İstekten çıkar', wished, {}, 1],
      ['Bir ziyaret daha ekle', visited, { [`yer:${PLACE}`]: visitsOf('2026-01-01', TODAY) }, 0],
      ['Kaydı aç', visited, visited, 1],
    ];
    for (const [text, before, after, closes] of cases) {
      const { entries, clock, close } = openAt(before);
      clock.ms += 349;
      click(text);
      expect(entries(), text).toEqual(before);
      expect(close, text).not.toHaveBeenCalled();
      clock.ms += 1;
      click(text);
      expect(entries(), text).toEqual(after);
      expect(close, text).toHaveBeenCalledTimes(closes);
    }
  });

  it('erken dış dokunuş sayfayı kapatmaz', () => {
    const { clock, close, tapOutside } = openAt({});
    tapOutside();
    expect(close).not.toHaveBeenCalled();
    clock.ms += 350;
    tapOutside();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('yeni açılan formda puan, çipler, kutu ve “Bitti” süre geçmeden bir şey yapmaz; metin ve tarih beklemez', () => {
    const key = `lezzet:${FOOD}`;
    const start = {
      [key]: { visits: [{ date: TODAY, where: { venue: VENUE.id } }, { date: '2026-01-01', with: 'Ailemle' }] },
    };
    const { controller, entries, clock, close } = openAt(start, formOf('lezzet', FOOD));
    const tapAll = () => {
      click(NO_DATE);
      click('4 puan');
      click('Ailemle');
      click(OTHER_VENUE.name);
      click('Bitti');
    };
    clock.ms += 349;
    const before = controller.getState();
    tapAll();
    change('input', isBox, { checked: true });
    expect(controller.getState()).toBe(before);
    expect(close).not.toHaveBeenCalled();
    change('input', isDate, { value: '2026-12-01' });
    change('textarea', () => true, { value: 'not' });
    expect(entries()[key].visits?.[0]).toEqual({ date: '2026-12-01', where: { venue: VENUE.id }, note: 'not' });
    clock.ms += 1;
    tapAll();
    expect(entries()[key].visits?.[0]).toStrictEqual({
      rating: 4,
      with: 'Ailemle',
      where: { venue: OTHER_VENUE.id },
      note: 'not',
    });
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('sayfa kabı', () => {
  it('tek <dialog>: adı kaydın adıdır, alta yaslı, en çok yüzde 85, içi kayar', () => {
    const { controller } = open();
    const markup = render(
      controller,
      <MarkSheetProvider initialTarget={{ type: 'yer', id: PLACE }}>
        <MarkButton type="yer" id={PLACE} name="Ad" />
      </MarkSheetProvider>,
    );
    expect(markup.match(/<dialog/g)).toHaveLength(1);
    const dialog = /<dialog [^>]*>/.exec(markup)?.[0] ?? '';
    const titleId = /aria-labelledby="([^"]+)"/.exec(dialog)?.[1];
    expect(markup).toContain(`<h2 id="${titleId}"`);
    for (const name of ['mt-auto', 'max-h-[85vh]', 'bg-paper-alt', 'border-divider']) {
      expect(dialog).toContain(name);
    }
    expect(dialog).not.toContain('shadow');
    expect(markup).toContain('overflow-y-auto');
  });

  it('nasıl kapanırsa kapansın bekleyen metin hemen yazılır', () => {
    const { controller, save } = open({ [`yer:${PLACE}`]: visitsOf(TODAY) });
    render(controller, <MarkSheetProvider initialTarget={formOf('yer', PLACE)}>içerik</MarkSheetProvider>);
    change('textarea', () => true, { value: 'son sözcük' });
    expect(save).not.toHaveBeenCalled();
    closed();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].entries).toEqual({ [`yer:${PLACE}`]: { visits: [{ date: TODAY, note: 'son sözcük' }] } });
  });

  it('kapalıyken hiç çizilmez', () => {
    expect(render(open().controller, <MarkSheetProvider>içerik</MarkSheetProvider>)).toBe('içerik');
  });
});

describe('gösterilen puan', () => {
  it('beş küçük daire; dolu olanlar puan kadar', () => {
    const markup = renderToStaticMarkup(<RatingDots rating={3} />);
    expect(markup).toContain('role="img" aria-label="3/5"');
    expect(markup.match(/size-2\.5/g)).toHaveLength(5);
    expect(markup.match(/bg-ink/g)).toHaveLength(3);
  });
});
