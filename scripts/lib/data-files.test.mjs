// Veri çekimi dosyalarının denetimi: veri çeken ve denetleyen iş akışlarında push tetiklemesi yok (K-025), takvim yalnızca aylık
// kontroldedir; 13 ilin YouTube terim listeleri biçimde, ilin adıyla başlıyor ve çok genel terim içermiyor.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTerms, foldTr } from '../youtube/youtube.mjs';
import { provinceName } from './plates.mjs';

const provinces = JSON.parse(readFileSync('src/data/provinces.json', 'utf8'));
const EAST = [4, 12, 13, 24, 25, 30, 36, 44, 49, 62, 65, 75, 76];
// Tek başına yanlış eşleşmeye çok açık sözcükler (katlanmış biçimde).
const TOO_GENERAL = ['merkez', 'gol', 'dag', 'kale', 'saray', 'genc', 'olur', 'cat', 'aralik', 'gole', 'bulanik', 'hamur', 'susuz', 'selim', 'ani'];

describe('iş akışları', () => {
  it.each(['osm-veri.yml', 'aylik-kontrol.yml'])('%s elle başlatılır; push tetiklemesi yok, takvim yalnızca aylık kontroldedir', (file) => {
    const text = readFileSync(`.github/workflows/${file}`, 'utf8');
    expect(text).toMatch(/^ {2}workflow_dispatch:$/m);
    expect(text).not.toMatch(/^ {2}push:/m);
    expect(text).not.toMatch(/^ {2}pull_request/m);
    expect(/^ {2}schedule:/m.test(text)).toBe(file === 'aylik-kontrol.yml');
  });

  it.each(['osm-veri.yml', 'aylik-kontrol.yml'])('%s girdileri run bloklarına doğrudan yazmaz', (file) => {
    const text = readFileSync(`.github/workflows/${file}`, 'utf8');
    // ${{ inputs.* }} yalnızca env tanımında geçer.
    for (const line of text.split('\n').filter((entry) => entry.includes('inputs.'))) {
      expect(line).toMatch(/^\s+[A-Z_]+: \$\{\{ inputs\.[a-z]+ \}\}$/);
    }
  });
});

describe('YouTube terim listeleri', () => {
  it.each(EAST)('%i: dosya var, ilk satır yorum, ilk terim ilin adı, tekrar ve çok genel terim yok', (plate) => {
    const path = `data-raw/youtube/${plate}-terimler.txt`;
    expect(existsSync(path)).toBe(true);
    const text = readFileSync(path, 'utf8');
    const name = provinceName(provinces, plate);
    expect(text.split('\n')[0]).toMatch(new RegExp(`^# ${name}: `));
    const terms = parseTerms(text);
    expect(terms[0]).toBe(name);
    const folded = terms.map(foldTr);
    expect(new Set(folded).size).toBe(folded.length);
    for (const term of folded) expect(TOO_GENERAL).not.toContain(term);
    expect(terms.length).toBeGreaterThanOrEqual(2);
  });
});
