// Son yedek satırı: beş durumun metni, vurgu rengi ve bağlantı; Ayarlar'daki ve Defterim'deki yeri.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BackupStatusLine } from '../components/BackupStatusLine';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, setGoal, setStampThreshold, setWish, todayIso, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { EMPTY_PREFS, fingerprint, type Prefs } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { strings } from '../strings';
import { JournalScreen } from './JournalScreen';
import { SettingsScreen } from './SettingsScreen';

const TODAY = '2026-12-22';
const journal: Journal = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');
const BACKUP_LINK = />Yedek al<\/a>/;

const saved = (on: string, of: Journal): Prefs => ({ schemaVersion: 1, backup: { on, fingerprint: fingerprint(of) } });
// Yedekten sonra değişmiş defter.
const changedSince = (on: string) => saved(on, EMPTY_JOURNAL);

function line(prefs: Prefs, of: Journal = journal, withLink = true): string {
  return renderToStaticMarkup(<BackupStatusLine prefs={prefs} journal={of} today={TODAY} withLink={withLink} />);
}

function render(node: ReactNode, prefs: Prefs | undefined, state: JournalState = readyState(journal)): string {
  return renderToStaticMarkup(
    <JournalProvider initialState={state}>
      <PrefsProvider initialPrefs={prefs}>{node}</PrefsProvider>
    </JournalProvider>,
  );
}

// İstenen sayıda kaydı olan defter.
const withRecords = (count: number): Journal =>
  Array.from({ length: count }).reduce<Journal>(
    (of, _, index) => addVisit(of, 'yer', `23-kayit-${index}`, '2026-10-01'),
    EMPTY_JOURNAL,
  );
const neverMany = (count: number) => `>${strings.settings.lastBackup.neverMany(count)}</p>`;

// Bugünden geriye doğru gün (ekranlar gerçek bugünü kullanır).
function daysAgo(days: number): string {
  const now = new Date();
  return todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
}

