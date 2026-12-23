// İçe almanın kodu (okuyucu, noktaları bağlayan kod, ekran) açılış parçasına girmez: açılıştan başlayan durağan içe aktarma
// zincirinde yoktur. Yalnızca tür alan satırlar derlemede silinir, import() ise ayrı parçadır.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/**/*.testHelper.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

// import ve export … from satırlarının yolları; "import type" ve yalnızca tür alan ayraçlar sayılmaz.
function staticImports(code: string): string[] {
  const statements = [...code.matchAll(/^(?:import|export)\s+(?!type\b)([^;]*?)\s*from\s+'([^']+)'/gm)];
  return statements
    .filter(([, names]) => !/^\{\s*(?:type\s+\w+(?:\s+as\s+\w+)?\s*,?\s*)+\}$/.test(names))
    .map(([, , path]) => path);
}

function resolve(from: string, path: string): string | undefined {
  if (!path.startsWith('.')) {
    return undefined;
  }
  const { pathname } = new URL(path, `file://${from}`);
  return [pathname, `${pathname}.ts`, `${pathname}.tsx`, `${pathname}/index.ts`].find((candidate) => candidate in sources);
}

function reachableFrom(start: string): Set<string> {
  const found = new Set([start]);
  // Küme, üstünde dönülürken büyür.
  for (const path of found) {
    for (const specifier of staticImports(sources[path])) {
      const next = resolve(path, specifier);
      if (next) {
        found.add(next);
      }
    }
  }
  return found;
}

const isImportCode = (path: string) => /^\/src\/(?:lib\/import\/|screens\/(?:ImportScreen|import\/(?!ImportTitle)|export\/ImportSection))/.test(path);

describe('açılış parçası', () => {
  it('içe almanın kodunu taşımaz; yalnızca başlığı ve bellekteki durumu oradadır', () => {
    const opening = reachableFrom('/src/main.tsx');
    expect(opening.size).toBeGreaterThan(150);
    expect([...opening].filter(isImportCode)).toEqual([]);
    expect(opening).toContain('/src/lib/importState.tsx');
    expect(opening).toContain('/src/screens/import/ImportTitle.tsx');
  });

  it('tarama içe almanın kodunu ekranlarından bulur', () => {
    const paths = Object.keys(sources).filter(isImportCode).sort();
    expect(paths.length).toBeGreaterThan(8);
    const lazy = new Set([...reachableFrom('/src/screens/ImportScreen.tsx'), ...reachableFrom('/src/screens/ExportScreen.tsx')]);
    expect(paths.filter((path) => !lazy.has(path))).toEqual([]);
  });
});
