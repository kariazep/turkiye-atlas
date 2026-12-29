// Dışarı açılan bağlantılar: Ayarlar'daki "Yeni sürüme bak" ve kılavuz ile sık sorulanların saydığı iki liste. Uygulamanın
// kendisi hiçbir yere bağlanmaz; internet isteyen yalnızca bu bağlantılardır.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import guide from '../../docs/KULLANIM.md?raw';
import { LATEST_RELEASE_URL } from '../lib/release';
import { strings } from '../strings';
import { SettingsScreen } from './SettingsScreen';

describe('“Yeni sürüme bak”', () => {
  const markup = renderToStaticMarkup(<SettingsScreen />);
  const [, tag = ''] = /(<a [^>]*>)Yeni sürüme bak<\/a>/.exec(markup) ?? [];

  it('sürüm sayfasının tam adresini sistem tarayıcısında açar; adrese hiçbir bilgi eklenmez', () => {
    expect(LATEST_RELEASE_URL).toBe('https://github.com/kariazep/turkiye-atlas/releases/latest');
    expect(/ href="([^"]*)"/.exec(tag)?.[1]).toBe('https://github.com/kariazep/turkiye-atlas/releases/latest');
    expect(tag).toContain(' target="_blank"');
    expect(tag).toContain(' rel="noopener noreferrer"');
    expect(tag).toMatch(/\bmin-h-touch(?!-)/);
  });

  it('SÜRÜM satırının altındadır; altındaki cümle bağlantının açıklamasıdır', () => {
    expect(markup.indexOf(tag)).toBeGreaterThan(markup.indexOf(`>${strings.settings.versionLabel}<`));
    const id = / aria-describedby="([^"]*)"/.exec(tag)?.[1] ?? '';
    const description = new RegExp(`<p id="${id}"[^>]*>([^<]*)</p>`).exec(markup.slice(markup.indexOf(tag)))?.[1];
    expect(description).toBe('Sürüm sayfası tarayıcıda açılır. Oradaki numara buradakinden büyükse yenisini indirip kurabilirsin.');
  });
});

describe('internet isteyen bağlantıların listeleri', () => {
  const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.{test,testHelper}.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });
  const { record, itinerary, settings } = strings;

  // Dışarı açılan her bağlantı: bulunduğu dosya, koddaki adı, kılavuzdaki ve sık sorulanlardaki karşılığı. Yeni bir dış
  // bağlantı buraya ve iki listeye eklenir.
  const LINKS: [file: string, inCode: string, inGuide: string, inFaq: string][] = [
    ['/src/screens/record/MapsButtons.tsx', '{strings.record.openInMaps}', `“${record.openInMaps}”`, 'Google Haritalar'],
    ['/src/screens/record/MapsButtons.tsx', '{strings.record.directions}', `“${record.directions}”`, 'yol tarifi'],
    ['/src/screens/record/MapsButtons.tsx', '{strings.record.openInOtherMap}', `“${record.openInOtherMap}”`, `“${record.openInOtherMap}”`],
    ['/src/screens/itinerary/RouteEditor.tsx', 'text.openInMaps', 'rotaların bağlantıları', 'Google Haritalar'],
    ['/src/screens/record/SourceList.tsx', '<ExternalLink href={url}>', 'kaynak adları', 'kaynak ve kayıt bağlantıları'],
    ['/src/screens/record/SourceList.tsx', '<ExternalLink href={link.url}>', 'kayıt bağlantıları', 'kaynak ve kayıt bağlantıları'],
    ['/src/screens/RecordScreen.tsx', '{strings.record.reportIssue}', `“${record.reportIssue}”`, `“${record.reportIssue}”`],
    ['/src/screens/SettingsScreen.tsx', '{strings.settings.newVersion.link}', `“${settings.newVersion.link}”`, `“${settings.newVersion.link}”`],
  ];
  const unique = (names: string[]) => [...new Set(names)].sort();

  it('tablo uygulamadaki dış bağlantıların tamamıdır', () => {
    const files = Object.entries(sources).filter(([, code]) => code.includes('target="_blank"')).map(([path]) => path);
    expect(files.sort()).toEqual(unique(LINKS.map(([file]) => file)));
    for (const [file, inCode] of LINKS) {
      expect(sources[file], `${file}: ${inCode}`).toContain(inCode);
    }
    // Aynı dosyaya eklenen bağlantı da sayılır: SourceList'in iki kullanımı tek bileşendedir.
    const anchors = files.reduce((sum, path) => sum + sources[path].split('target="_blank"').length - 1, 0);
    expect(anchors).toBe(LINKS.length - 1);
    expect(sources['/src/screens/record/SourceList.tsx'].split('<ExternalLink ')).toHaveLength(3);
    // Bağlantı dışında bir yolla dışarı çıkılmaz.
    // Tek istisna, eski WebView denetiminin uygulama içindeki sayfaya yönlendiren satırı (src/lib/updatePage.ts);
    // adresin yerel bir dosya adı olduğunu scripts/webview.test.mjs denetler. Yalnızca bu satır, birebir ve bir kez düşülür.
    const guardLine = 'location.replace(${JSON.stringify(page)});';
    expect(sources['/src/lib/updatePage.ts'].split(guardLine)).toHaveLength(2);
    for (const [path, source] of Object.entries(sources)) {
      const code = path === '/src/lib/updatePage.ts' ? source.replace(guardLine, '') : source;
      expect(code, path).not.toMatch(/window\.open\(|location\.(?:href|assign|replace)\b/);
    }
  });

  it('kılavuzun listesi tablodakiyle aynıdır', () => {
    const line = guide.split('\n').find((text) => text.includes('**İnternet isteyenler yalnızca dışarı açılan bağlantılardır**')) ?? '';
    const [list] = line.split('**: ')[1].split('. ');
    const names = [...list.matchAll(/“[^”]*”|rotaların bağlantıları|kaynak adları|kayıt bağlantıları/g)].map(([name]) => name);
    expect(names.sort()).toEqual(unique(LINKS.map(([, , inGuide]) => inGuide)));
    expect(line).toContain(`ve “${settings.newVersion.link}” telefonun tarayıcısında açılır.`);
  });

  it('sık sorulanların listesi tablodakiyle aynıdır', () => {
    const answer = strings.faq.items.find(({ question }) => question === 'İnternet olmadan çalışır mı?')?.answer ?? '';
    const list = /yalnızca dışarı açılan bağlantılar İnternet ister: (.*)\.$/.exec(answer)?.[1] ?? '';
    expect(list.split(/, | ve (?=“)/).sort()).toEqual(unique(LINKS.map(([, , , inFaq]) => inFaq)));
  });

  it('“Rotam”daki düğme de Google Haritalar’ı açar', () => {
    expect(itinerary.openInMaps).toContain('Google Haritalar');
  });
});
