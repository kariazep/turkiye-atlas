// Kayıt ayrıntısının Defter bölümü: hangi durumda ne görünür ve dokunuşlar deftere nasıl yazılır.
// Ortamda DOM yok: ekran durağan çizilir; öğelerin işleyicileri JSX üretilirken yakalanıp doğrudan çağrılır.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MarkSheetContent, MarkSheetProvider } from '../../components/MarkSheet';
import { MarkSheetActionsContext, type MarkSheetActions } from '../../components/markSheetContext';
import { undoText } from '../../components/undoLogic';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { getAtlas, venuesForFood } from '../../data/atlas/lookup';
import type { AtlasFile } from '../../data/atlas/types';
import { provinces, type Province } from '../../data/provinces';
import {
  LOADING_STATE,
  createJournalController,
  readyState,
  type JournalController,
  type JournalState,
  type Undoable,
} from '../../lib/journal/controller';
import { MAX_VISITS, type JournalRecord } from '../../lib/journal/model';
import { JournalProvider } from '../../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../../lib/journal/storage';
import type { RecordType } from '../../lib/route';
import { RecordScreen } from '../RecordScreen';
import { JournalSection } from './JournalSection';

type Props = Record<string, unknown>;
const jsx = vi.hoisted(() => ({ elements: [] as { type: string; props: Record<string, unknown> }[] }));

vi.mock('react/jsx-dev-runtime', async (importOriginal) => {
  const original = await importOriginal<typeof import('react/jsx-dev-runtime')>();
  const jsxDEV: typeof original.jsxDEV = (type, props, ...rest) => {
    if (typeof type === 'string') {
      jsx.elements.push({ type, props: props as Record<string, unknown> });
    }
    return original.jsxDEV(type, props, ...rest);
  };
  return { ...original, jsxDEV };
});

const NOW = new Date(2026, 11, 22, 15, 30);
const TODAY = '2026-12-22';
const elazig = provinces[22] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const PLACE = '23-harput-kalesi';
const FOOD = '23-harput-koftesi';
const VENUE = venuesForFood(atlas, FOOD)[0];
const foodName = (id: string) => atlas.foods.find((food) => food.id === id)?.name ?? '';

const controllers: JournalController[] = [];

