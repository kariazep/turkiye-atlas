// Kayıtların kaynağı her hesapta açıkça verilir ve ekranlar onu tek yerden alır (useAtlas). Bir ekran kendi eklediğin
// yerleri unutursa ya da damgaya katarsa buradaki taramalar düşer.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { atlasFor } from '../data/atlas/merged';
import type { AtlasFiles, AtlasSource } from '../data/atlas/types';
import { EMPTY_JOURNAL } from './journal/model';
import { stampSummary } from './journal/stamps';

const sources = Object.entries(
  import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
)
  .filter(([path]) => !/\.(?:test|testHelper)\.tsx?$/.test(path))
  .map(([path, text]): [string, string] => [path, text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')]);

// Atlası doğrudan okuyabilen dosyalar ve onu verdikleri işlevler: yalnızca atlası sayan hesaplar. Yeni bir dosya ya da çağrı
// buraya gerekçesiyle eklenmeden derlense de test düşer.
const ATLAS_ONLY: Readonly<Record<string, readonly string[]>> = {
  // Birleşik dizini kuran yer.
  '/src/data/atlas/merged.ts': [],
  // Kutlama damganın kendisidir.
  '/src/components/celebrationLogic.ts': ['locateRecord', 'provinceStamp', 'provinceStamp', 'stampSummary'],
  // Seçili ilin "Gezilen 1/27"si.
  '/src/screens/MapScreen.tsx': ['getAtlas'],
  // Günün kaydı.
  '/src/screens/NearbyScreen.tsx': ['recordOfTheDay'],
  // Widget'taki günün kaydı.
  '/src/lib/widget/summary.ts': ['recordOfTheDay'],
  // Damgalar.
  '/src/screens/PassportScreen.tsx': ['stampSummary'],
  // "DAMGA İÇİN".
  '/src/screens/ProvincePassportScreen.tsx': ['provinceStamp'],
  // İlerleme ve damga satırı.
  '/src/screens/ProvinceScreen.tsx': ['getAtlas', 'provinceStamp'],
  // "6/56": paydası atlasın kayıt sayısı.
  '/src/screens/ProvincesScreen.tsx': ['getAtlas'],
  // Yarışmanın soruları.
  '/src/screens/QuizScreen.tsx': ['createRound', 'skipQuestion'],
  // Tür oranları ve yılların damgaları (iki kaynaklı hesapların ikincisi).
  '/src/screens/StatsScreen.tsx': ['journalStats', 'yearSummaries'],
  // Yılın damgaları.
  '/src/screens/BookScreen.tsx': ['bookContent'],
  // Kartın damgaları; sayıları ve illeri birleşik dizindendir.
  '/src/screens/CardScreen.tsx': ['cardContent'],
  '/src/screens/YearScreen.tsx': ['yearSummary'],
  // Pasaport kutusu; öteki kutuların ikinci kaynağı.
  '/src/screens/journal/JournalBoxes.tsx': ['journalStats', 'stampSummary', 'yearSummaries', 'yearSummary'],
  // "Bu ay" ve "Şansıma".
  '/src/screens/search/Discover.tsx': ['randomUnvisited', 'randomUnvisited', 'recordsOfMonth', 'recordsOfMonth'],
};

// Atlası hangi adla olursa olsun içe aktaran dosyalar (dizinin kendisi dışında).
const importsAtlas = (text: string) =>
  /(?:from|import)\s*\(?\s*['"][^'"]*(?:data\/atlas\/index|data\/atlas|(?<=['"])\.\/index)(?:\.ts)?['"]/.test(text) || /\d\d-[a-z]+\.json|import\.meta\.glob[^;]*atlas/.test(text);

// Çağrının işlevi, atlasByPlate hangi parametresi olursa olsun (içteki parantezler atlanır).
function calledWithAtlas(text: string): string[] {
  return [...text.matchAll(/\batlasByPlate\b/g)].flatMap(({ index }) => {
    let depth = 0;
    for (let at = index - 1; at >= 0; at -= 1) {
      if (text[at] === ')') {
        depth += 1;
      } else if (text[at] === '(' && depth > 0) {
        depth -= 1;
      } else if (text[at] === '(') {
        const name = /([\w$]+)$/.exec(text.slice(0, at))?.[1];
        return name ? [name] : [];
      } else if (/[;{}]/.test(text[at]) && depth === 0) {
        return [];
      }
    }
    return [];
  });
}

describe('kayıtların kaynağı', () => {
  it('hiçbir işlevin varsayılan kaynağı yoktur', () => {
    expect(sources.length).toBeGreaterThan(150);
    const DEFAULTS = /[\w$>\])]\??\s*=\s*atlasByPlate\s*[,)\n]/;
    expect(sources.filter(([, text]) => DEFAULTS.test(text)).map(([path]) => path)).toEqual([]);
    // Taramanın kendisi.
    expect(DEFAULTS.test('function f(source: AtlasSource = atlasByPlate): void')).toBe(true);
    expect(DEFAULTS.test('  source = atlasByPlate,\n')).toBe(true);
  });

  it('atlası doğrudan okuyan dosyalar yalnızca listedekilerdir; atlası yalnızca yazılı hesaplara verirler', () => {
    const users = sources.filter(([path, text]) => path !== '/src/data/atlas/index.ts' && importsAtlas(text));
    expect(users.map(([path]) => path).sort()).toEqual(Object.keys(ATLAS_ONLY).sort());
    for (const [path, text] of users) {
      expect(calledWithAtlas(text).sort(), path).toEqual([...ATLAS_ONLY[path]].sort());
      // Başka adla ya da değişkenle dolaştırılmaz.
      if (path !== '/src/data/atlas/merged.ts') {
        expect(text, path).not.toMatch(/atlasByPlate\s+as\b|=\s*atlasByPlate\b|atlasFilesByPath/);
      }
    }
    expect(importsAtlas("import { atlasByPlate as a } from '../data/atlas/index';")).toBe(true);
    expect(importsAtlas("import { atlasByPlate } from '../../data/atlas/index.ts';")).toBe(true);
  });

  it('birleşik dizini ekranlara tek yer, useAtlas verir; Ara’nın deposu dokunuş anındaki, widget’ın özeti yazılacak defterden alır', () => {
    const users = sources.filter(([, text]) => /\batlasFor\(/.test(text)).map(([path]) => path);
    expect(users.sort()).toEqual(
      ['/src/data/atlas/merged.ts', '/src/lib/searchState.tsx', '/src/lib/useAtlas.ts', '/src/lib/widget/summary.ts'].sort(),
    );
  });

  it('birleşik dizin yalnızca atlası sayan hesaplara verilemez: tür uymaz', () => {
    const merged: AtlasSource = atlasFor({ own: { 'yer:kmja3kb12': { name: 'Bağ', province: 23 } } });
    // @ts-expect-error damga yalnızca atlasın dosyalarını kabul eder
    stampSummary(EMPTY_JOURNAL, merged);
    const files: AtlasFiles = atlasByPlate;
    const asSource: AtlasSource = files;
    expect(asSource).toBe(atlasByPlate);
  });
});
