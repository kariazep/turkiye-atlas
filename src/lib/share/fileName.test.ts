// Paylaşılan dosyanın adı: yalnızca küçük ASCII harf, rakam ve tire; uzantı sonda.
import { describe, expect, it } from 'vitest';
import { isShareFileName, shareFileName, slug } from './fileName';

describe('slug', () => {
  it('Türkçe adı ASCII, küçük harf ve tireye çevirir', () => {
    expect(slug('Karadeniz 2026', 'gezi')).toBe('karadeniz-2026');
    expect(slug('İğde Çiçeği / Şırnak', 'gezi')).toBe('igde-cicegi-sirnak');
    expect(slug('IĞDIR ÖĞÜT ÜZÜM', 'gezi')).toBe('igdir-ogut-uzum');
    expect(slug("Ali'nin   listesi!", 'liste')).toBe('alinin-listesi');
  });

  it('yalnızca simge, boşluk ya da başka alfabe olan ad yedek ada düşer', () => {
    for (const name of ['', '   ', '!!!', '---', '🏔️🌊', 'Москва', '東京', '../..', '/']) {
      expect(slug(name, 'gezi'), name).toBe('gezi');
      expect(slug(name, 'liste'), name).toBe('liste');
    }
  });

  it('en çok 40 harftir ve sonunda tire kalmaz', () => {
    expect(slug('a'.repeat(60), 'gezi')).toBe('a'.repeat(40));
    expect(slug(`${'a'.repeat(40)} b`, 'gezi')).toBe('a'.repeat(40));
    // 40. harf tireye denk gelir.
    expect(slug(`${'a'.repeat(39)} bcd`, 'gezi')).toBe('a'.repeat(39));
    expect(slug(`${'a'.repeat(38)} bcd`, 'gezi')).toBe(`${'a'.repeat(38)}-b`);
  });

  it('klasörden çıkaracak hiçbir harf bırakmaz', () => {
    for (const name of ['../../files/defter', '..\\..\\defter', 'a/b/c', '%2e%2e%2fdefter', 'x\u0000y', '.gizli']) {
      expect(slug(name, 'gezi'), name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
    expect(slug('../../files/defter', 'gezi')).toBe('files-defter');
  });
});

describe('shareFileName', () => {
  it('uygulamanın adıyla başlar, uzantıyla biter', () => {
    expect(shareFileName('haritam-2026-12-23', 'png')).toBe('turkiye-atlasi-haritam-2026-12-23.png');
    expect(shareFileName(slug('Karadeniz 2026', 'gezi'), 'gpx')).toBe('turkiye-atlasi-karadeniz-2026.gpx');
    expect(isShareFileName(shareFileName(slug('../..', 'liste'), 'csv'))).toBe(true);
  });
});

describe('isShareFileName', () => {
  it('klasör, üst klasör, çok nokta, büyük harf ve uzantısız ad geçmez', () => {
    for (const name of [
      '',
      '.png',
      'kart',
      'kart.',
      '../kart.png',
      'a/kart.png',
      '..',
      'kart.tar.gz',
      'Kart.png',
      'çiçek.png',
      'kart 1.png',
      'kart.png\n',
    ]) {
      expect(isShareFileName(name), JSON.stringify(name)).toBe(false);
    }
    expect(isShareFileName('turkiye-atlasi-2026.png')).toBe(true);
  });
});
