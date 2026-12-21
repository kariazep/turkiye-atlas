import { describe, expect, it } from 'vitest';
import {
  FatalApiError,
  MULTI_FORMAT,
  NOTE,
  buildCombinedPayload,
  buildProvinceOutput,
  buildYoutubeSummary,
  scanChannels,
  splitProvinces,
} from './batch.mjs';

const video = (id, title, publishedAt = '2025-01-01T00:00:00Z', description = '') => ({
  snippet: { title, description, publishedAt },
  contentDetails: { videoId: id, videoPublishedAt: publishedAt },
});

// Sahte API istemcisi: kanal başına yükleme listesi sayfaları; her çağrıyı kaydeder.
function fakeClient(channelPages, { missing = [], failOn = {} } = {}) {
  const calls = [];
  const call = async (path, params) => {
    calls.push({ path, params: { ...params } });
    if (path === 'channels') {
      const handle = params.forHandle;
      if (failOn[handle]) throw failOn[handle];
      if (missing.includes(handle)) return { items: [] };
      return {
        items: [{ id: `UC-${handle}`, snippet: { title: `Başlık ${handle}` }, contentDetails: { relatedPlaylists: { uploads: `UU-${handle}` } } }],
      };
    }
    if (path === 'playlistItems') {
      const handle = params.playlistId.slice(3);
      const pages = channelPages[handle];
      const index = params.pageToken ? Number(params.pageToken) : 0;
      const page = { items: pages[index] };
      if (index + 1 < pages.length) page.nextPageToken = String(index + 1);
      return page;
    }
    throw new Error(`beklenmeyen yol: ${path}`);
  };
  const count = (path) => calls.filter((entry) => entry.path === path).length;
  return { call, calls, count };
}

const CHANNELS = [
  { name: 'Gezi', handle: '@gezi' },
  { name: 'Lezzet', handle: '@lezzet' },
];

const PAGES = {
  '@gezi': [
    [video('g1', 'Malatya kayısısı', '2024-05-01T00:00:00Z'), video('g2', "Tunceli'de Munzur", '2025-03-01T00:00:00Z')],
    [video('g3', 'Bingöl yüzen adalar'), video('g4', 'İstanbul sokak lezzetleri')],
  ],
  '@lezzet': [
    [video('l1', 'Malatyalı usta ile kebap', '2023-01-01T00:00:00Z'), video('l2', 'Vanilyalı dondurma')],
    [video('l3', 'Elazığ ve Malatya arası', '2025-06-01T00:00:00Z')],
  ],
};

const PROVINCES = [
  { plate: 44, terms: ['Malatya'] },
  { plate: 62, terms: ['Tunceli', 'Munzur'] },
  { plate: 12, terms: ['Bingöl'] },
];

const quiet = () => {};