function open(entries: Record<string, JournalRecord> = {}, state?: JournalState) {
  const controller = createJournalController({
    storage: createJournalStorage(createMemoryAdapter(), () => NOW),
    now: () => NOW,
    initialState: state ?? readyState({ schemaVersion: 4, entries }),
  });
  controllers.push(controller);
  return { controller, entries: () => controller.getState().journal.entries };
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
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

// Bölümü çizer; işaret sayfasının işlevleri sahtedir.
function section(controller: JournalController, type: RecordType, id: string) {
  jsx.elements.length = 0;
  const actions = {
    openRecord: vi.fn<MarkSheetActions['openRecord']>(),
    openNewVisit: vi.fn<MarkSheetActions['openNewVisit']>(),
    openVisit: vi.fn<MarkSheetActions['openVisit']>(),
  };
  const markup = renderToStaticMarkup(
    <JournalProvider controller={controller}>
      <MarkSheetActionsContext.Provider value={actions}>
        <JournalSection type={type} id={id} />
      </MarkSheetActionsContext.Provider>
    </JournalProvider>,
  );
  return { markup, actions };
}

// Bölümü gerçek işaret sayfası sağlayıcısıyla çizer.
function connectedSection(controller: JournalController, type: RecordType, id: string) {
  jsx.elements.length = 0;
  return renderToStaticMarkup(
    <JournalProvider controller={controller}>
      <MarkSheetProvider>
        <JournalSection type={type} id={id} />
      </MarkSheetProvider>
    </JournalProvider>,
  );
}

function button(text: string): Props {
  const found = jsx.elements.filter((item) => item.type === 'button' && item.props.children === text);
  expect(found, text).toHaveLength(1);
  return found[0].props;
}

function click(text: string) {
  const props = button(text);
  expect(props.disabled).not.toBe(true);
  (props.onClick as () => void)();
}

// Düz metinli düğmelerin yazıları, sırayla (ziyaret satırları hariç).
function buttonTexts(markup: string): string[] {
  return [...markup.matchAll(/<button [^>]*>([^<]*)<\/button>/g)].map((match) => match[1]);
}

function rows(markup: string): string[] {
  const list = /<ul aria-label="Ziyaretler"[^>]*>([\s\S]*?)<\/ul>/.exec(markup)?.[1] ?? '';
  return [...list.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((match) => match[1]);
}

const rowButton = (row: string) => /<button [^>]*>[\s\S]*?<\/button>/.exec(row)?.[0] ?? '';

function textOf(markup: string): string {
  return markup.replace(/<[^>]*>/g, '|').replace(/[|\s]*\|[|\s]*/g, '|').replace(/^\||\|$/g, '');
}

describe('ziyareti olmayan kayıt', () => {
  it('işaretsiz: türe göre iki düğme; ziyaret, “tekrar” ve ekleme düğmesi yok', () => {
    const cases: [RecordType, string, string[]][] = [
      ['yer', PLACE, ['Gittim', 'Gitmek istiyorum']],
      ['lezzet', FOOD, ['Yedim', 'Tatmak istiyorum']],
      ['mekan', VENUE.id, ['Gittim', 'Gitmek istiyorum']],
    ];
    for (const [type, id, texts] of cases) {
      const { markup } = section(open().controller, type, id);
      expect(textOf(markup)).toBe(['DEFTER', ...texts].join('|'));
      expect(buttonTexts(markup)).toEqual(texts);
    }
  });

  it('istekli: istek tarihi, “Gittim” ya da “Yedim” ve “İstekten çıkar”', () => {
    for (const [type, id, word] of [['yer', PLACE, 'Gittim'], ['lezzet', FOOD, 'Yedim']] as const) {
      const { markup } = section(open({ [`${type}:${id}`]: { wish: '2026-12-01' } }).controller, type, id);
      expect(textOf(markup)).toBe(`DEFTER|İstek listende · 01.12.2026|${word}|İstekten çıkar`);
    }
  });

  it('istek düğmesi isteği ekler ve kaldırır; işaret sayfasını açmaz', () => {
    const { controller, entries } = open();
    const first = section(controller, 'yer', PLACE);
    click('Gitmek istiyorum');
    expect(entries()).toEqual({ [`yer:${PLACE}`]: { wish: TODAY } });
    const second = section(controller, 'yer', PLACE);
    click('İstekten çıkar');
    expect(entries()).toEqual({});
    for (const { actions } of [first, second]) {
      expect(actions.openNewVisit).not.toHaveBeenCalled();
      expect(actions.openRecord).not.toHaveBeenCalled();
    }
  });

  it('“Gittim” tek ziyaret ekler ve isteği kaldırır', () => {
    const starts: Record<string, JournalRecord>[] = [{}, { [`yer:${PLACE}`]: { wish: '2026-12-01' } }];
    for (const start of starts) {
      const { controller, entries } = open(start);
      connectedSection(controller, 'yer', PLACE);
      click('Gittim');
      expect(entries()).toEqual({ [`yer:${PLACE}`]: { visits: [{ date: TODAY }] } });
    }
  });

  it('defter yüklenirken iki düğme de kapalıdır', () => {
    section(open({}, LOADING_STATE).controller, 'yer', PLACE);
    expect(button('Gittim').disabled).toBe(true);
    expect(button('Gitmek istiyorum').disabled).toBe(true);
  });
});

describe('ziyaretler', () => {
  it('başlık: tek ziyarette yalnızca sözcük, birden çoğunda sayı; dolu daire', () => {
    const one = { visits: [{ date: '2026-10-01' }] };
    const two = { visits: [{ date: '2026-10-01' }, { date: '2026-10-02' }] };
    const cases: [RecordType, string, JournalRecord, string][] = [
      ['yer', PLACE, one, 'Gittim'],
      ['yer', PLACE, two, 'Gittim · 2 kez'],
      ['lezzet', FOOD, one, 'Yedim'],
      ['lezzet', FOOD, two, 'Yedim · 2 kez'],
      ['mekan', VENUE.id, two, 'Gittim · 2 kez'],
    ];
    for (const [type, id, record, title] of cases) {
      const { markup } = section(open({ [`${type}:${id}`]: record }).controller, type, id);
      expect(markup).toContain(`>${title}</p>`);
      expect(markup).toContain('M5 12.5l4.5 4.5L19 7.5');
      expect(buttonTexts(markup)).toEqual(['Yeni ziyaret ekle', 'Evet', 'Hayır']);
    }
  });

  it('yeniden eskiye sıralanır, aynı günde sonra eklenen üsttedir; satır kendi ziyaretini açar', () => {
    const visits = [
      { date: '2026-08-14', note: 'önce' },
      { date: '2025-05-03', note: 'eski' },
      { date: '2026-08-14', note: 'sonra' },
    ];
    const { markup, actions } = section(open({ [`yer:${PLACE}`]: { visits } }).controller, 'yer', PLACE);
    expect(rows(markup).map(textOf)).toEqual([
      '14.08.2026|ziyaretini düzenle|sonra',
      '14.08.2026|ziyaretini düzenle|önce',
      '03.05.2025|ziyaretini düzenle|eski',
    ]);
    const opened = jsx.elements.filter((item) => item.type === 'button' && String(item.props.className).includes('text-left'));
    for (const { props } of opened) {
      (props.onClick as () => void)();
    }
    // Öğeler yaprak bileşenler çizildikçe, ekrandaki sırayla yakalanır.
    expect(actions.openVisit.mock.calls).toEqual([
      ['yer', PLACE, 2],
      ['yer', PLACE, 0],
      ['yer', PLACE, 1],
    ]);
  });

  it('satırda yalnızca dolu alanlar vardır; not üç satıra kısalır', () => {
    const visits = [
      { date: '2026-01-05', rating: 4, with: 'Ailemle', where: { text: 'Evde' }, note: 'Uzun not' },
      { date: '2026-01-04', with: 'Ailemle' },
      { date: '2026-01-03', where: { text: 'Evde' } },
      { date: '2026-01-02' },
    ] as const;
    const [full, withOnly, whereOnly, bare] = rows(
      section(open({ [`lezzet:${FOOD}`]: { visits } }).controller, 'lezzet', FOOD).markup,
    );
    expect(textOf(full)).toBe('05.01.2026|ziyaretini düzenle|Evde · Ailemle|Uzun not');
    expect(full).toContain('aria-label="4/5"');
    expect(full).toMatch(/<span class="line-clamp-3[^"]*">Uzun not<\/span>/);
    expect(textOf(withOnly)).toBe('04.01.2026|ziyaretini düzenle|Ailemle');
    expect(textOf(whereOnly)).toBe('03.01.2026|ziyaretini düzenle|Evde');
    expect(textOf(bare)).toBe('02.01.2026|ziyaretini düzenle');
    for (const row of [withOnly, whereOnly, bare]) {
      expect(row).not.toContain('role="img"');
      expect(row).not.toContain('line-clamp-3');
    }
    expect(rowButton(bare)).toContain('min-h-touch ');
  });

  it('not, “kiminle” ve “nerede” düz metindir; HTML olarak yorumlanmaz', () => {
    const html = '<b>x</b>';
    const visits = [{ date: '2026-01-05', with: html, where: { text: html }, note: html }];
    const { markup } = section(open({ [`lezzet:${FOOD}`]: { visits } }).controller, 'lezzet', FOOD);
    expect(markup).not.toContain('<b>');
    expect(markup.split(esc(html))).toHaveLength(4);
  });

  it('atlas mekânının adı bir kez, satır düğmesinin dışında, sayfasına bağlantı olarak yazılır', () => {
    const visits = [{ date: '2026-08-14', with: 'Ailemle', where: { venue: VENUE.id } }];
    const [row] = rows(section(open({ [`lezzet:${FOOD}`]: { visits } }).controller, 'lezzet', FOOD).markup);
    expect(textOf(rowButton(row))).toBe('14.08.2026|ziyaretini düzenle|Ailemle');
    expect(row.split(esc(VENUE.name))).toHaveLength(2);
    const link = /<a [^>]*>[^<]*<\/a>/.exec(row.replace(rowButton(row), ''))?.[0];
    expect(link).toContain(`href="#/il/23/mekan/${VENUE.id}"`);
    expect(link).toContain(`>${esc(VENUE.name)}</a>`);
    expect(link).not.toContain('aria-label');
    expect(link).toContain('min-h-touch-min');
  });

  it('atlasta bulunmayan mekân kimliği yazılmaz, ziyaret görünür', () => {
    const visits = [{ date: '2026-08-14', with: 'Ailemle', where: { venue: '99-olmayan' }, note: 'Güzeldi' }];
    const { markup } = section(open({ [`lezzet:${FOOD}`]: { visits } }).controller, 'lezzet', FOOD);
    expect(markup).not.toContain('99-olmayan');
    expect(rows(markup).map(textOf)).toEqual(['14.08.2026|ziyaretini düzenle|Ailemle|Güzeldi']);
    expect(rows(markup)[0]).not.toContain('<a ');
  });

  it('satırın açtığı formda ziyaretin değerleri, etiketli tarih ve not alanları vardır', () => {
    const { controller } = open({ [`yer:${PLACE}`]: { visits: [{ date: '2026-10-01', note: 'Gün batımında.' }] } });
    const markup = renderToStaticMarkup(
      <JournalProvider controller={controller}>
        <MarkSheetContent
          target={{ type: 'yer', id: PLACE, form: { index: 0, isNew: false } }}
          titleId="b"
          titleRef={{ current: null }}
          isArmed={() => true}
          now={Date.now}
          onMarkVenue={() => {}}
          onDone={() => {}}
        />
      </JournalProvider>,
    );
    const date = /<input [^>]*type="date"[^>]*>/.exec(markup)?.[0] ?? '';
    expect(date).toContain('value="2026-10-01"');
    expect(date).toContain(`max="${TODAY}"`);
    const note = /<textarea [^>]*>[^<]*<\/textarea>/.exec(markup)?.[0] ?? '';
    expect(note).toContain('maxLength="500"');
    expect(note).toContain('placeholder="Kısa bir not düş"');
    expect(note).toContain('>Gün batımında.</textarea>');
    for (const field of [date, note]) {
      expect(markup).toContain(`for="${/ id="([^"]+)"/.exec(field)?.[1]}"`);
    }
  });
});

describe('ziyaret ekleme ve silme', () => {
  it('“Yeni ziyaret ekle” yeni ziyaret formunu bir kez ister', () => {
    const { controller, entries } = open({ [`yer:${PLACE}`]: { visits: [{ date: '2026-10-01' }] } });
    const { actions } = section(controller, 'yer', PLACE);
    click('Yeni ziyaret ekle');
    expect(actions.openNewVisit.mock.calls).toEqual([['yer', PLACE]]);
    // Ziyareti işaret sayfası ekler; bölüm ayrıca eklemez.
    expect(entries()[`yer:${PLACE}`].visits).toHaveLength(1);
  });

  it('bugünün tarihiyle tek ziyaret eklenir; geri al çubuğu “Ziyaret eklendi” der', () => {
    const { controller, entries } = open({ [`yer:${PLACE}`]: { visits: [{ date: '2026-10-01' }] } });
    connectedSection(controller, 'yer', PLACE);
    click('Yeni ziyaret ekle');
    expect(entries()[`yer:${PLACE}`].visits).toEqual([{ date: '2026-10-01' }, { date: TODAY }]);
    expect(undoText(controller.getState().undoable as Undoable)).toBe('Ziyaret eklendi');
  });

  it('ziyaret sınırı doluysa “Yeni ziyaret ekle” pasiftir', () => {
    const visits = Array.from({ length: MAX_VISITS }, () => ({ date: '2026-01-01' }));
    section(open({ [`yer:${PLACE}`]: { visits } }).controller, 'yer', PLACE);
    expect(button('Yeni ziyaret ekle').disabled).toBe(true);
  });

  it('son ziyaret silinince bölüm işaretsize döner, “tekrar” yanıtı da gider; geri al ikisini getirir', () => {
    const start = { [`yer:${PLACE}`]: { again: true, visits: [{ date: '2026-10-01', note: 'n' }] } };
    const { controller, entries } = open(start);
    const before = section(controller, 'yer', PLACE).markup;
    controller.removeVisit('yer', PLACE, 0);
    expect(entries()).toEqual({});
    expect(section(controller, 'yer', PLACE).markup).toBe(section(open().controller, 'yer', PLACE).markup);
    controller.undo();
    expect(entries()).toEqual(start);
    expect(section(controller, 'yer', PLACE).markup).toBe(before);
  });
});

describe('“Tekrar gider miyim?”', () => {
  it('yalnızca gidilmiş kayıtta görünür; lezzette “Tekrar yer miyim?”', () => {
    const cases: [RecordType, string, string][] = [
      ['yer', PLACE, 'Tekrar gider miyim?'],
      ['lezzet', FOOD, 'Tekrar yer miyim?'],
      ['mekan', VENUE.id, 'Tekrar gider miyim?'],
    ];
    for (const [type, id, question] of cases) {
      const key = `${type}:${id}`;
      expect(section(open({ [key]: { visits: [{ date: '2026-10-01' }] } }).controller, type, id).markup).toContain(`>${question}</p>`);
      for (const entries of [{}, { [key]: { wish: '2026-10-01' } }]) {
        const { markup } = section(open(entries).controller, type, id);
        expect(markup).not.toContain('Tekrar');
        expect(markup).not.toContain('aria-pressed');
      }
    }
  });

  it('dokunulan yanıt yazılır ve seçili görünür; seçili olana yeniden dokunmak yanıtı siler', () => {
    const { controller, entries } = open({ [`yer:${PLACE}`]: { visits: [{ date: '2026-10-01' }] } });
    const pressed = () => {
      section(controller, 'yer', PLACE);
      return [button('Evet')['aria-pressed'], button('Hayır')['aria-pressed']];
    };
    expect(pressed()).toEqual([false, false]);
    click('Evet');
    expect(entries()[`yer:${PLACE}`].again).toBe(true);
    expect(pressed()).toEqual([true, false]);
    click('Hayır');
    expect(entries()[`yer:${PLACE}`].again).toBe(false);
    expect(pressed()).toEqual([false, true]);
    click('Hayır');
    expect(entries()[`yer:${PLACE}`]).toEqual({ visits: [{ date: '2026-10-01' }] });
    expect(pressed()).toEqual([false, false]);
  });
});

describe('“BURADA YEDİKLERİN”', () => {
  const OTHER_FOOD = atlas.foods.find((food) => food.id !== FOOD)?.id ?? '';
  const entries: Record<string, JournalRecord> = {
    [`lezzet:${FOOD}`]: {
      visits: [
        { date: '2026-08-14', where: { venue: VENUE.id } },
        { date: '2026-09-01', where: { text: 'Evde' } },
        { date: '2026-03-01', where: { venue: VENUE.id } },
      ],
    },
    [`lezzet:${OTHER_FOOD}`]: { visits: [{ date: '2026-11-02', where: { venue: VENUE.id } }] },
  };

  it('mekânın seçildiği lezzetler, o mekândaki en yeni tarihle ve lezzet sayfasına bağlantıyla', () => {
    const { markup } = section(open(entries).controller, 'mekan', VENUE.id);
    const part = markup.slice(markup.indexOf('BURADA YEDİKLERİN'));
    expect([...part.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], textOf(m[2])])).toEqual([
      [`#/il/23/lezzet/${OTHER_FOOD}`, `${esc(foodName(OTHER_FOOD))}|02.11.2026`],
      [`#/il/23/lezzet/${FOOD}`, `${esc(foodName(FOOD))}|14.08.2026`],
    ]);
  });

  it('mekân seçilmemişse ve başka türde sayfada görünmez', () => {
    const elsewhere = { [`lezzet:${FOOD}`]: { visits: [{ date: '2026-09-01', where: { text: VENUE.name } }] } };
    expect(section(open(elsewhere).controller, 'mekan', VENUE.id).markup).not.toContain('BURADA YEDİKLERİN');
    expect(section(open(entries).controller, 'lezzet', FOOD).markup).not.toContain('BURADA YEDİKLERİN');
  });
});

describe('kayıt sayfasındaki yeri', () => {
  it('bölüm eski işaret bölümünün yerinde, eşleşen kayıtlardan önce tek kez çizilir; alan ve silme düğmesi yoktur', () => {
    const { controller } = open({ [`lezzet:${FOOD}`]: { visits: [{ date: '2026-10-05', note: 'Not' }] } });
    const markup = renderToStaticMarkup(
      <JournalProvider controller={controller}>
        <RecordScreen province={elazig} type="lezzet" id={FOOD} />
      </JournalProvider>,
    );
    expect(markup.split('>DEFTER<')).toHaveLength(2);
    expect(markup.indexOf('>DEFTER<')).toBeLessThan(markup.indexOf('>Nerede yenir<'));
    expect(markup).not.toMatch(/<input|<textarea|Ziyareti sil|İşareti kaldır/);
  });
});
