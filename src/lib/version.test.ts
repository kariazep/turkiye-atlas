import { describe, expect, it } from 'vitest';
import { strings } from '../strings';
import { STALE_AFTER_DAYS, buildAge, resolveVersion } from './version';

describe('buildAge', () => {
  const BUILT = '2026-01-01';

  it('eşiğin altında yalnızca derleme tarihini verir (aynı gün ve 89. gün)', () => {
    expect(buildAge(BUILT, BUILT)).toEqual({ kind: 'date', date: BUILT });
    expect(buildAge(BUILT, '2026-03-31')).toEqual({ kind: 'date', date: BUILT });
  });

  it('tam eşikte ve üstünde gün sayısıyla eski sayar', () => {
    expect(STALE_AFTER_DAYS).toBe(90);
    expect(buildAge(BUILT, '2026-04-01')).toEqual({ kind: 'stale', days: 90 });
    expect(buildAge(BUILT, '2027-01-01')).toEqual({ kind: 'stale', days: 365 });
  });

  // Yaz saati geçişi (mart sonu) ve artık gün takvim farkını bozmaz.
  it('takvim günü farkını sayar: yaz saati ve artık yıl gün kaydırmaz', () => {
    expect(buildAge('2026-03-28', '2026-06-26')).toEqual({ kind: 'stale', days: 90 });
    expect(buildAge('2028-01-01', '2028-03-31')).toEqual({ kind: 'stale', days: 90 });
  });

  it('baştaki ve sondaki boşlukları atarak tarihi kabul eder', () => {
    expect(buildAge(` ${BUILT}\n`, BUILT)).toEqual({ kind: 'date', date: BUILT });
  });

  it('yaş eksiyse (telefonun saati geri) satır yok', () => {
    expect(buildAge(BUILT, '2025-12-31')).toEqual({ kind: 'hidden' });
  });

  it('tarih yoksa, boşsa ya da geçerli bir YYYY-AA-GG değilse satır yok', () => {
    for (const raw of [undefined, '', '   ', 'yerel', '01.01.2026', '2026-1-1', '2026-02-30', '2026-13-01', '2026-01-01T00:00:00Z']) {
      expect(buildAge(raw, '2026-12-28'), String(raw)).toEqual({ kind: 'hidden' });
    }
  });
});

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