describe('satırın metni', () => {
  it('yedek yok ve defter boşsa satır yok', () => {
    expect(line(EMPTY_PREFS, EMPTY_JOURNAL)).toBe('');
  });

  it('yedek yok ve defterde kayıt varsa (istek de sayılır)', () => {
    const wishOnly = setWish(EMPTY_JOURNAL, 'yer', '23-hazar-golu', true, TODAY);
    for (const of of [journal, wishOnly]) {
      const markup = line(EMPTY_PREFS, of);
      expect(markup).toContain('>Henüz yedek almadın.</p>');
      expect(markup).not.toContain('text-accent');
      expect(markup).not.toMatch(BACKUP_LINK);
    }
  });

  it('yedek yokken 9 kayıtta soluk satır; 10 kayıtta vurgulu, sayılı metin ve bağlantı', () => {
    const below = line(EMPTY_PREFS, withRecords(9));
    expect(below).toContain('>Henüz yedek almadın.</p>');
    expect(below).not.toContain('text-accent');
    expect(below).not.toContain('<a ');
    for (const count of [10, 11]) {
      const markup = line(EMPTY_PREFS, withRecords(count));
      expect(markup).toContain(neverMany(count));
      expect(/<p [^>]*>/.exec(markup)?.[0]).toContain('text-accent');
      expect(markup).toMatch(BACKUP_LINK);
    }
    const settings = line(EMPTY_PREFS, withRecords(10), false);
    expect(settings).toContain(neverMany(10));
    expect(settings).toContain('text-accent');
    expect(settings).not.toContain('<a ');
  });

  it('kaydı olmayan ama hedefi ya da eşiği olan defterde satır çizilir; gecikmişse bağlantısıyla', () => {
    for (const only of [setGoal(EMPTY_JOURNAL, 2027, 'foods', 5), setStampThreshold(EMPTY_JOURNAL, { places: 3, foods: 1 })]) {
      expect(line(EMPTY_PREFS, only)).toContain('>Henüz yedek almadın.</p>');
      expect(line(changedSince('2026-09-13'), only)).toMatch(BACKUP_LINK);
      for (const screen of [<SettingsScreen />, <JournalScreen />]) {
        expect(render(screen, EMPTY_PREFS, readyState(only))).toContain('>Henüz yedek almadın.</p>');
      }
    }
  });

  it('defter yedekle aynıysa tarih yazar; eski de olsa vurgu ve bağlantı yok', () => {
    for (const [on, date] of [
      ['2026-12-10', '10.12.2026'],
      ['2026-01-05', '05.01.2026'],
    ]) {
      const markup = line(saved(on, journal));
      expect(markup).toContain(`>Son yedek: ${date}. Defterin yedekle aynı.</p>`);
      expect(markup).not.toContain('text-accent');
      expect(markup).not.toMatch(BACKUP_LINK);
    }
  });

  it('defter değişmişse gün sayısı: bugün, dün, 12 gün önce; 29 günde vurgu ve bağlantı yok', () => {
    for (const [on, when] of [
      ['2026-12-22', 'bugün'],
      ['2026-12-21', 'dün'],
      ['2026-12-20', '2 gün önce'],
      ['2026-12-10', '12 gün önce'],
      ['2026-11-23', '29 gün önce'],
    ]) {
      const markup = line(changedSince(on));
      expect(markup).toContain(`>Son yedek ${when}. Sonrasında değişiklik var.</p>`);
      expect(markup).not.toContain('text-accent');
      expect(markup).not.toMatch(BACKUP_LINK);
    }
  });

  it('30 gün ve üstünde vurgu renginde; "Yedek al" bağlantısı Ayarlar\'a götürür, en az 44 dokunma hedefi', () => {
    for (const [on, days] of [
      ['2026-11-22', 30],
      ['2026-09-13', 100],
    ] as const) {
      const markup = line(changedSince(on));
      const text = `>Son yedek ${days} gün önce. Sonrasında değişiklik var.</p>`;
      expect(markup).toContain(text);
      expect(/<p [^>]*>/.exec(markup)?.[0]).toContain('text-accent');
      const link = /<a [^>]*>Yedek al<\/a>/.exec(markup)?.[0] ?? '';
      expect(link).toContain('href="#/ayarlar"');
      expect(link).toContain('min-h-touch-min');
      expect(link).toContain('min-w-touch-min');
    }
  });

  it('defter boşalmışsa gecikmiş yedekte de bağlantı yok; metin ve vurgu aynı', () => {
    const markup = line(saved('2026-11-22', journal), EMPTY_JOURNAL);
    expect(markup).toContain('>Son yedek 30 gün önce. Sonrasında değişiklik var.</p>');
    expect(markup).toContain('text-accent');
    expect(markup).not.toContain('<a ');
  });

  it('bağlantı istenmeyen yerde yalnızca vurgu rengi kalır', () => {
    const markup = line(changedSince('2026-11-22'), journal, false);
    expect(markup).toContain('text-accent');
    expect(markup).not.toContain('<a ');
  });
});