describe('scanChannels', () => {
  it('her kanalı il sayısından bağımsız olarak BİR KEZ çeker', async () => {
    const client = fakeClient(PAGES);
    await scanChannels({ channels: CHANNELS, provinces: PROVINCES, call: client.call, maxVideos: 3000, log: quiet });
    // 2 kanal: 2 channels.list, kanal başına 2 sayfa: 4 playlistItems.list.
    expect(client.count('channels')).toBe(2);
    expect(client.count('playlistItems')).toBe(4);
    expect(client.calls).toHaveLength(6);
  });

  it('çağrı sayısı tek ilde ve 13 ilde aynıdır', async () => {
    const one = fakeClient(PAGES);
    await scanChannels({ channels: CHANNELS, provinces: [PROVINCES[0]], call: one.call, maxVideos: 3000, log: quiet });
    const many = fakeClient(PAGES);
    const thirteen = [4, 12, 13, 24, 25, 30, 36, 44, 49, 62, 65, 75, 76].map((plate) => ({ plate, terms: ['Malatya'] }));
    await scanChannels({ channels: CHANNELS, provinces: thirteen, call: many.call, maxVideos: 3000, log: quiet });
    expect(many.calls).toHaveLength(one.calls.length);
  });

  it('her videoyu her ilin terimleriyle ayrı süzer', async () => {
    const client = fakeClient(PAGES);
    const byPlate = await scanChannels({ channels: CHANNELS, provinces: PROVINCES, call: client.call, maxVideos: 3000, log: quiet });
    const ids = (plate) => byPlate.get(plate).map((channel) => channel.matched.map((entry) => entry.videoId));
    // Yeniden eskiye sıralı; "Vanilyalı" hiçbir ile girmez.
    expect(ids(44)).toEqual([['g1'], ['l3', 'l1']]);
    expect(ids(62)).toEqual([['g2'], []]);
    expect(ids(12)).toEqual([['g3'], []]);
    expect(byPlate.get(62)[0].matched[0].matchedTerms).toEqual(['Tunceli', 'Munzur']);
  });

  it('taranan sayısı ve kanal bilgisi her ilde aynıdır', async () => {
    const client = fakeClient(PAGES);
    const byPlate = await scanChannels({ channels: CHANNELS, provinces: PROVINCES, call: client.call, maxVideos: 3000, log: quiet });
    for (const plate of [44, 62, 12]) {
      expect(byPlate.get(plate).map((channel) => [channel.channelId, channel.scanned, channel.capped])).toEqual([
        ['UC-@gezi', 4, false],
        ['UC-@lezzet', 3, false],
      ]);
    }
  });

  it('üst sınıra ulaşınca durur ve bunu işaretler', async () => {
    const client = fakeClient(PAGES);
    const byPlate = await scanChannels({
      channels: [CHANNELS[0]],
      provinces: PROVINCES,
      call: client.call,
      maxVideos: 2,
      pageSize: 2,
      log: quiet,
    });
    expect(client.count('playlistItems')).toBe(1);
    expect(byPlate.get(44)[0]).toMatchObject({ scanned: 2, capped: true });
  });

  it('bulunamayan kanalı her ilde hata olarak yazar ve sürer', async () => {
    const client = fakeClient(PAGES, { missing: ['@gezi'] });
    const byPlate = await scanChannels({ channels: CHANNELS, provinces: PROVINCES, call: client.call, maxVideos: 3000, log: quiet });
    for (const plate of [44, 62, 12]) {
      expect(byPlate.get(plate)[0]).toMatchObject({ name: 'Gezi', error: 'kanal bulunamadı', scanned: 0 });
      expect(byPlate.get(plate)[1].error).toBeUndefined();
    }
  });

  it('kanal bazında API hatası o kanala yazılır; ileti temizlenir', async () => {
    const error = Object.assign(new Error('HTTP 404 gizli-123'), { reason: 'playlistNotFound', reasons: ['playlistNotFound'] });
    const client = fakeClient(PAGES, { failOn: { '@gezi': error } });
    const byPlate = await scanChannels({
      channels: CHANNELS,
      provinces: PROVINCES,
      call: client.call,
      maxVideos: 3000,
      cleanMessage: (text) => text.replace('gizli-123', '***'),
      log: quiet,
    });
    expect(byPlate.get(44)[0].error).toBe('HTTP 404 ***');
    expect(byPlate.get(44)[1].matched).toHaveLength(2);
  });

  it('bütün çağrıları etkileyen hata (kota) taramayı durdurur', async () => {
    const error = Object.assign(new Error('HTTP 403 quotaExceeded'), { reason: 'quotaExceeded', reasons: ['quotaExceeded'] });
    const client = fakeClient(PAGES, { failOn: { '@gezi': error } });
    await expect(
      scanChannels({ channels: CHANNELS, provinces: PROVINCES, call: client.call, maxVideos: 3000, log: quiet }),
    ).rejects.toThrow(FatalApiError);
    expect(client.count('channels')).toBe(1);
  });

  it('günlüğe tek ilde bugünkü satırı, çok ilde il başına sayıları yazar', async () => {
    const single = [];
    await scanChannels({
      channels: CHANNELS,
      provinces: [PROVINCES[0]],
      call: fakeClient(PAGES).call,
      maxVideos: 3000,
      log: (line) => single.push(line),
    });
    expect(single).toEqual(['Gezi: taranan 4, eşleşen 1', 'Lezzet: taranan 3, eşleşen 2']);
    const multi = [];
    await scanChannels({ channels: CHANNELS, provinces: PROVINCES, call: fakeClient(PAGES).call, maxVideos: 3000, log: (line) => multi.push(line) });
    expect(multi[0]).toBe('Gezi: taranan 4, eşleşen 44:1 62:1 12:1');
  });
});

