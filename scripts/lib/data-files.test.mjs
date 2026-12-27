// Veri çeken ve denetleyen iş akışlarının denetimi: push tetiklemesi yok (K-025), takvim yalnızca aylık kontroldedir.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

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
