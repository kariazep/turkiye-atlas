import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { compareAtlasDirs } from './release-stats.ts';

const file = (patch = {}) => ({
  schemaVersion: 1,
  province: 23,
  updatedOn: '2026-12-01',
  places: [{ id: '23-kale', name: 'Kale', sources: ['A', 'B'] }],
  foods: [{ id: '23-kofte', name: 'Köfte' }],
  venues: [{ id: '23-lokanta', name: 'Lokanta', foods: ['23-kofte'] }],
  ...patch,
});

let root;
// Klasörü verilen dosyalarla kurar ve yolunu döndürür.
function dirWith(name, files) {
  const dir = join(root, name);
  mkdirSync(dir);
  for (const [fileName, content] of Object.entries(files)) writeFileSync(join(dir, fileName), JSON.stringify(content));
  return dir;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'release-stats-'));
});
afterEach(() => {
  rmSync(root, { recursive: true });
});

describe('compareAtlasDirs', () => {
  it('bir yeni ve iki değişen kaydı sayar', () => {
    const old = dirWith('eski', { '23-elazig.json': file() });
    const next = dirWith('yeni', {
      '23-elazig.json': file({
        places: [{ id: '23-kale', name: 'Kale', sources: ['A', 'B'], hook: 'Kanca.' }],
        venues: [{ id: '23-lokanta', name: 'Yeni Lokanta', foods: ['23-kofte'] }],
        buys: [{ id: '23-bakir', name: 'Bakır' }],
      }),
    });
    expect(compareAtlasDirs(old, next)).toEqual({ added: 1, updated: 2 });
  });

  it('yalnızca dosya düzeyindeki alanı değişen dosyada değişiklik saymaz', () => {
    const old = dirWith('eski', { '23-elazig.json': file() });
    const next = dirWith('yeni', {
      '23-elazig.json': file({ schemaVersion: 2, contentLevel: 2, updatedOn: '2026-12-22', tagline: 'Tanıtım.' }),
    });
    expect(compareAtlasDirs(old, next)).toEqual({ added: 0, updated: 0 });
  });

  it('alan sırası, kayıt sırası ve dosya adı değişikliği sayılmaz; yeni ilin bütün kayıtları yenidir', () => {
    const second = { id: '23-gol', name: 'Göl', sources: ['A'] };
    const old = dirWith('eski', { '23-elazig.json': file({ places: [...file().places, second] }) });
    const next = dirWith('yeni', {
      '23-yeni-ad.json': file({ places: [second, { sources: ['A', 'B'], name: 'Kale', id: '23-kale' }] }),
      '34-istanbul.json': file({ province: 34, places: [{ id: '34-kule' }], foods: [{ id: '34-simit' }], venues: [] }),
    });
    expect(compareAtlasDirs(old, next)).toEqual({ added: 2, updated: 0 });
  });

  it('atlas dosyası olmayan klasörde hata verir (yanlış yol bütün kayıtları yeni saydırmasın)', () => {
    const next = dirWith('yeni', { '23-elazig.json': file() });
    expect(() => compareAtlasDirs(dirWith('bos', {}), next)).toThrow(/Atlas dosyası yok/);
  });
});