describe('il çıktısı ve birleşik veri', () => {
  async function outputsFor(provinces) {
    const byPlate = await scanChannels({ channels: CHANNELS, provinces, call: fakeClient(PAGES).call, maxVideos: 3000, log: quiet });
    return provinces.map((province) =>
      buildProvinceOutput({ plate: province.plate, terms: province.terms, channelResults: byPlate.get(province.plate), fetchedOn: '2026-12-14' }),
    );
  }

  it('il çıktısı tek il çıktısının biçimindedir', async () => {
    const [output] = await outputsFor([PROVINCES[0]]);
    expect(Object.keys(output)).toEqual(['note', 'fetchedOn', 'plate', 'terms', 'totals', 'channels']);
    expect(output).toMatchObject({
      note: NOTE,
      fetchedOn: '2026-12-14',
      plate: 44,
      terms: ['Malatya'],
      totals: { channels: 2, scanned: 7, matched: 3, failedChannels: 0 },
    });
  });

  it('çok illi çalışmadaki bir ilin çıktısı, o ilin tek başına çıktısıyla aynıdır', async () => {
    const [alone] = await outputsFor([PROVINCES[1]]);
    const together = await outputsFor(PROVINCES);
    expect(together[1]).toEqual(alone);
  });

  it('birleşik veri illeri ve kota sayılarını taşır; illere geri ayrılır', async () => {
    const outputs = await outputsFor(PROVINCES);
    const apiCalls = { channels: 2, playlistItems: 4, requests: 6, units: 6 };
    const combined = buildCombinedPayload({ outputs, fetchedOn: '2026-12-14', apiCalls });
    expect(combined).toMatchObject({ format: MULTI_FORMAT, plates: [44, 62, 12], apiCalls });
    expect(splitProvinces(combined)).toEqual(outputs.map((output) => ({ plate: output.plate, data: output })));
  });
});

describe('splitProvinces', () => {
  it('tek il verisini kendi plakasıyla döndürür', () => {
    const single = { plate: 23, channels: [] };
    expect(splitProvinces(single)).toEqual([{ plate: 23, data: single }]);
  });

  it('tanınmayan, boş ya da bozuk birleşik veriyi reddeder', () => {
    expect(() => splitProvinces({ foo: 1 })).toThrow(/tanınmadı/);
    expect(() => splitProvinces(null)).toThrow(/tanınmadı/);
    expect(() => splitProvinces({ format: MULTI_FORMAT, provinces: [] })).toThrow(/boş/);
    expect(() => splitProvinces({ format: MULTI_FORMAT, provinces: [{ plate: 0 }] })).toThrow(/plakası geçersiz/);
    expect(() => splitProvinces({ format: MULTI_FORMAT, provinces: [{ plate: 4 }, { plate: 4 }] })).toThrow(/iki kez/);
  });
});

describe('buildYoutubeSummary', () => {
  it('il başına sayıları, kanal başına taranan sayısını ve kotayı yazar; başlık ya da açıklama yazmaz', async () => {
    const byPlate = await scanChannels({
      channels: CHANNELS,
      provinces: PROVINCES,
      call: fakeClient(PAGES, { missing: ['@lezzet'] }).call,
      maxVideos: 3000,
      log: quiet,
    });
    const outputs = PROVINCES.map((province) =>
      buildProvinceOutput({ plate: province.plate, terms: province.terms, channelResults: byPlate.get(province.plate), fetchedOn: '2026-12-14' }),
    );
    const combined = buildCombinedPayload({
      outputs,
      fetchedOn: '2026-12-14',
      apiCalls: { channels: 2, playlistItems: 2, requests: 4, units: 4 },
    });
    const names = { 44: 'Malatya', 62: 'Tunceli', 12: 'Bingöl' };
    const summary = buildYoutubeSummary(combined, (plate) => names[plate]);
    expect(summary).toContain('| 44 Malatya | 1 | 1 |');
    expect(summary).toContain('| 62 Tunceli | 1 | 1 |');
    expect(summary).toContain('- Gezi: taranan 4');
    expect(summary).toContain('- Lezzet: hata — kanal bulunamadı');
    expect(summary).toContain('Kota: channels.list 2, playlistItems.list 2 çağrı; HTTP isteği 4 (yaklaşık 4 birim');
    expect(summary).not.toContain('kayısı');
    expect(summary).not.toContain('Munzur');
  });
});
