// F1-08 ekranları: Ayarlar (yedek al, geri yükle, onay paneli, sürüm), Kaynaklar (atıflar ve lisanslar),
// her ekrandaki dişli düğmesi ve Defterim'deki yedek bağlantısı. Sunucu tarafı çizimle, gerçek veriyle.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { JournalReplaceError, LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, createList, createTrip, serializeJournal, setGoal, setStampThreshold, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { journalWith, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { EMPTY_PREFS } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { readBackupFile, restorePanelInputs } from '../lib/backup/backup';
import { v1FixtureText, v2FixtureText, v3FixtureText } from '../lib/journal/fixtures.testHelper';
import { appVersion } from '../lib/version';
import { strings } from '../strings';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { BackupButton, SettingsScreen } from './SettingsScreen';
import { RestoreConfirmPanel } from './settings/RestoreConfirmPanel';
import { SourcesScreen } from './SourcesScreen';
import { WhatsNewScreen } from './WhatsNewScreen';
import {
  backupOutcomeMessage,
  restoreErrorMessage,
  restoreFailureMessage,
  restoreOutcomeMessage,
} from './settingsText';

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

const elazig = provinces[22] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const KALE = '23-harput-kalesi';
const journal: Journal = addVisit(addVisit(EMPTY_JOURNAL, 'yer', KALE, '2026-10-01'), 'lezzet', '23-harput-koftesi', '2026-10-05');

function render(node: ReactNode, state: JournalState = readyState(journal)): string {
  return renderToStaticMarkup(<JournalProvider initialState={state}>{node}</JournalProvider>);
}

function mainRegion(markup: string): string {
  const start = markup.indexOf('<main');
  const end = markup.indexOf('</main>');
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return markup.slice(start, end);
}

function bottomNav(markup: string): string {
  return /<nav data-bottom-nav=""[^>]*>[\s\S]*?<\/nav>/.exec(markup)?.[0] ?? '';
}

function buttonWithText(markup: string, text: string): string | undefined {
  return [...markup.matchAll(/<button [^>]*>([\s\S]*?)<\/button>/g)].find((m) => m[1] === esc(text))?.[0];
}

function settingsLinks(markup: string): string[] {
  return [...markup.matchAll(/<a [^>]*href="#\/ayarlar"[^>]*>/g)].map((m) => m[0]);
}

// Üst satırdaki dişli: erişilebilir adı "Ayarlar" olan bağlantı (Defterim'deki yedek bağlantısı ayrıdır).
function gearLinks(markup: string): string[] {
  return settingsLinks(markup).filter((tag) => tag.includes(`aria-label="${esc(strings.nav.settings)}"`));
}

// Yakınımda'daki günün kaydı tarihe bağlıdır.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('dişli (Ayarlar) düğmesi', () => {
  const withGear: [string, ReactNode][] = [
    ['Yakınımda', <NearbyScreen />],
    ['İller', <ProvincesScreen />],
    ['Harita', <MapScreen />],
    ['Defterim', <JournalScreen />],
    ['İl sayfası', <ProvinceScreen province={elazig} section="gezilecek" />],
    ['Kayıt ayrıntısı', <RecordScreen province={elazig} type="yer" id={KALE} />],
    ['Ara', <SearchScreen />],
  ];

  for (const [name, node] of withGear) {
    it(`${name}: üst satırda tek dişli (#/ayarlar, adı "Ayarlar", 48×48, renk temadan), başlıktan önce`, () => {
      const main = mainRegion(render(node));
      const links = gearLinks(main);
      expect(links).toHaveLength(1);
      expect(links[0]).toContain(`aria-label="${esc(strings.nav.settings)}"`);
      expect(links[0]).toContain('size-touch');
      expect(links[0]).toContain('text-ink');
      const gear = new RegExp(`<a [^>]*href="#/ayarlar"[^>]*aria-label="${esc(strings.nav.settings)}"[^>]*>([\\s\\S]*?)</a>`);
      const anchor = gear.exec(main)?.[1] ?? '';
      expect(anchor).toContain('<svg aria-hidden="true"');
      expect(anchor).toContain('stroke="currentColor"');
      expect(anchor).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      const position = main.indexOf(links[0]);
      expect(position).toBeLessThan(main.indexOf('<h1'));
      // Arama düğmesinin solunda (arama ekranında arama düğmesi yok).
      const search = main.indexOf('href="#/ara"');
      if (search >= 0) {
        expect(position).toBeLessThan(search);
      }
    });
  }

  for (const [name, node] of [
    ['Ayarlar', <SettingsScreen />],
    ['Kaynaklar', <SourcesScreen />],
    ['Yenilikler', <WhatsNewScreen />],
  ] as [string, ReactNode][]) {
    it(`${name}: dişli yok, geri düğmesi ve arama var; alt gezinmede hiçbir sekme etkin değil`, () => {
      const markup = render(node);
      const main = mainRegion(markup);
      expect(settingsLinks(markup)).toEqual([]);
      expect(main).toContain(`aria-label="${esc(strings.nav.back)}"`);
      expect(main).toContain('href="#/ara"');
      const nav = bottomNav(markup);
      expect([...nav.matchAll(/<a [^>]*>/g)]).toHaveLength(4);
      expect(nav).not.toContain('aria-current');
      expect(nav).not.toContain('#/ayarlar');
    });
  }
});

