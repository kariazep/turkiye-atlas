// F10-07 ekranları: "Yenilikler" (#/yenilikler), Ayarlar'daki bağlantısı ve kayıt sayfasındaki "Hata bildir".
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces } from '../data/provinces';
import { parseReleases } from '../data/releases';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, updateVisit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { buildIssueUrl } from '../lib/report';
import { parentRoute, parseRoute, type RecordType } from '../lib/route';
import { strings } from '../strings';
import { RecordScreen } from './RecordScreen';
import { SettingsScreen } from './SettingsScreen';
import { ReleaseList, WhatsNewScreen } from './WhatsNewScreen';

afterEach(() => {
  vi.unstubAllGlobals();
});

function linkTag(markup: string, text: string): string | undefined {
  return [...markup.matchAll(/(<a [^>]*>)([^<]*)<\/a>/g)].find((match) => match[2] === text)?.[1];
}

describe('Yenilikler ekranı', () => {
  it('satırlar yeniden eskiye, tasarımdaki biçimde; notlar kendi satırının altında', () => {
    const releases = parseReleases([
      { version: '1.8.0', dataDate: '2026-12-25', added: 4, updated: 56, notes: ['Yeni kayıt sayfası.', 'Ne alınır bölümü.'] },
      { version: '1.7.0', dataDate: '2026-12-21', added: 74, updated: 0, notes: ['İstanbul eklendi.'] },
    ]);
    const texts = renderToStaticMarkup(<ReleaseList releases={releases} />)
      .split(/<[^>]*>/)
      .filter((text) => text !== '');
    expect(texts).toEqual([
      '1.8.0 · veri tarihi 25.12.2026 · 4 yeni, 56 güncellenen kayıt',
      'Yeni kayıt sayfası.',
      'Ne alınır bölümü.',
      '1.7.0 · veri tarihi 21.12.2026 · 74 yeni, 0 güncellenen kayıt',
      'İstanbul eklendi.',
    ]);
  });

  it('ekran gerçek releases.json satırlarını gösterir', () => {
    const markup = renderToStaticMarkup(<WhatsNewScreen />);
    expect(markup).toContain('>Yenilikler</h1>');
    expect(markup).toContain('1.9.0 · veri tarihi 22.12.2026 · 0 yeni, 0 güncellenen kayıt');
    expect(markup).toContain('1.7.0 · veri tarihi 21.12.2026 · 74 yeni, 0 güncellenen kayıt');
  });

  it('en üstte 1.35.2, hemen altında 1.35.1 ve 1.35.0 görünür', () => {
    const markup = renderToStaticMarkup(<WhatsNewScreen />);
    const versions = [...markup.matchAll(/(\d+\.\d+\.\d+) · veri tarihi/g)].map((match) => match[1]);
    expect(versions.slice(0, 3)).toEqual(['1.35.2', '1.35.1', '1.35.0']);
  });

  it("Ayarlar'da SÜRÜM satırının üstündeki bağlantı ekranı açar; geri düğmesi Ayarlar'a döner", () => {
    const settings = renderToStaticMarkup(<SettingsScreen />);
    const link = linkTag(settings, strings.settings.whatsNewLink);
    expect(link).toContain('href="#/yenilikler"');
    expect(link).toContain('min-h-touch');
    expect(settings.indexOf(link as string)).toBeGreaterThan(settings.indexOf('href="#/kaynaklar"'));
    expect(settings.indexOf(link as string)).toBeLessThan(settings.indexOf(`>${strings.settings.versionLabel}<`));

    // Uygulama bu adresle açılınca Yenilikler ekranı çizilir.
    vi.stubGlobal('window', { location: { hash: '#/yenilikler' }, history: { state: null }, scrollY: 0 });
    const app = renderToStaticMarkup(<App />);
    expect(app).toContain(`>${strings.whatsNew.title}</h1>`);
    expect(app).toContain(`aria-label="${strings.nav.back}"`);
    expect(parentRoute(parseRoute('#/yenilikler'))).toEqual({ name: 'settings' });
  });
});

describe('Hata bildir', () => {
  const elazig = provinces[22];
  const adana = provinces[0];
  const pages: [string, (typeof provinces)[number], RecordType, { id: string; name: string }][] = [elazig, adana].flatMap((province) => {
    const atlas = getAtlas(province.plate, atlasByPlate) as AtlasFile;
    const page = (type: RecordType, record: { id: string; name: string }) =>
      [`${province.name} ${type}`, province, type, record] as [string, typeof province, RecordType, { id: string; name: string }];
    return [page('yer', atlas.places[0]), page('lezzet', atlas.foods[0]), page('mekan', atlas.venues[0])];
  });

  it.each(pages)('%s: alt bölümün sonunda güvenli dış bağlantı', (_label, province, type, record) => {
    const markup = renderToStaticMarkup(<RecordScreen province={province} type={type} id={record.id} />);
    const footer = markup.slice(markup.indexOf('<footer'), markup.indexOf('</footer>'));
    const tag = linkTag(footer, 'Hata bildir') ?? '';
    expect(tag).toContain(`href="${buildIssueUrl(province.name, record).replaceAll('&', '&amp;')}"`);
    expect(tag).toContain('target="_blank"');
    expect(tag).toContain('rel="noopener noreferrer"');
    expect(tag).toMatch(/\bmin-h-touch(-min)?\b/);
    expect(footer.indexOf(tag)).toBeGreaterThan(footer.indexOf('Son doğrulama'));
  });

  it('defterdeki işaret, tarih ve not adresi değiştirmez', () => {
    const [, province, type, record] = pages[0];
    const marked = updateVisit(
      addVisit(EMPTY_JOURNAL, type, record.id, '2026-10-01'),
      type,
      record.id,
      0,
      { note: 'gizlinot' },
      '2026-10-01',
    );
    const markup = renderToStaticMarkup(
      <JournalProvider initialState={readyState(marked)}>
        <RecordScreen province={province} type={type} id={record.id} />
      </JournalProvider>,
    );
    expect(markup).toContain('gizlinot');
    expect(linkTag(markup, 'Hata bildir')).toContain(`href="${buildIssueUrl(province.name, record).replaceAll('&', '&amp;')}"`);
  });
});