describe('satırın yeri', () => {
  it("Ayarlar'da \"Yedek al\" düğmesinin altında, geri yüklemenin üstünde ve bağlantısız", () => {
    const markup = render(<SettingsScreen />, changedSince(daysAgo(40)));
    const at = markup.indexOf('>Son yedek 40 gün önce. Sonrasında değişiklik var.</p>');
    expect(at).toBeGreaterThan(markup.indexOf(`>${strings.settings.backup}</button>`));
    expect(at).toBeLessThan(markup.indexOf(`>${strings.settings.restore}</button>`));
    expect(markup).not.toMatch(BACKUP_LINK);
  });

  it("Defterim'de gecikmiş satır sayaçların üstünde, bağlantılı ve tek", () => {
    const cases = [
      [changedSince(daysAgo(40)), journal, '>Son yedek 40 gün önce. Sonrasında değişiklik var.</p>'],
      [EMPTY_PREFS, withRecords(10), neverMany(10)],
    ] as const;
    for (const [prefs, of, text] of cases) {
      const markup = render(<JournalScreen />, prefs, readyState(of));
      const counters = markup.indexOf(`aria-label="${strings.journal.countersLabel}"`);
      expect(counters).toBeGreaterThan(-1);
      expect(markup.indexOf(text)).toBeGreaterThan(-1);
      expect(markup.indexOf(text)).toBeLessThan(counters);
      expect(markup.split(text)).toHaveLength(2);
      expect(markup.match(/>Yedek al<\/a>/g)).toHaveLength(1);
    }
  });

  it("Defterim'de boşaltılmış defterin gecikmiş satırı listenin altında, tek ve bağlantısız", () => {
    const markup = render(<JournalScreen />, saved(daysAgo(40), journal), readyState(EMPTY_JOURNAL));
    const text = '>Son yedek 40 gün önce. Sonrasında değişiklik var.</p>';
    const at = markup.indexOf(text);
    expect(at).toBeGreaterThan(markup.indexOf(`>${strings.journal.emptyTitle}</h2>`));
    expect(at).toBeLessThan(markup.indexOf(`>${strings.journal.backupLink}</a>`));
    expect(markup.split(text)).toHaveLength(2);
    expect(markup).not.toMatch(BACKUP_LINK);
  });

  it("Defterim'de gecikmemiş satır listenin altında, Ayarlar bağlantısının üstünde ve tek", () => {
    const cases = [
      [changedSince(daysAgo(10)), journal, '>Son yedek 10 gün önce. Sonrasında değişiklik var.</p>'],
      [EMPTY_PREFS, journal, '>Henüz yedek almadın.</p>'],
    ] as const;
    for (const [prefs, of, text] of cases) {
      const markup = render(<JournalScreen />, prefs, readyState(of));
      const at = markup.indexOf(text);
      expect(at).toBeGreaterThan(markup.indexOf(`aria-label="${strings.journal.listLabel}"`));
      expect(at).toBeLessThan(markup.indexOf(`>${strings.journal.backupLink}</a>`));
      expect(markup.split(text)).toHaveLength(2);
    }
  });

  it('yedek yokken iki ekranda da "Henüz yedek almadın."; boş defterde ikisinde de yok', () => {
    for (const screen of [<SettingsScreen />, <JournalScreen />]) {
      expect(render(screen, EMPTY_PREFS)).toContain('>Henüz yedek almadın.</p>');
      expect(render(screen, EMPTY_PREFS, readyState(EMPTY_JOURNAL))).not.toContain('Henüz yedek almadın.');
    }
  });

  it('ayarlar okunana ya da defter yüklenene kadar satır çizilmez', () => {
    for (const screen of [<SettingsScreen />, <JournalScreen />]) {
      expect(render(screen, undefined)).not.toMatch(/Son yedek|Henüz yedek/);
      expect(render(screen, saved(TODAY, journal), LOADING_STATE)).not.toMatch(/Son yedek|Henüz yedek/);
    }
  });

  it('defter dosyası okunamadıysa iki ekranda da satır çizilmez; öteki bildirimlerde çizilir', () => {
    for (const screen of [<SettingsScreen />, <JournalScreen />]) {
      // Okunamayan defter boş görünür; sonradan eklenen işaret de yalnızca bellektedir.
      for (const shown of [EMPTY_JOURNAL, journal]) {
        for (const prefs of [EMPTY_PREFS, saved(daysAgo(40), shown), saved(daysAgo(40), addVisit(shown, 'yer', '23-hazar-golu', '2026-10-02'))]) {
          expect(render(screen, prefs, readyState(shown, 'load-failed'))).not.toMatch(/Son yedek|Henüz yedek|>Yedek al<\/a>/);
        }
      }
      for (const notice of ['from-previous', 'migration-blocked'] as const) {
        expect(render(screen, EMPTY_PREFS, readyState(journal, notice))).toContain('>Henüz yedek almadın.</p>');
      }
      expect(render(screen, EMPTY_PREFS, readyState(withRecords(10), 'load-failed'))).not.toMatch(/yedek almadın|>Yedek al<\/a>/);
    }
  });
});