describe('Ayarlar ekranı', () => {
  it('başlık, yedek açıklaması, iki düğme, Kaynaklar bağlantısı ve sürüm', () => {
    const main = mainRegion(render(<SettingsScreen />));
    expect(main).toContain(`>${esc(strings.settings.title)}</h1>`);
    expect(main).toContain(
      esc(
        "Yedek; bütün ziyaret, istek ve notlarını, gezilerini, listelerini, kendi yerlerini, hedeflerini ve damga eşiğini tek bir dosyaya koyar. Rotam yedeğe girmez; saklamak için Rotam'daki “Geziye taşı” ile bir geziye geçir. Dosyayı Drive'a ya da Dosyalar'a kaydet; uygulamayı yeniden kurunca buradan geri yükleyebilirsin.",
      ),
    );
    const backup = buttonWithText(main, strings.settings.backup);
    expect(backup).toBeDefined();
    expect(backup).not.toContain(' disabled=""');
    const restore = buttonWithText(main, strings.settings.restore);
    expect(restore).toBeDefined();
    expect(restore).not.toContain(' disabled=""');
    expect(main).not.toContain(esc(strings.settings.backupEmpty));
    expect(main).toContain('href="#/kaynaklar"');
    expect(main).toContain(esc(strings.settings.sourcesLink));
    expect(main).toContain(esc(strings.app.versionLabel(appVersion)));
    // Onay paneli dosya seçilmeden görünmez.
    expect(main).not.toContain(esc(strings.settings.confirmTitle));
  });

  describe('derleme tarihi satırı', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    // Bugün: 22.12.2026 (yukarıdaki sahte saat).
    function renderBuiltOn(date: string): string {
      vi.stubEnv('VITE_APP_BUILD_DATE', date);
      return mainRegion(render(<SettingsScreen />));
    }

    it('derleme tarihi yokken satır çizilmez', () => {
      const main = renderBuiltOn('');
      expect(main).not.toContain('Derleme tarihi');
      expect(main).not.toContain('günlük. Yenisi');
    });

    it('eşiğin altında tarih, eşikte yaş; ikisi de sürüm adı ile "Yeni sürüme bak" arasında', () => {
      for (const [built, line] of [
        ['2026-12-01', 'Derleme tarihi 01.12.2026'],
        ['2026-09-23', 'Bu sürüm 90 günlük. Yenisi çıkmış olabilir.'],
      ] as const) {
        const main = renderBuiltOn(built);
        const at = main.indexOf(`>${line}</p>`);
        expect(at, line).toBeGreaterThan(main.indexOf(esc(strings.app.versionLabel(appVersion))));
        expect(at, line).toBeLessThan(main.indexOf(`>${strings.settings.newVersion.link}</a>`));
        expect(main.split(`>${strings.settings.newVersion.link}</a>`), line).toHaveLength(2);
      }
      expect(renderBuiltOn('2026-09-23')).not.toContain('Derleme tarihi');
    });

    it('yaş bugüne göre hesaplanır: aynı derleme önce tarih, 90. gününde "eski" satırıdır', () => {
      const dated = 'Derleme tarihi 01.12.2026';
      const stale = 'Bu sürüm 90 günlük. Yenisi çıkmış olabilir.';
      const early = renderBuiltOn('2026-12-01');
      expect(early).toContain(`>${dated}</p>`);
      expect(early).not.toContain(stale);
      vi.setSystemTime(new Date(2027, 2, 1, 12));
      const late = renderBuiltOn('2026-12-01');
      expect(late).toContain(`>${stale}</p>`);
      expect(late).not.toContain(dated);
    });

    it('"eski" satırı kalın ve koyu, tarih satırı soluktur; ikisi de vurgu rengi kullanmaz', () => {
      const classesOf = (built: string, start: string) =>
        new RegExp(`<p class="([^"]*)">${start}`).exec(renderBuiltOn(built))?.[1]?.split(' ');
      const stale = classesOf('2026-09-23', 'Bu sürüm');
      expect(stale).toEqual(expect.arrayContaining(['font-semibold', 'text-ink']));
      expect(stale).not.toContain('text-ink-muted');
      expect(stale).not.toContain('text-accent');
      const dated = classesOf('2026-12-01', 'Derleme tarihi');
      expect(dated).toContain('text-ink-muted');
      expect(dated).not.toContain('font-semibold');
      expect(dated).not.toContain('text-accent');
    });
  });

  it('şifresiz uyarısı tanıtımın altında ayrı paragraf, "Yedek al" düğmesinin üstünde', () => {
    const main = mainRegion(render(<SettingsScreen />));
    const intro = main.indexOf(`>${esc(strings.settings.backupIntro)}</p>`);
    const warning = main.indexOf(`>${esc(strings.settings.backupUnencrypted)}</p>`);
    expect(intro).toBeGreaterThan(-1);
    expect(warning).toBeGreaterThan(intro);
    expect(warning).toBeLessThan(main.indexOf(`>${strings.settings.backup}</button>`));
  });

  it('yedek bölümü, girenleri saydıktan hemen sonra Rotam\'ın girmediğini söyler; şifresiz uyarısı bunun altında', () => {
    const main = mainRegion(render(<SettingsScreen />));
    const route = esc(`Rotam yedeğe girmez; saklamak için Rotam'daki “${strings.tripRoute.move}” ile bir geziye geçir.`);
    // "koyar." içerik cümlesinin sonudur; araya başka cümle girmez.
    const at = main.indexOf(`tek bir dosyaya koyar. ${route}`);
    expect(at).toBeGreaterThan(main.indexOf(`>${strings.settings.backupLabel}<`));
    expect(main.indexOf(`>${esc(strings.settings.backupUnencrypted)}</p>`)).toBeGreaterThan(at);
  });

  it('10 kayıt ve hiç yedek yokken son yedek satırında bağlantı yok', () => {
    const many = journalWith(visitsOf(34, 'yer', Array<string>(10).fill('2026-01-01')));
    const main = mainRegion(
      render(
        <PrefsProvider initialPrefs={EMPTY_PREFS}>
          <SettingsScreen />
        </PrefsProvider>,
        readyState(many),
      ),
    );
    expect(main).toContain(`>${esc(strings.settings.lastBackup.neverMany(10))}</p>`);
    expect(main).not.toContain(`>${strings.settings.backup}</a>`);
  });

  it('dosya seçici: düğmenin arkasında gizli input, tür süzgeci yok', () => {
    const main = mainRegion(render(<SettingsScreen />));
    const input = /<input [^>]*type="file"[^>]*>/.exec(main)?.[0] ?? '';
    expect(input).not.toBe('');
    // Android seçicisi MIME'a göre süzer; .json başka türle bildirilebildiği için accept konmaz.
    expect(input).not.toContain('accept=');
    expect(main).toContain(esc(strings.settings.restoreHint));
    expect(input).toContain('hidden');
    expect(input).toContain('tabindex="-1"');
    expect(input).toContain('aria-hidden="true"');
  });

  it('boş defterde "Yedek al" pasif ve "Yedeklenecek kayıt yok."; geri yükleme açık', () => {
    const main = mainRegion(render(<SettingsScreen />, readyState(EMPTY_JOURNAL)));
    expect(buttonWithText(main, strings.settings.backup)).toContain(' disabled=""');
    expect(main).toContain('>Yedeklenecek kayıt yok.</p>');
    expect(buttonWithText(main, strings.settings.restore)).not.toContain(' disabled=""');
    const alone = renderToStaticMarkup(<BackupButton empty disabled={false} working={false} onBackup={() => {}} />);
    expect(alone).toContain(' disabled=""');
  });

  it('kaydı olmayan ama hedefi, eşiği, gezisi ya da listesi olan defterde "Yedek al" etkin; "Yedeklenecek kayıt yok." yazmaz', () => {
    for (const only of [
      setGoal(EMPTY_JOURNAL, 2027, 'foods', 5),
      setStampThreshold(EMPTY_JOURNAL, { places: 3, foods: 1 }),
      createTrip(EMPTY_JOURNAL, 'gmja3k2x1', { name: 'Gezi' }),
      createList(EMPTY_JOURNAL, 'lmja3k9z0', { name: 'Liste', color: 'teal' }),
    ]) {
      const main = mainRegion(render(<SettingsScreen />, readyState(only)));
      expect(buttonWithText(main, strings.settings.backup)).not.toContain(' disabled=""');
      expect(main).not.toContain('Yedeklenecek kayıt yok.');
    }
  });

  it('defter yüklenirken iki düğme de pasif', () => {
    const main = mainRegion(render(<SettingsScreen />, LOADING_STATE));
    expect(buttonWithText(main, strings.settings.backup)).toContain(' disabled=""');
    expect(buttonWithText(main, strings.settings.restore)).toContain(' disabled=""');
  });

  it('durum metinleri canlı bölgede', () => {
    const main = mainRegion(render(<SettingsScreen />));
    expect([...main.matchAll(/role="status"/g)]).toHaveLength(2);
  });
});

