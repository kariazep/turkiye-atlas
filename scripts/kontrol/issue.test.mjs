import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getSourceRegistry } from '../../src/data/sources.ts';
import { readAtlasDir } from '../lib/atlas-dir.ts';
import { MAX_BODY_LENGTH, MAX_ROWS, issueBody, issueComment, issueTitle, plainText, runSummary, stateInput, tickedMarks } from './issue.mjs';
import { collectAddresses } from './links.mjs';
import { atlasRecords } from './records.ts';
import { buildResult } from './result.mjs';
import { linkFinding, osmFinding, sampleResult, shelfFinding } from './sampleResult.testHelper.mjs';
import { CLOSED_TAGS } from './osm.mjs';
import { findStateLine, readStateLine, shortKey, writeStateLine } from './state.mjs';

// Bir bölümün satırları (başlıktan sonraki başlığa kadar), boş satırlar olmadan.
function section(text, title) {
  const lines = text.split('\n');
  const start = lines.indexOf(`### ${title}`);
  expect(start).toBeGreaterThan(-1);
  const end = lines.findIndex((line, index) => index > start && /^(### |---)/.test(line));
  return lines.slice(start + 1, end === -1 ? undefined : end).filter((line) => line !== '');
}
const OSM = "OpenStreetMap'te değişen kayıtlar";
const LINKS = 'Açılmayan kaynak adresleri';
const SHELF = 'Raf ömrü dolan kayıtlar';
const mark = ({ key }) => `<!-- kontrol:${shortKey(key)} -->`;

describe('konunun gövdesi', () => {
  it('sayı satırı, dört bölüm, kapanış cümlesi ve en sonda durum satırı', () => {
    const findings = [
      osmFinding(),
      osmFinding({ reason: 'missing', record: 'mekan:23-ornek-lokantasi', name: 'Örnek Lokantası', osm: 'node/7' }),
      linkFinding(),
      osmFinding({ reason: 'renamed', status: 'fixed' }),
      osmFinding({ reason: 'moved', meters: 350, status: 'ongoing', record: 'yer:23-ornek-kale', name: 'Örnek Kale' }),
    ];
    const result = sampleResult({ findings });
    const body = issueBody(result);
    const stateLine = writeStateLine(result.state.next);
    expect(issueTitle(result)).toBe('Aylık kontrol: Şubat 2027');
    expect(body.split('\n')[0]).toBe('**Bu ay yeni 3 bulgu · düzelen 1 · geçen aydan süren 1**');
    expect(body.match(/^### .*$/gm)).toEqual([`### ${OSM}`, `### ${LINKS}`, `### ${SHELF}`, '### Elle bakılacak']);
    expect(section(body, OSM)).toEqual([
      "871 kayıttan 3'ü",
      `- [ ] **[Örnek Müzesi](https://www.openstreetmap.org/way/123)** · Elazığ · \`yeni\` ${mark(findings[0])}  `,
      '  kullanım dışı etiketi var (disused): kullanım dışı olabilir, denetlenmedi',
      `- [ ] **[Örnek Lokantası](https://www.openstreetmap.org/node/7)** · Elazığ · \`yeni\` ${mark(findings[1])}  `,
      '  Öğe silinmiş ya da başka öğeyle birleşmiş, denetlenmedi',
      `- [ ] **[Örnek Kale](https://www.openstreetmap.org/way/123)** · Elazığ · \`geçen aydan süren\` ${mark(findings[4])}  `,
      '  Haritadaki yeri 350 metre kaymış, denetlenmedi',
      `- **[Örnek Müzesi](https://www.openstreetmap.org/way/123)** · Elazığ · \`düzeldi\` ${mark(findings[3])}  `,
      '  Bu ay görülmedi; önceki bulgu: haritadaki adı değişmişti',
    ]);
    expect(section(body, LINKS)).toEqual([
      "286 adresten 1'i",
      `- [ ] **[Örnek Gazetesi](https://gazete.example/)** · \`yeni\` ${mark(findings[2])}  `,
      '  İki aydır “sayfa yok” (404) yanıtı',
      '11 adrese bu ay ulaşılamadı; engel ya da geçici kesinti olabilir, bulgu sayılmaz.',
    ]);
    expect(section(body, SHELF)).toEqual(['yok', 'İlk dolacaklar: 95 mekân, Haziran 2027.']);
    expect(section(body, 'Elle bakılacak')).toEqual([
      '- [ ] **[Yeni coğrafi işaret tescilleri](https://ci.turkpatent.gov.tr/)**  ',
      '  TÜRKPATENT sayfası açılır; betik bu siteyi okumaz',
    ]);
    expect(body.endsWith(
      `\n\nBulgular betiğin çıktısıdır, denetlenmedi. Kaydı insan düzeltir. Baktığın satırın kutusunu işaretlersen bir daha listelenmez.\n\n${stateLine}\n`,
    )).toBe(true);
  });

  it('bakılan bulgular yalnızca sayılır', () => {
    const result = sampleResult({ totals: { new: 0, ongoing: 0, fixed: 0, checked: 4 } });
    expect(issueBody(result)).toMatch(/^\*\*Bu ay yeni 0 bulgu · düzelen 0 · geçen aydan süren 0 · baktıkların 4\*\*\n/);
    expect(section(issueBody(result), OSM)).toEqual(['yok']);
  });

  it.each([
    [osmFinding({ reason: 'renamed' }), 'Haritadaki adı değişmiş, denetlenmedi'],
    [osmFinding({ reason: 'moved', meters: 12400 }), 'Haritadaki yeri 12.400 metre kaymış, denetlenmedi'],
    [linkFinding({ code: 410 }), 'İki aydır “sayfa yok” (410) yanıtı'],
    [linkFinding({ code: 'ENOTFOUND' }), 'İki aydır sunucu bulunamıyor'],
    [linkFinding({ code: null, status: 'fixed' }), 'Bu ay görülmedi; önceki bulgu: adres açılmıyordu'],
    [osmFinding({ reason: 'missing', status: 'fixed' }), 'Bu ay görülmedi; önceki bulgu: öğe haritada yoktu'],
    [osmFinding({ tag: 'razed', status: 'fixed' }), 'Bu ay görülmedi; önceki bulgu: kullanım dışı etiketi vardı (razed)'],
    [osmFinding({ reason: 'moved', meters: 350, status: 'fixed' }), 'Bu ay görülmedi; önceki bulgu: haritadaki yeri 350 metre kaymıştı'],
  ])('bulgunun cümlesi (%#)', (finding, sentence) => {
    expect(issueBody(sampleResult({ findings: [finding] })).split('\n')).toContain(`  ${sentence}`);
  });

  it('bütün adreslere ulaşıldıysa ulaşılamayan satırı yoktur', () => {
    const links = { counts: { addresses: 286, hosts: 250, ok: 286, gone: 0, unreachable: 0, refusedHosts: 0 } };
    expect(section(issueBody(sampleResult({ checks: { links } })), LINKS)).toEqual(['yok']);
  });

  it('yargı sözcüğü yazmaz', () => {
    const findings = [
      ...CLOSED_TAGS.map((tag) => osmFinding({ tag })),
      ...['missing', 'renamed'].map((reason) => osmFinding({ reason })),
      osmFinding({ reason: 'moved', meters: 201 }),
      linkFinding(),
      shelfFinding(),
    ];
    const text = [issueBody(sampleResult({ findings })), runSummary(sampleResult({ findings }), 'deneme')].join('\n');
    expect(text).not.toMatch(/kapan(dı|mış)|kapalı|yıkıl|kırık|bozuk|yanlış/i);
  });

  it('raf ömrü il başına tek satırdır; en çok beş ad yazar', () => {
    const many = shelfFinding({ recordCount: 9, names: ['A', 'B', 'C', 'D', 'E'] });
    const other = shelfFinding({ key: 'shelf|stale|mekan:44-c', plate: 44, province: 'Malatya', recordCount: 1, names: ['Yol Lokantası'], status: 'ongoing' });
    expect(section(issueBody(sampleResult({ findings: [other, many] })), SHELF)).toEqual([
      "2.096 kayıttan 10'u",
      `- [ ] **Elazığ: 9 kayıt** · \`yeni\` ${mark(many)}  `,
      '  A, B, C, D, E ve 4 kayıt daha',
      `- [ ] **Malatya: 1 kayıt** · \`geçen aydan süren\` ${mark(other)}  `,
      '  Yol Lokantası',
    ]);
  });

  it('ilk dolacaklar türleriyle yazılır; dolacak kayıt yoksa satır yoktur', () => {
    const next = { month: '2027-12', count: 20, byType: { yer: 14, lezzet: 3, mekan: 2, alinir: 1 } };
    const shelf = { counts: { records: 2096, stale: 0 }, next };
    expect(section(issueBody(sampleResult({ checks: { shelf } })), SHELF)).toEqual([
      'yok',
      'İlk dolacaklar: 14 yer, 3 lezzet, 2 mekân, 1 ne alınır kaydı, Aralık 2027.',
    ]);
    expect(section(issueBody(sampleResult({ checks: { shelf: { ...shelf, next: null } } })), SHELF)).toEqual(['yok']);
  });

  it('okunamayan denetim “bu ay okunamadı” der, eski bulguları aynı notla durur', () => {
    const osm = osmFinding({ status: 'ongoing', since: '2027-01', unread: true });
    const link = linkFinding({ status: 'ongoing', since: '2027-01', unread: true });
    const unread = { status: 'unread', reason: 'time-limit', answered: false };
    const body = issueBody(sampleResult({ findings: [osm, link], checks: { osm: unread, links: { ...unread, counts: { addresses: 286, hosts: 250 } } } }));
    expect(section(body, OSM).slice(0, 2)).toEqual([
      'bu ay okunamadı',
      `- [ ] **[Örnek Müzesi](https://www.openstreetmap.org/way/123)** · Elazığ · \`geçen aydan süren\` \`bu ay okunamadı\` ${mark(osm)}  `,
    ]);
    expect(section(body, LINKS)).toEqual([
      'bu ay okunamadı',
      `- [ ] **[Örnek Gazetesi](https://gazete.example/)** · \`geçen aydan süren\` \`bu ay okunamadı\` ${mark(link)}  `,
      '  İki aydır “sayfa yok” (404) yanıtı',
    ]);
  });

  it('kayıt atlastan ya da adres kütükten çıktıysa elde kalan yazılır', () => {
    const osm = osmFinding({ name: '23-eski-kayit', province: null, plate: null, osm: null, status: 'fixed' });
    const link = linkFinding({ sources: [], status: 'fixed', code: null });
    const body = issueBody(sampleResult({ findings: [osm, link] }));
    expect(section(body, OSM)[1]).toBe(`- **23-eski-kayit** · \`düzeldi\` ${mark(osm)}  `);
    expect(section(body, LINKS)[1]).toBe(`- **[https:\u200B//gazete.example/](https://gazete.example/)** · \`düzeldi\` ${mark(link)}  `);
  });

  it('aynı adresi paylaşan kaynakların en çok beşi yazılır', () => {
    const finding = linkFinding({ sources: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] });
    expect(section(issueBody(sampleResult({ findings: [finding] })), LINKS)[1]).toContain('**[A, B, C, D, E](https://gazete.example/)** ve 2 kaynak daha · ');
  });

  it.each([
    [1, "871 kayıttan 1'i"],
    [2, "871 kayıttan 2'si"],
    [6, "871 kayıttan 6'sı"],
    [10, "871 kayıttan 10'u"],
    [100, "871 kayıttan 100'ü"],
    [1240, "871 kayıttan 1.240'ı"],
    [2000, "871 kayıttan 2.000'i"],
  ])('%i kaydın eki', (count, text) => {
    const findings = Array.from({ length: count }, (_, index) => osmFinding({ record: `yer:23-kayit-${index}` }));
    expect(section(issueBody(sampleResult({ findings })), OSM)[0]).toBe(text);
  });

  it('elle bakılacak sayfa kaynak kütüğündeki adrestir', () => {
    expect([...getSourceRegistry().values()].map(({ url }) => url)).toContain('https://ci.turkpatent.gov.tr/');
  });

  it.each([
    ['etiket', osmFinding({ tag: 'evil' })],
    ['etiket', osmFinding({ tag: null })],
    ['öğe', osmFinding({ osm: 'way/1) [x](https://kotu.example/' })],
    ['metre', osmFinding({ reason: 'moved', meters: '350 @biri' })],
    ['yanıt kodu', linkFinding({ code: 'metin' })],
  ])('tanınmayan %s yazılmaz, hata verir (%#)', (field, finding) => {
    expect(() => issueBody(sampleResult({ findings: [finding] }))).toThrow(`Sonuç dosyası: ${field} tanınmıyor`);
  });
});

describe('gövdenin sınırı', () => {
  it(`bölüm başına en çok ${MAX_ROWS} satır; kalanı sayıyla`, () => {
    // 34 bulgu, 33 kayıt: son iki bulgu aynı kaydındır.
    const osm = Array.from({ length: 33 }, (_, index) => osmFinding({ record: `yer:23-kayit-${index}` }));
    osm.push(osmFinding({ record: 'yer:23-kayit-32', reason: 'renamed' }));
    const links = Array.from({ length: 31 }, (_, index) => linkFinding({ url: `https://a${index}.example/` }));
    const shelf = Array.from({ length: 32 }, (_, index) => shelfFinding({ key: `shelf|stale|mekan:${index + 1}-a`, plate: index + 1, recordCount: 3 }));
    const body = issueBody(sampleResult({ findings: [...osm, ...links, ...shelf] }));
    for (const [title, rest] of [[OSM, 've 3 kayıt daha'], [LINKS, 've 1 adres daha'], [SHELF, 've 6 kayıt daha']]) {
      const lines = section(body, title);
      expect(lines.filter((line) => line.startsWith('- ['))).toHaveLength(MAX_ROWS);
      expect(lines).toContain(rest);
    }
  });

  it('sığmayan listede yeni bulgular öndedir', () => {
    const old = Array.from({ length: 30 }, (_, index) => osmFinding({ record: `yer:1-kayit-${index}`, status: 'ongoing' }));
    const fresh = osmFinding({ record: 'yer:81-kayit', name: 'Yeni Bulgu' });
    expect(section(issueBody(sampleResult({ findings: [...old, fresh] })), OSM)[1]).toContain('Yeni Bulgu');
  });

  // Gerçek atlas, kütük ve kimlikler.
  const records = atlasRecords(readAtlasDir('src/data/atlas'));
  const addresses = collectAddresses([...getSourceRegistry().values()], records);
  const candidates = JSON.parse(readFileSync('data-raw/kimlik/osm-adaylari.json', 'utf8')).records;
  const sites = new Map(addresses.map(({ url }) => [url, { outcome: 'gone', code: 'ENOTFOUND' }]));
  const build = (today, stateLine) =>
    buildResult({
      today,
      records,
      candidates,
      addresses,
      osm: {
        status: 'read',
        reason: null,
        answered: true,
        counts: { records: candidates.length, elements: 869, missingElements: 0 },
        findings: candidates.map(({ key }) => ({ record: key, reason: 'closed', tag: 'demolished' })),
      },
      links: { status: 'read', reason: null, answered: true, outcomes: sites },
      stateLine,
      marks: [],
    });

  it('bütün adaylar ve raf ömürleri bulgu, bütün adresler bekleyenken sığar; durum satırı bütündür', () => {
    const result = build('2027-07-03', null);
    expect(result.findings.length + result.checks.shelf.counts.stale).toBeGreaterThan(960);
    expect(result.pending).toHaveLength(addresses.length);
    const body = issueBody(result);
    expect(body.length).toBeLessThanOrEqual(MAX_BODY_LENGTH);
    expect(section(body, OSM).filter((line) => line.startsWith('- ['))).toHaveLength(MAX_ROWS);
    expect(readStateLine(findStateLine(body))).toEqual({ state: result.state.next, reset: null });
  });

  it('atlasın tamamı, bütün adaylar ve bütün adresler aynı anda bulguysa da sığar', () => {
    const first = build('2030-01-03', null);
    const result = build('2030-02-03', writeStateLine(first.state.next));
    expect(result.state.next.findings).toHaveLength(candidates.length + addresses.length + records.length);
    const body = issueBody(result);
    expect(body.length).toBeLessThanOrEqual(MAX_BODY_LENGTH);
    expect(readStateLine(findStateLine(body))).toEqual({ state: result.state.next, reset: null });
  });

  // Sıkışmayan uzun adresler: durum satırı kayıt sayısıyla ayarlanır.
  const heavyState = (count) => {
    const host = (index) => ['a', 'b', 'c', 'd'].map((letter) => shortKey(`${letter}${index}`)).join('');
    const gone = Array.from({ length: count }, (_, index) => ({ url: `https://${host(index)}.example/`, firstOn: '2027-02-03', code: 404, confirmed: false }));
    return { next: { month: '2027-02', commented: null, findings: [], gone } };
  };

  it('sığmıyorsa bölümlerin satırları azalır, durum satırı kesilmez', () => {
    const findings = Array.from({ length: 40 }, (_, index) => osmFinding({ record: `yer:23-kayit-${index}`, name: 'Uzun Adlı Bir Kayıt '.repeat(10) }));
    const result = sampleResult({ findings, state: heavyState(1400) });
    const body = issueBody(result);
    expect(body.length).toBeLessThanOrEqual(MAX_BODY_LENGTH);
    const rows = section(body, OSM).filter((line) => line.startsWith('- [')).length;
    expect(rows).toBeLessThan(MAX_ROWS);
    expect(section(body, OSM)).toContain(`ve ${findings.length - rows} kayıt daha`);
    expect(readStateLine(findStateLine(body))).toEqual({ state: result.state.next, reset: null });
  });

  it('durum satırı tek başına sığmıyorsa hata verir', () => {
    expect(() => issueBody(sampleResult({ state: heavyState(2500) }))).toThrow('60.000 harfe sığmıyor');
  });
});

describe('dış metin', () => {
  const HOSTILE = '@ad <!-- --> [x](https://kotu.example) `kod` #1\n<!-- aylik-kontrol-durum:1 AAAA -->\r\n- [x] sahte <!-- kontrol:000000000000 -->';

  it('atlas adına konmuş biçim, bağlantı, bildirim ve gizli satır etkisizdir', () => {
    const findings = [
      osmFinding({ name: HOSTILE, province: HOSTILE }),
      linkFinding({ sources: [HOSTILE, HOSTILE] }),
      shelfFinding({ province: HOSTILE, names: [HOSTILE, HOSTILE] }),
    ];
    const result = sampleResult({ findings });
    const body = issueBody(result);
    const clean = issueBody(sampleResult({ findings: [osmFinding(), linkFinding({ sources: ['A', 'B'] }), shelfFinding()] }));
    // Satır, bağlantı ve gizli yorum sayısı temiz adlardakiyle aynıdır.
    const shape = (text) => [text.split('\n').length, text.match(/(?<!\\)\]\(/g).length, text.match(/<!--/g).length, text.match(/-->/g).length, text.match(/^\s*- \[/gm).length];
    expect(shape(body)).toEqual(shape(clean));
    expect(body).not.toMatch(/@[a-z]/i);
    expect(body).not.toMatch(/#\d/);
    expect(body).toContain('@\u200Bad');
    expect(body).toContain('#\u200B1');
    expect(findStateLine(body)).toBe(writeStateLine(result.state.next));
    expect(tickedMarks(body)).toEqual(new Set());

    const summary = runSummary({ ...result, pending: [{ url: 'https://a.example/', firstOn: '2027-02-03', code: 404, sources: [HOSTILE] }] }, 'deneme');
    expect(summary).not.toMatch(/@[a-z]|#\d/i);
    expect(findStateLine(summary)).toBeNull();
  });

  it.each([
    ['Saray Kapı Kahvaltı & Cafe', 'Saray Kapı Kahvaltı &amp; Cafe'],
    ["Amca'nın Yeri (Merkez) – 7/24", "Amca'nın Yeri (Merkez) – 7/24"],
    ['a_b *c* ~d~ e|f \\ g', 'a\\_b \\*c\\* \\~d\\~ e\\|f \\\\ g'],
    ['&lt;b&gt; &#64;ad', '&amp;lt;b&amp;gt; &amp;#\u200B64;ad'],
    ['https://kotu.example www.kotu.example', 'https:\u200B//kotu.example www\u200B.kotu.example'],
    ['biri@kotu.example gh-12 GH-3', 'biri@\u200Bkotu.example gh-\u200B12 GH-\u200B3'],
    ['  satır\u2028sonu\t\u0000 burada ', 'satır sonu burada'],
    ['ters\u202Eyazı @\u200Bad', 'tersyazı @\u200Bad'],
    ['1. Murat', '1\\. Murat'],
    ['12) Murat', '12\\) Murat'],
    ['- madde', '\\- madde'],
    ['=== çizgi', '\\=== çizgi'],
    ['24 Saat Gazetesi', '24 Saat Gazetesi'],
  ])('%j düz metindir', (name, text) => {
    expect(plainText(name)).toBe(text);
  });

  it.each([
    'javascript:alert(1)',
    'https://a.example/x) [y](https://kotu.example',
    'https://a.example/ boşluk',
    'https://a.example/<b>',
    'https://a.example/"x"',
    'https://a.example/\\x',
    'https://a.example/\u202Ex',
  ])('%j bağlantı olmaz, düz metin yazılır', (url) => {
    const row = section(issueBody(sampleResult({ findings: [linkFinding({ url })] })), LINKS)[1];
    expect(row).toContain(`**Örnek Gazetesi (${plainText(url)})** · `);
    expect(row).not.toMatch(/(?<!\\)\]\(/);
  });

  it('adresteki & bağlantıda bozulmaz', () => {
    const row = section(issueBody(sampleResult({ findings: [linkFinding({ url: 'https://a.example/?a=1&copy;=2' })] })), LINKS)[1];
    expect(row).toContain('(https://a.example/?a=1&amp;copy;=2)');
  });
});

describe('işaretli kutular', () => {
  const findings = [osmFinding(), linkFinding(), shelfFinding()];
  const [osm, link, shelf] = findings.map(({ key }) => shortKey(key));
  const body = issueBody(sampleResult({ findings }));
  const tick = (text, short) => text.replace(new RegExp(`^- \\[ \\](.*kontrol:${short} -->)`, 'm'), '- [x]$1');

  it('işaretli satırın görünmez özeti okunur, işaretsiz satır okunmaz', () => {
    expect(tickedMarks(body)).toEqual(new Set());
    expect(tickedMarks(tick(body, link))).toEqual(new Set([link]));
    expect(tickedMarks(tick(tick(body, osm), shelf).replaceAll('\n', '\r\n').replace('[x]', '[X]'))).toEqual(new Set([osm, shelf]));
  });

  it('satırın metni elle değişse de özet okunur; özet silindiyse kutu yok sayılır', () => {
    const changed = tick(body, osm).replace('Örnek Müzesi', 'başka bir ad');
    expect(tickedMarks(changed)).toEqual(new Set([osm]));
    expect(tickedMarks(changed.replace(`<!-- kontrol:${osm} -->`, ''))).toEqual(new Set());
  });

  it('elle bakılacak satırın kutusu okunmaz ve boş yazılır', () => {
    const manual = body.replace('- [ ] **[Yeni coğrafi', '- [x] **[Yeni coğrafi');
    expect(manual).not.toBe(body);
    expect(tickedMarks(manual)).toEqual(new Set());
    expect(issueBody(sampleResult({ findings }), new Set([osm, link, shelf]))).toContain('- [ ] **[Yeni coğrafi');
  });

  it('verilen işaretler yeni gövdede de işaretlidir', () => {
    const next = issueBody(sampleResult({ findings }), new Set([link, '000000000000']));
    expect(tickedMarks(next)).toEqual(new Set([link]));
  });

  it('denetimlerin girdisi: durum satırı ve işaretler; konu yoksa boş', () => {
    const stateLine = findStateLine(body);
    expect(stateInput(tick(body, osm))).toEqual({ state: stateLine, checked: [osm] });
    expect(stateInput(null)).toEqual({ state: null, checked: [] });
    expect(stateInput('elle silinmiş gövde')).toEqual({ state: null, checked: [] });
  });
});

describe('ayın yorumu', () => {
  it('tek satırdır', () => {
    const totals = { new: 3, ongoing: 2, fixed: 1, checked: 4 };
    expect(issueComment(sampleResult({ totals }))).toBe('Şubat 2027: yeni 3, düzelen 1, süren 2.');
  });

  it('bozuk ay yazılmaz', () => {
    expect(() => issueComment(sampleResult({ month: '2027-13 @biri' }))).toThrow('ay tanınmıyor');
  });
});

describe('özet sayfası', () => {
  const findings = [osmFinding(), linkFinding()];
  const pending = [
    { url: 'https://a.example/', firstOn: '2027-02-03', month: '2027-02', code: 404, sources: ['A Gazetesi'], recordCount: 2 },
    { url: 'https://b.example/', firstOn: '2027-01-03', month: '2027-01', code: 'ENOTFOUND', sources: ['B', 'C'], recordCount: 1 },
  ];

  it('gövdenin okunan bölümünü aynen, ardından bekleyen adresleri ve sayıları yazar; durum satırı yoktur', () => {
    const result = sampleResult({ findings, pending });
    const summary = runSummary(result, 'deneme');
    const body = issueBody(result);
    const visible = body.slice(0, body.indexOf(findStateLine(body))).trimEnd();
    expect(summary).toContain(visible);
    expect(findStateLine(summary)).toBeNull();
    expect(summary.split('\n')[0]).toBe('## Aylık kontrol: Şubat 2027 (deneme)');
    expect(summary).toContain('\nDeneme: konuya dokunulmadı. ');
    expect(section(summary, 'Bekleyen adresler').slice(1)).toEqual([
      '- [A Gazetesi](https://a.example/) · “sayfa yok” (404) yanıtı, ilk kez 03.02.2027',
      '- [B, C](https://b.example/) · sunucu bulunamadı, ilk kez 03.01.2027',
    ]);
    expect(section(summary, 'Çalışmanın sayıları')).toEqual([
      '- OpenStreetMap: 871 kayıt için 869 öğe soruldu; yanıtta olmayan 1.',
      '- Kaynak adresleri: 250 sitede 286 adres; açılan 274, “sayfa yok” diyen ya da sunucusu bulunamayan 1, ulaşılamayan 11. İsteği reddeden site 8.',
      '- Raf ömrü: 2.096 kayıt; süresi dolan 0.',
    ]);
  });

  it('yaz kipinde deneme cümlesi yoktur; bekleyen adres yoksa “yok” yazar', () => {
    const summary = runSummary(sampleResult({ findings }), 'yaz');
    expect(summary).not.toMatch(/deneme/i);
    expect(section(summary, 'Bekleyen adresler')).toEqual(['yok']);
  });

  it.each([
    [null, null],
    ['missing', 'Önceki durum bulunamadı, kontrol sıfırdan başladı: bütün bulgular yeni sayıldı.'],
    ['broken', 'Konudaki durum satırı okunamadı, kontrol sıfırdan başladı: bütün bulgular yeni sayıldı.'],
  ])('sıfırdan başlayan durumu söyler (%s)', (reset, note) => {
    const summary = runSummary(sampleResult({ state: { reset } }), 'yaz');
    if (note === null) expect(summary).not.toContain('sıfırdan');
    else expect(summary.split('\n')).toContain(note);
  });

  it.each([
    ['osm', 'time-limit', '- OpenStreetMap: okunamadı, süre doldu.'],
    ['osm', 'request-failed', '- OpenStreetMap: okunamadı, sunucu yanıt vermedi.'],
    ['osm', 'partial', '- OpenStreetMap: okunamadı, yanıt yarım geldi.'],
    ['osm', 'too-many-missing', "- OpenStreetMap: okunamadı, öğelerin yüzde 10'undan çoğu yanıtta yoktu."],
    ['links', 'time-limit', '- Kaynak adresleri: okunamadı, süre doldu.'],
    ['links', 'no-response', '- Kaynak adresleri: okunamadı, hiçbir adres yanıt vermedi.'],
  ])('okunamayan denetimin nedenini yazar (%s, %s)', (check, reason, line) => {
    const summary = runSummary(sampleResult({ checks: { [check]: { status: 'unread', reason, counts: { records: 871, elements: 869, missingElements: null, addresses: 286, hosts: 250 } } } }), 'deneme');
    expect(section(summary, 'Çalışmanın sayıları')).toContain(line);
  });
});
