import { describe, expect, it } from 'vitest';
import { strings } from '../strings';
import { resolveVersion } from './version';

describe('resolveVersion', () => {
  it('verilen sürümü döndürür', () => {
    expect(resolveVersion('0.1.4')).toBe('0.1.4');
  });

  it('baştaki ve sondaki boşlukları atar', () => {
    expect(resolveVersion(' 0.1.4 ')).toBe('0.1.4');
  });

  it('sürüm yoksa ya da boşsa yerel adını döndürür', () => {
    expect(resolveVersion(undefined)).toBe(strings.app.localVersion);
    expect(resolveVersion('')).toBe(strings.app.localVersion);
    expect(strings.app.localVersion).toBe('yerel');
  });
});

describe('versionLabel', () => {
  it('sürüm etiketini yazar', () => {
    expect(strings.app.versionLabel('0.1.4')).toBe('Sürüm 0.1.4');
  });
});