describe('geri yükleme onay paneli', () => {
  const panel = (props: Partial<Parameters<typeof RestoreConfirmPanel>[0]>) =>
    renderToStaticMarkup(
      <RestoreConfirmPanel
        backup={{ records: 12, visits: 14, wishes: 2, latestDate: '2026-11-03' }}
        sourceVersion={4}
        currentCount={3}
        replacesGoals={false}
        replacesSections={false}
        replacesOwn={false}
        working={false}
        onConfirm={() => {}}
        onCancel={() => {}}
        {...props}
      />,
    );
  const OLD_FORMAT = 'Bu yedek eski biçimde; yeni biçime çevrilerek yüklenir.';

  it('yedekteki kayıt, ziyaret ve istek sayısı, en son tarih ve ne değişeceği; Geri yükle ve Vazgeç', () => {
    const markup = panel({});
    expect(markup).toContain(esc(strings.settings.confirmTitle));
    expect(markup).toContain(`>${esc('Yedekte: 12 kayıt, 14 ziyaret, 2 istek; en son 03.11.2026')}</p>`);
    expect(markup).toContain(`>${esc('Defterindeki 3 kaydın yerine yedekteki 12 kayıt gelir.')}</p>`);
    expect(markup).not.toContain(esc(OLD_FORMAT));
    expect(buttonWithText(markup, strings.settings.confirm)).not.toContain(' disabled=""');
    expect(buttonWithText(markup, strings.settings.cancel)).toBeDefined();
  });

  it('eski biçimli yedekte (sürüm 1 ve 2) çevrileceği de yazar', () => {
    for (const sourceVersion of [1, 2] as const) {
      expect(panel({ sourceVersion })).toContain(`>${esc(OLD_FORMAT)}</p>`);
    }
  });

  const GOALS = 'Hedeflerin ve damga eşiğin de yedektekiyle değişir.';

  it('hedeflerin ve eşiğin değişeceği yalnızca gerektiğinde yazar', () => {
    expect(panel({ replacesGoals: true })).toContain(`>${esc(GOALS)}</p>`);
    expect(panel({})).not.toContain(esc(GOALS));
  });

  const SECTIONS = 'Gezilerin ve listelerin de yedektekiyle değişir.';
  const SECTIONS_AND_OWN = 'Gezilerin, listelerin ve kendi yerlerin de yedektekiyle değişir.';

  it('gezi ve liste cümlesi yalnızca gerektiğinde, kendi yerin varken onu da sayarak yazar', () => {
    expect(panel({ replacesSections: true })).toContain(`>${esc(SECTIONS)}</p>`);
    const withOwn = panel({ replacesSections: true, replacesOwn: true });
    expect(withOwn).toContain(`>${esc(SECTIONS_AND_OWN)}</p>`);
    expect(withOwn).not.toContain(esc(SECTIONS));
    for (const text of [SECTIONS, SECTIONS_AND_OWN]) {
      expect(panel({ replacesGoals: true })).not.toContain(esc(text));
    }
  });

  // Seçilen dosyadan panele: ekranın izlediği yol (oku, panel girdilerini çıkar, çiz).
  async function panelForFile(text: string, current = journal): Promise<string> {
    const result = await readBackupFile({ size: text.length, text: async () => text }, '2026-12-22');
    if (!result.ok) {
      throw new Error(result.error);
    }
    return panel(restorePanelInputs(result, current));
  }

  it('seçilen sürüm 1 dosyasında ek satır çıkar; özet ve defterdeki kayıt sayısı doğru', async () => {
    const markup = await panelForFile(v1FixtureText('s1-tek-isaret.json'));
    expect(markup).toContain(`>${esc(OLD_FORMAT)}</p>`);
    expect(markup).toContain(esc('Yedekte: 1 kayıt, 1 ziyaret, 0 istek'));
    expect(markup).toContain(esc('Defterindeki 2 kaydın yerine yedekteki 1 kayıt gelir.'));
  });

  it('seçilen sürüm 2 dosyasında ek satır çıkar', async () => {
    const markup = await panelForFile(v2FixtureText('s2-istekli.json'));
    expect(markup).toContain(`>${esc(OLD_FORMAT)}</p>`);
    expect(markup).toContain(esc('Yedekte: 4 kayıt, 1 ziyaret, 3 istek; en son 01.12.2026'));
    expect(markup).not.toContain(esc(GOALS));
  });

  it('hedef cümlesi: şimdiki defterde ya da seçilen dosyada hedef veya eşik varsa', async () => {
    const goal = setGoal(journal, 2027, 'provinces', 12);
    const stamped = setStampThreshold(journal, { places: 3, foods: 1 });
    for (const other of [goal, stamped]) {
      expect(await panelForFile(serializeJournal(other))).toContain(`>${esc(GOALS)}</p>`);
      expect(await panelForFile(serializeJournal(journal), other)).toContain(`>${esc(GOALS)}</p>`);
    }
    expect(await panelForFile(serializeJournal(journal))).not.toContain(esc(GOALS));
  });

  it('gezi ve liste cümlesi: şimdiki defterde ya da seçilen dosyada bölümlerden biri varsa', async () => {
    const own = { 'yer:kmja3kb12': { name: 'Bağ', province: 23 } };
    const cases: [Partial<Journal>, string][] = [
      [{ trips: { gmja3k2x1: { name: 'Gezi' } } }, SECTIONS],
      [{ lists: { lmja3k9z0: { name: 'Liste', color: 'teal' } } }, SECTIONS],
      [{ rankings: { 'yer:kale': ['yer:a'] } }, SECTIONS],
      [{ closed: ['yer:a'] }, SECTIONS],
      [{ own }, SECTIONS_AND_OWN],
    ];
    for (const [sections, text] of cases) {
      const other = { ...journal, ...sections };
      expect(await panelForFile(serializeJournal(other))).toContain(`>${esc(text)}</p>`);
      expect(await panelForFile(serializeJournal(journal), other)).toContain(`>${esc(text)}</p>`);
    }
    expect(await panelForFile(serializeJournal(journal))).not.toMatch(/Gezilerin/);
  });

  it('seçilen sürüm 3 dosyasında (1.13.0) ek satır ve hedef cümlesi çıkar', async () => {
    const markup = await panelForFile(v3FixtureText('s3-hedefli-esikli.json'));
    expect(markup).toContain(`>${esc(OLD_FORMAT)}</p>`);
    expect(markup).toContain(`>${esc(GOALS)}</p>`);
    expect(markup).not.toMatch(/Gezilerin/);
  });

  it('tarihsiz ziyaretli yedekte özet yalnızca bilinen tarihi yazar', async () => {
    const undated: Journal = { schemaVersion: 4, entries: { 'yer:x': { visits: [{}, { rating: 5 }] } } };
    expect(await panelForFile(serializeJournal(undated))).toContain(`>${esc('Yedekte: 1 kayıt, 2 ziyaret, 0 istek')}</p>`);
  });

  it('seçilen sürüm 4 dosyasında ek satır çıkmaz', async () => {
    const wished: Journal = { ...journal, entries: { ...journal.entries, 'yer:23-hazar-golu': { wish: '2026-12-01' } } };
    const markup = await panelForFile(serializeJournal(wished));
    expect(markup).not.toContain(esc(OLD_FORMAT));
    expect(markup).toContain(esc('Yedekte: 3 kayıt, 2 ziyaret, 1 istek; en son 01.12.2026'));
    expect(markup).toContain(esc('Defterindeki 2 kaydın yerine yedekteki 3 kayıt gelir.'));
  });

  const FUTURE = (records: number) => strings.settings.confirmFutureDates(records, '01.01.2027');

  it('ileri tarihli kayıt uyarısı yalnızca sayı sıfırdan büyükken, sayıyla yazar', () => {
    expect(panel({})).not.toContain(esc('bugünden sonraki'));
    expect(panel({ future: { records: 0, latestDate: '2027-01-01' } })).not.toContain(esc('bugünden sonraki'));
    const markup = panel({ future: { records: 3, latestDate: '2027-01-01' } });
    expect(markup).toContain(`>${esc(FUTURE(3))}</p>`);
    // Uyarı geri yüklemeyi engellemez.
    expect(buttonWithText(markup, strings.settings.confirm)).not.toContain(' disabled=""');
  });

  it('seçilen dosyada ileri tarihli kayıt varsa uyarı panele gelir', async () => {
    const future: Journal = { schemaVersion: 4, entries: { 'yer:23-x': { visits: [{ date: '2027-01-01' }] } } };
    expect(await panelForFile(serializeJournal(future))).toContain(`>${esc(FUTURE(1))}</p>`);
    expect(await panelForFile(serializeJournal(journal))).not.toContain(esc('bugünden sonraki'));
  });

  it('boş yedekte tarih yazılmaz; çalışırken düğmeler pasif', () => {
    const markup = panel({ backup: { records: 0, visits: 0, wishes: 0, latestDate: null }, currentCount: 5, working: true });
    expect(markup).toContain(`>${esc('Yedekte: 0 kayıt, 0 ziyaret, 0 istek')}</p>`);
    expect(markup).toContain(esc('Defterindeki 5 kaydın yerine yedekteki 0 kayıt gelir.'));
    expect(buttonWithText(markup, strings.settings.restoreWorking)).toContain(' disabled=""');
    expect(buttonWithText(markup, strings.settings.cancel)).toContain(' disabled=""');
  });
});

