// Ayarlar'ın başlık düzeni: ekran okuyucu bölümler arasında başlıkla gezebilsin. h1'den sonra her bölüm etiketi h2,
// Görünüm'ün alt etiketleri h3'tür.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { strings } from '../strings';
import { SettingsScreen } from './SettingsScreen';

// "ANA EKRAN" bölümü yalnızca widget eklentisi varken çizilir; tarayıcıda yoktur.
vi.mock('../lib/widget/plugin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/widget/plugin')>()),
  platformWidgetApi: () => ({ status: async () => ({ count: 0, canPin: true }), pin: async () => {} }),
}));

const markup = renderToStaticMarkup(
  <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
    <SettingsScreen />
  </JournalProvider>,
);

// Belgedeki sırayla [düzey, yazı].
const headings = [...markup.matchAll(/<h([1-6])[^>]*>([^<]*)<\/h\1>/g)].map((match) => [Number(match[1]), match[2]]);

describe('Ayarlar başlıkları', () => {
  it('tek h1 ekranın adıdır; bölüm etiketleri h2, Görünüm’ün alt etiketleri h3’tür ve düzey atlanmaz', () => {
    const { settings } = strings;
    const { appearance } = settings;
    const section = (label: string) => [2, label];
    expect(headings).toEqual([
      [1, settings.title],
      section(settings.backupLabel),
      section(settings.exportLabel),
      section(appearance.label),
      ...[appearance.themeLabel, appearance.textSizeLabel, appearance.contrastLabel, appearance.motionLabel].map((label) => [3, label]),
      section(settings.homeScreen.label),
      section(settings.help.label),
      section(settings.sourcesLabel),
      section(settings.versionLabel),
    ]);
  });

  // Yeni eklenen bölüm yukarıdaki listede yoktur; etiketi düz paragraf kalırsa burada yakalanır.
  it('etiket biçimindeki her satır başlıktır ve her bölümün başlığı vardır', () => {
    const labels = [...markup.matchAll(/<(\w+) class="[^"]*\btracking-label\b[^"]*"/g)].map((match) => match[1]);
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.filter((tag) => tag !== 'h2' && tag !== 'h3')).toEqual([]);
    const sections = markup.split('<section').slice(1);
    expect(sections.length).toBeGreaterThan(0);
    expect(sections.filter((section) => !section.split('</section>')[0].includes('<h2'))).toEqual([]);
  });
});
