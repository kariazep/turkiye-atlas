import { describe, expect, it } from 'vitest';
import { atlasFilesByPath } from './atlas';
import rawSources from './sources.json';
import { getSourceRegistry, parseSources } from './sources';

const entry = { name: 'Örnek Kaynak', class: 1, url: 'https://ornek.example/' };
const registryOf = (...sources: unknown[]) => ({ schemaVersion: 1, sources });
const withUrl = (url: unknown) => () => parseSources(registryOf({ ...entry, url }));

describe('kaynak kütüğü verisi', () => {
  // Kaynak adı taşıyan bütün bölümler; "Ne alınır" (buys) isteğe bağlıdır.
  const files = Object.values(atlasFilesByPath);
  const usedNames = new Set(
    files.flatMap((file) =>
      [...file.places, ...file.foods, ...file.venues, ...(file.buys ?? [])].flatMap((record) => record.sources),
    ),
  );
  const names = rawSources.sources.map((source) => source.name);

  it('81 il dosyasındaki her kaynak adı kütükte tam bir kez bulunur', () => {
    expect(files).toHaveLength(81);
    expect([...usedNames].filter((name) => names.filter((other) => other === name).length !== 1)).toEqual([]);
  });

  it('kütükte kayıtlarda geçmeyen ad yoktur', () => {
    expect(names.filter((name) => !usedNames.has(name))).toEqual([]);
  });

  it('dosyanın tamamı kurallara uyar: sınıf, https adresi, izleme parametresi ve kısaltılmış bağlantı', () => {
    expect(parseSources(rawSources)).toEqual(rawSources.sources);
  });
});

describe('getSourceRegistry', () => {
  it('adla aranır ve bir kez kurulur', () => {
    const registry = getSourceRegistry();
    expect(registry.size).toBe(rawSources.sources.length);
    expect(registry.get('OpenStreetMap')).toMatchObject({ name: 'OpenStreetMap', class: 2 });
    expect(getSourceRegistry()).toBe(registry);
  });
});

describe('parseSources', () => {
  it('geçerli kaydı döndürür; adres isteğe bağlıdır', () => {
    const withoutUrl = { name: 'Yerel bilgi', class: 3 };
    expect(parseSources(registryOf(entry, withoutUrl))).toEqual([entry, withoutUrl]);
  });

  it.each([[null], [[]], ['metin']])('kök nesne değilse hata verir: %j', (data) => {
    expect(() => parseSources(data)).toThrow('Kaynak kütüğü bir nesne olmalı');
  });

  it('şema sürümü 1 değilse hata verir', () => {
    expect(() => parseSources({ schemaVersion: 2, sources: [] })).toThrow('şema sürümü 1 olmalı');
    expect(() => parseSources({ sources: [] })).toThrow('şema sürümü 1 olmalı');
  });

  it('sources dizi değilse hata verir', () => {
    expect(() => parseSources({ schemaVersion: 1, sources: {} })).toThrow('sources bir dizi olmalı');
  });

  it('tanınmayan alanı reddeder', () => {
    expect(() => parseSources({ ...registryOf(entry), note: 'x' })).toThrow('tanınmayan alan "note"');
    expect(() => parseSources(registryOf({ ...entry, link: 'x' }))).toThrow('tanınmayan alan "link"');
  });

  it('kayıt nesne değilse hata verir', () => {
    expect(() => parseSources(registryOf(null))).toThrow('sources[0] bir nesne olmalı');
  });

  it.each([undefined, 5, '', '  '])('boş ya da metin olmayan adı reddeder: %j', (name) => {
    expect(() => parseSources(registryOf({ ...entry, name }))).toThrow('sources[0]: ad boş olmayan bir metin olmalı');
  });

  it('yinelenen adı reddeder', () => {
    expect(() => parseSources(registryOf(entry, { ...entry, class: 2 }))).toThrow(
      'sources[1] (Örnek Kaynak): ad yineleniyor',
    );
  });

  it.each([undefined, 0, 4, 1.5, '1'])('1, 2 ya da 3 olmayan sınıfı reddeder: %j', (value) => {
    expect(() => parseSources(registryOf({ ...entry, class: value }))).toThrow('sınıf 1, 2 ya da 3 olmalı');
  });

  it.each([null, '', 'http://ornek.example/', 'ornek.example', 'https://', 'https://ornek.example/a b'])(
    'https:// ile başlayan geçerli bir adres değilse reddeder: %j',
    (url) => {
      expect(withUrl(url)).toThrow('https:// ile başlayan geçerli bir adres olmalı');
    },
  );

  it.each(['?utm_source=x', '?a=1&utm_medium=y', '?UTM_Campaign=x', '?fbclid=1', '?gclid=1', '?ref=home', '#utm_source=x'])(
    'izleme parametresini reddeder: %s',
    (query) => {
      expect(withUrl(`https://ornek.example/${query}`)).toThrow('izleme parametresi');
    },
  );

  it('izleme parametresine benzeyen ama olmayan adresleri kabul eder', () => {
    expect(withUrl('https://ornek.example/ref=1?href=a&sayfa=2')).not.toThrow();
  });

  it.each(['bit.ly', 't.co', 'goo.gl', 'maps.app.goo.gl', 'tinyurl.com', 'ow.ly', 'is.gd', 'buff.ly', 'www.bit.ly'])(
    'kısaltılmış bağlantıyı reddeder: %s',
    (host) => {
      expect(withUrl(`https://${host}/abc`)).toThrow('kısaltılmış bağlantı');
    },
  );

  it('adı kısaltma alan adıyla biten başka siteyi kabul eder', () => {
    expect(withUrl('https://www.budget.co/')).not.toThrow();
  });
});