describe('durum metinleri', () => {
  it('paylaşım iptali sessiz; paylaşım ve indirme kısa metin', () => {
    expect(backupOutcomeMessage('cancelled')).toBeNull();
    expect(backupOutcomeMessage('shared')).toBe('Yedek hazırlandı. Kaydettiğin yeri unutma.');
    expect(backupOutcomeMessage('downloaded')).toBe(strings.settings.backupDownloaded);
  });

  it('ret nedeni ve "Hiçbir şey değişmedi."', () => {
    expect(restoreErrorMessage('not-json')).toBe('Bu dosya bir Türkiye Atlası yedeği değil. Hiçbir şey değişmedi.');
    expect(restoreErrorMessage('invalid-key')).toBe('Yedek bozuk: geçersiz kayıt. Hiçbir şey değişmedi.');
    expect(restoreErrorMessage('invalid-field')).toBe('Yedek bozuk: geçersiz ziyaret bilgisi. Hiçbir şey değişmedi.');
    expect(restoreErrorMessage('invalid-goals')).toBe('Yedek bozuk: geçersiz hedef ya da damga eşiği. Hiçbir şey değişmedi.');
    expect(restoreErrorMessage('invalid-section')).toBe('Yedek bozuk: gezi ya da liste bilgisi geçersiz. Hiçbir şey değişmedi.');
    expect(restoreErrorMessage('too-large')).toBe(
      "Dosya çok büyük; en çok 32 MB'lık yedek geri yüklenebilir. Hiçbir şey değişmedi.",
    );
  });

  it('geri yükleme sonucu ve başarısızlığı', () => {
    expect(restoreOutcomeMessage('saved', 12)).toBe('Yedekten 12 kayıt geri yüklendi. Önceki kaydın “Eski kopyalar” ekranında.');
    expect(restoreOutcomeMessage('unsaved', 12)).toBe(
      'Yedekteki 12 kayıt yüklendi ama dosyaya kaydedilemedi; alttaki Yeniden dene düğmesine bas.',
    );
    expect(restoreFailureMessage(new JournalReplaceError('copy-failed'))).toBe(strings.settings.copyFailed);
    expect(restoreFailureMessage(new JournalReplaceError('blocked'))).toBe(
      'Değişiklikler şu an kaydedilemediği için geri yükleme yapılamıyor. Uygulamayı kapatıp yeniden aç.',
    );
    expect(restoreFailureMessage(new Error('x'))).toBe(strings.settings.copyFailed);
  });
});

