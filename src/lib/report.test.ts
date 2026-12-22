import { describe, expect, it } from 'vitest';
import { buildIssueUrl } from './report';

const kale = { id: '23-harput-kalesi', name: 'Harput Kalesi' };

describe('buildIssueUrl', () => {
  it('başlık ve gövde tasarımdaki biçimde; adreste başka parametre yok', () => {
    const url = buildIssueUrl('Elazığ', kale);
    expect(url.startsWith('https://github.com/kariazep/turkiye-atlas/issues/new?')).toBe(true);
    const params = new URL(url).searchParams;
    expect([...params.keys()]).toEqual(['title', 'body']);
    expect(params.get('title')).toBe('Kayıt: Harput Kalesi (23-harput-kalesi)');
    expect(params.get('body')).toBe('İl: Elazığ\nKayıt: Harput Kalesi\nSorun:\nKaynak:');
  });

  it('Türkçe harf, boşluk ve satır sonu birebir kodlanır', () => {
    expect(buildIssueUrl('Elazığ', kale)).toBe(
      'https://github.com/kariazep/turkiye-atlas/issues/new' +
        '?title=Kay%C4%B1t%3A%20Harput%20Kalesi%20(23-harput-kalesi)' +
        '&body=%C4%B0l%3A%20Elaz%C4%B1%C4%9F%0AKay%C4%B1t%3A%20Harput%20Kalesi%0ASorun%3A%0AKaynak%3A',
    );
  });

  it("&, #, + ve ' adresi bölmez", () => {
    const name = "Amca'nın Yeri & Co #1 + 2";
    const url = new URL(buildIssueUrl('Elazığ', { id: '23-amca', name }));
    expect(url.hash).toBe('');
    expect([...url.searchParams.keys()]).toEqual(['title', 'body']);
    expect(url.searchParams.get('title')).toBe(`Kayıt: ${name} (23-amca)`);
  });

  it('kaydın adı ve kimliği dışındaki alanlar adrese girmez', () => {
    const record = { ...kale, lat: 38.70343, lon: 39.25764, note: 'gizli not', hook: 'kanca' };
    expect(buildIssueUrl('Elazığ', record)).toBe(buildIssueUrl('Elazığ', kale));
  });
});