describe('Defterim: yedek bağlantısı', () => {
  it('liste bittikten sonra Ayarlar\'a giden küçük bağlantı', () => {
    const main = mainRegion(render(<JournalScreen />));
    const link = main.indexOf(`>${esc(strings.journal.backupLink)}</a>`);
    expect(link).toBeGreaterThan(main.indexOf(`aria-label="${esc(strings.journal.listLabel)}"`));
    expect(link).toBeGreaterThan(main.lastIndexOf('</ul>'));
    expect(main.slice(main.lastIndexOf('<a ', link), link)).toContain('href="#/ayarlar"');
  });

  it('boş defter metninin altında da var', () => {
    const main = mainRegion(render(<JournalScreen />, readyState(EMPTY_JOURNAL)));
    const link = main.indexOf(`>${esc(strings.journal.backupLink)}</a>`);
    expect(link).toBeGreaterThan(main.indexOf(esc(strings.journal.emptyBody)));
  });
});

describe('Kaynaklar ekranı', () => {
  const markup = render(<SourcesScreen />);
  const main = mainRegion(markup);

  it('başlık, Natural Earth (kamu malı) ve içerik ilkesi', () => {
    expect(main).toContain(`>${esc(strings.sources.title)}</h1>`);
    expect(main).toContain('Natural Earth');
    expect(main).toContain('Kamu malı');
    for (const text of strings.sources.content) {
      expect(main).toContain(esc(text));
    }
  });

  it('haritanın sokak haritası olmadığını ve dış harita bağlantılarını söyler', () => {
    const content = strings.sources.content.join(' ');
    // Kendi eklediğin yerin kaynağı yoktur.
    expect(content).toContain('Atlastaki her kaydın kaynakları, kaydın ayrıntısında');
    expect(content).toContain('sokak haritası yoktur');
    const { openInMaps, directions, openInOtherMap } = strings.record;
    for (const name of [openInMaps, directions, openInOtherMap, strings.itinerary.openInMaps]) {
      expect(content).toContain(`“${name}”`);
    }
    expect(strings.sources.data.map(({ name }) => name)).toEqual([
      'Natural Earth',
      'OpenStreetMap',
      'Wikidata',
      'Meteoroloji Genel Müdürlüğü',
    ]);
  });

  it('illerin aylarının kaynağını söyler; il dosyasının kaynak alanı olmadığı için adı NOTICE.md ile bu ekrandadır', () => {
    const notice = Object.values(import.meta.glob<string>('/NOTICE.md', { query: '?raw', import: 'default', eager: true }))[0];
    const name = 'Meteoroloji Genel Müdürlüğü';
    const text = strings.sources.data.find((item) => item.name === name)?.text ?? '';
    expect(text).toMatch(/“Ne zaman gidilir” ayları.*ortalama en yüksek sıcaklık ve yağışlı gün sayısından çıkarıldı/);
    expect(main).toContain(`>${name}</h2>`);
    expect(main).toContain(esc(text));
    // İki yerde de yapılan iş aynı sözle yazar.
    const derived = text.slice(text.indexOf('kurumun'), -1);
    expect(notice).toMatch(new RegExp(`- \\*\\*${name}:\\*\\* [^\\n]*“Ne zaman gidilir”[^\\n]*${derived}`));
  });

  it('Yol üstü\'nün dayandığı veriyi söyler: il merkezleri Wikidata\'dan, il komşulukları Natural Earth çiziminden', () => {
    const text = (name: string) => strings.sources.data.find((item) => item.name === name)?.text;
    expect(text('Wikidata')).toMatch(/il merkezlerinin koordinatı[^.]*Yol üstü.*CC0 1\.0/);
    expect(text('Natural Earth')).toMatch(/Yol üstü[^.]*komşulukları.*Kamu malı/);
  });

  it('içerikte OpenStreetMap kaynaklı kayıt olduğu için ODbL atfı var', () => {
    const all = [...atlas.places, ...atlas.foods, ...atlas.venues];
    expect(all.some((record) => record.sources.includes('OpenStreetMap'))).toBe(true);
    expect(main).toContain(esc('© OpenStreetMap katkıda bulunanlar, ODbL 1.0'));
  });

  it('OpenStreetMap satırı ilçe sınırlarını da anar; atıf sözü NOTICE.md ile aynıdır', () => {
    const notice = Object.values(import.meta.glob<string>('/NOTICE.md', { query: '?raw', import: 'default', eager: true }))[0];
    const attribution = '© OpenStreetMap katkıda bulunanlar, ODbL 1.0';
    const entry = strings.sources.data.find((item) => item.name === 'OpenStreetMap');
    expect(entry?.text).toContain('il ve ilçe sınırlarının çizimi');
    expect(entry?.text).toContain(attribution);
    expect(notice).toContain(attribution);
    expect(notice).toContain('`src/data/districts/`');
    expect(notice).toContain('https://opendatacommons.org/licenses/odbl/1-0/');
  });

  it('package.json dependencies listesindeki her paket adı ve lisansıyla listede', () => {
    const pkg = import.meta.glob<{ dependencies: Record<string, string> }>('/package.json', {
      eager: true,
      import: 'default',
    })['/package.json'];
    // Kurulu paketlerin kendi package.json'ları (lisans alanı için).
    const installedFiles = import.meta.glob<{ license: string }>(
      ['/node_modules/*/package.json', '/node_modules/@*/*/package.json'],
      { eager: true, import: 'default' },
    );
    const names = Object.keys(pkg.dependencies).sort();
    expect(names.length).toBeGreaterThan(0);
    expect(strings.sources.components.map((c) => c.name).sort()).toEqual(names);
    for (const name of names) {
      const installed = installedFiles[`/node_modules/${name}/package.json`];
      expect(installed, name).toBeDefined();
      const listed = strings.sources.components.find((c) => c.name === name);
      expect(listed?.license, name).toBe(installed.license);
      expect(main, name).toContain(`data-package="${esc(name)}"`);
      expect(main, name).toContain(esc(strings.sources.componentLine(name, installed.license)));
    }
  });
});
