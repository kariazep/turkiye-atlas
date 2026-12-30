// "Nasıl kullanılır" (#/yardim), "Sık sorulanlar" (#/sss) ve Ayarlar'daki YARDIM bölümü.
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import guide from '../../docs/KULLANIM.md?raw';
import { App } from '../App';
import { parseCoordinates } from '../lib/coordinates';
import { readGpx } from '../lib/import/gpx';
import { createMemoryAdapter } from '../lib/journal/storage';
import { parseHelpText } from '../lib/helpText';
import { PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { strings } from '../strings';
import stringsSource from '../strings.ts?raw';
import { FaqScreen } from './FaqScreen';
import { HelpScreen, HelpSections } from './HelpScreen';
import { SettingsScreen } from './SettingsScreen';

// Sorular ve yanıtlar, birebir.
const FAQ: [question: string, answer: string][] = [
  ['İnternet olmadan çalışır mı?', 'Evet. Atlasın tamamı, içindeki haritalar da telefondadır; yalnızca dışarı açılan bağlantılar İnternet ister: Google Haritalar, yol tarifi, “Başka harita uygulamasında aç”, kaynak ve kayıt bağlantıları, “Hata bildir” ve “Yeni sürüme bak”.'],
  ['Kayıtlarım nerede duruyor?', 'Yalnızca bu telefonda, uygulamanın kendi klasöründe. Hiçbir yere gönderilmez; Google yedeğine de girmez.'],
  ['Telefon değiştirirsem ne olur?', "Önce Ayarlar'dan yedek al ve dosyayı Drive'a ya da Dosyalar'a kaydet; yeni telefonda “Geri yükle” ile aç."],
  [
    'Tabloyu geri yükleyebilir miyim?',
    "Hayır. Tablo, harita noktaları ve PDF yedek değildir; uygulama tabloyu ve PDF'i geri okumaz. Harita noktaları dosyasından yalnızca noktalar alınabilir: kendi yerin olarak eklenir; ziyaret, puan ve not gelmez. Defterini, Ayarlar'daki “Yedek al” ile aldığın dosyadan ya da “Eski kopyalar” ekranındaki okunabilen bir kopyadan geri getirebilirsin. Eski kopyalar telefonda durur ve uygulamayı kaldırınca gider; yedeğin yerini tutmaz.",
  ],
  [
    'Paylaştığım kartta ne görünüyor?',
    'Gittiğin illerin haritası, sayıların ve damgaların. Yıl kartında yıl, gezi kartında gezinin adı da yazar. Gezide en çok altı il varsa haritada sığan il adları da görünür. Yer adı, not, puan ve konum yoktur; önizlemede ne görüyorsan o gider.',
  ],
  [
    'Gezi kitabına ne giriyor?',
    'O yılın ya da gezinin kayıtları, gün gün; puanların ve notların. Kiminle gittiğin yalnızca “Kiminle” anahtarını açarsan girer; “Notlarım”ı kapatırsan notların kitaba hiç girmez. Kendi yerinin konumu ve formuna yazdığın not girmez. Tarihi bilinmeyen ziyaret yalnızca gezisinin kitabındadır, yılın kitabında yoktur.',
  ],
  [
    "Google Haritalar'daki yerlerimi alabilir miyim?",
    "Hayır, topluca alınamaz. Uygulama yalnızca GPX dosyası açar; Google My Maps ise haritaları KML ve KMZ olarak verir, GPX vermez. Google'ın koordinatları topluca saklanmasın diye bu ikisi bilerek açılmaz. Yerlerini tek tek ekleyebilirsin: Google Haritalar'da yere uzun bas, çıkan koordinatı kopyala, “Kendi yerini ekle” formuna yapıştır. Bağlantı yapıştırırsan açılamaz.",
  ],
  ['Yanlışlıkla işaretledim, nasıl geri alırım?', 'Altta 6 saniye duran “Geri al”a dokun. Süre geçtiyse kayıt sayfasındaki DEFTER bölümünden ziyareti sil. İstediklerine yanlışlıkla eklediysen kaydın dairesine dokunup “İstekten çıkar”ı seç.'],
  [
    'Eski gezilerimi nasıl işaretlerim?',
    'Kaydın dairesine, sonra “Gittim”e dokun; açılan formda tarihi seç. Tarihi bilmiyorsan “Tarihini hatırlamıyorum”a dokun: ziyaret damgaya ve toplamlara sayılır, yıllara ve hedefe sayılmaz.',
  ],
  [
    'Damgam neden kayboldu?',
    'Damga saklanmaz, her seferinde defterinden hesaplanır. Eşiği yükselttiysen damga kalkabilir; eşiği eski sayısına döndürünce aynı tarihle geri gelir. O ilde bir ziyareti sildiysen de kalkabilir.',
  ],
  [
    'Eklediğim yer neden damgaya sayılmıyor?',
    "Damga yalnızca atlastaki yer ve lezzetlerle kazanılır. “Gittim” dediğin kendi yerin Defterim'deki sayılara, haritaya, yıl özetine ve gezilerine girer; damgaya ve ilin ilerlemesine girmez.",
  ],
  [
    'Konumum saklanıyor mu?',
    'Konumun saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır. O nokta ancak formda “Kaydet”e ya da içe alırken “ekle”ye basınca defterine yazılır ve yedeğe de girer.',
  ],
  [
    'Yarışmadaki doğru yanıt neye göre?',
    'Atlastaki kayıtlara göre: kayıt atlasta hangi ildeyse doğru yanıt odur, lezzetler tescilli olanlardan sorulur. Aynı lezzet başka illerde de bilinebilir.',
  ],
  ['Mesafeler neden yoldakinden kısa?', 'Mesafeler kuş uçuşudur. Yol için kayıt sayfasındaki “Yol tarifi”ni kullan.'],
  [
    'Haritada neden sokaklar ve yollar yok?',
    "Uygulamanın içinde sokak haritası yoktur; il ve ilçe sınırlarının çizimi ve üstünde kayıtlar vardır, bu yüzden internetsiz çalışır. Sokakları görmek için kayıt sayfasındaki “Haritalar'da aç” ya da “Başka harita uygulamasında aç”ı kullan.",
  ],
  [
    'Rotam yedeğe giriyor mu?',
    "Hayır. Rotam yalnızca bu telefonda durur; yedek almak ya da geri yüklemek onu değiştirmez, uygulamayı silersen gider. Bir gezinin rotası ise yedeğe girer: Rotam'daki “" + strings.tripRoute.move + "” durakları geziye geçirir.",
  ],
  [
    'Ziyaretim neden yanlış gezide?',
    'Ziyaret, tarihi hangi gezinin günlerine düşüyorsa o geziye girer; iki gezi çakışıyorsa geç başlayana. Kayıt sayfasında ziyarete dokunup “GEZİ” alanından başka bir gezi seçebilirsin. Ziyaretin tarihi bir geziye düşüyorsa “Hiçbiri” onu geziden çıkarır. Elle bağladığın ziyaretin tarihi hiçbir geziye düşmüyorsa “Geziye bağlı değil (tarihe göre)” seçeneğiyle ayırırsın.',
  ],
  [
    'Geziyi silersem kayıtlarım gider mi?',
    'Hayır. Gezinin adı, notu ve rotası silinir; ziyaretlerin puanları ve notlarıyla yerinde kalır. Listeyi silince de yalnızca liste ve varsa sıralaması gider.',
  ],
  [
    'Hedefim yedeğe giriyor mu?',
    'Evet, damga eşiğin de girer. Geri yükleyince ikisi de yedektekiyle değişir; eski sürümde alınmış yedekte hedef yoktur.',
  ],
  [
    'Yol üstü gerçek yolu mu gösteriyor?',
    'Hayır. Güzergâh il merkezlerini düz çizgiyle birleştirir; senin yolun başka illerden geçebilir. Geçmediğin ili çıkar, “İl ekle” ile geçtiğin ili ekle. Yolu ve süreyi Google Haritalar gösterir.',
  ],
  ['Bir bilgi yanlışsa ne yaparım?', 'Kayıt sayfasının altındaki “Hata bildir”e dokun; bildirim için GitHub hesabı gerekir.'],
  ['Koyu tema ve yazı boyu nereden değişir?', "Ayarlar'daki GÖRÜNÜM bölümünden."],
  [
    'Widget neden hemen değişmedi?',
    'Widget uygulamayı açınca hemen yenilenir. Uygulama kapalıyken yaklaşık üç saatte bir kendini yeniler; gün değişince yeni kaydın görünmesi bu yüzden birkaç saat sürebilir. Beklemek istemezsen uygulamayı aç.',
  ],
  [
    'Yeni sürümü nasıl kurarım?',
    "Ayarlar'ın sonundaki “Yeni sürüme bak” sürüm sayfasını tarayıcıda açar. Oradan yeni APK dosyasını indir ve “Güncelle”ye dokun; kayıtların yerinde kalır.",
  ],
  [
    'Telefonum güncellemeyi engellerse ne yapayım?',
    "Uygulamayı silme, kayıtların da silinir. Önce Ayarlar'dan yedek al, sonra çıkan uyarıyı ekran görüntüsüyle bildir. Nedeni Android'in yeni kurulum kuralı olabilir; Türkiye için gün açıklanmadı. Ayrıntısı kılavuzun “Kurma ve güncelleme” bölümünde.",
  ],
];

const textOf = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, '')
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
const tags = (markup: string, name: string) =>
  [...markup.matchAll(new RegExp(`<${name}( [^>]*)?>(.*?)</${name}>`, 'g'))].map((m) => ({ attributes: m[1] ?? '', text: textOf(m[2]) }));
// Ekranın başlık bölümünden sonraki gövdesi (alt gezinme hariç).
const bodyOf = (markup: string) => markup.slice(markup.indexOf('</header>') + '</header>'.length, markup.indexOf('</main>'));
const squeeze = (text: string) => text.replace(/\s+/g, '');

describe('“Nasıl kullanılır” ekranı', () => {
  const markup = renderToStaticMarkup(<HelpScreen />);
  const body = bodyOf(markup);

  it('tek h1; giriş paragrafı hemen altında; kılavuzun bölüm başlıkları h2', () => {
    expect(tags(markup, 'h1').map(({ text }) => text)).toEqual(['Nasıl kullanılır']);
    const intro = guide.split('\n').find((line) => line !== '' && !line.startsWith('#')) ?? '';
    expect(textOf(body.slice(0, body.indexOf('</p>')))).toBe(intro);
    expect(body.indexOf('</p>')).toBeLessThan(body.indexOf('<h2'));
    expect(tags(markup, 'h2').map(({ text }) => text)).toEqual(
      guide.split('\n').filter((line) => line.startsWith('## ')).map((line) => line.slice(3)),
    );
    expect(markup).not.toMatch(/<h[3-6]/);
  });

  it('gövdede bağlantı yok, tek düğme İçindekiler’indir; paragraf ve maddeler gövde yazısıdır', () => {
    expect(body).not.toMatch(/<a |<img|href=|https?:/);
    expect(tags(body, 'button').map(({ text }) => text)).toEqual(['İçindekiler']);
    for (const { attributes } of [...tags(body, 'p'), ...[...body.matchAll(/<li( [^>]*)>/g)].map((m) => ({ attributes: m[1] }))]) {
      expect(attributes).toContain('text-body');
    }
  });
});

describe('İçindekiler', () => {
  let unmount = () => {};
  afterEach(() => {
    unmount();
    unmount = () => {};
    vi.restoreAllMocks();
  });
  const titles = guide
    .split('\n')
    .filter((line) => line.startsWith('## ') && line !== '## İçindekiler')
    .map((line) => line.slice(3));
  const main = () => page.querySelector('main') as FakeNode;
  const nodes = (name: string) => main().descendants().filter((node) => node.nodeName === name);
  // Üst satırın geri ve arama düğmeleri sayılmaz.
  const buttons = () => nodes('BUTTON').filter((node) => node.textContent !== '');
  const toggle = () => buttons()[0];
  const tap = (node: FakeNode) => act(async () => void node.dispatch('click'));
  const show = () => {
    unmount = mount(<HelpScreen />, '#/yardim');
  };

  it('kapalı başlar: bölüm adları düğme olarak görünmez', () => {
    show();
    expect(buttons().map((node) => node.textContent)).toEqual(['İçindekiler']);
    expect(toggle().attributes.get('aria-expanded')).toBe('false');
    expect(toggle().attributes.has('aria-controls')).toBe(false);
    expect(nodes('H2')[0].childNodes).toEqual([toggle()]);
  });

  it('dokununca bölüm adları sırayla çıkar, en az 48 hedeflidir; yeniden dokununca kapanır', async () => {
    show();
    await tap(toggle());
    expect(toggle().attributes.get('aria-expanded')).toBe('true');
    const id = toggle().attributes.get('aria-controls');
    expect(nodes('DIV').filter((node) => node.attributes.get('id') === id)).toHaveLength(1);
    const entries = buttons().slice(1);
    expect(entries.map((node) => node.textContent)).toEqual(titles);
    for (const entry of entries) {
      expect(entry.attributes.get('class')).toMatch(/\bmin-h-touch(?!-)/);
    }
    await tap(toggle());
    expect(buttons().map((node) => node.textContent)).toEqual(['İçindekiler']);
  });

  it('bölüm adına dokununca o başlık odağı alır ve kaydırılır; adres değişmez, liste açık kalır', async () => {
    show();
    await tap(toggle());
    const scrolled: unknown[] = [];
    vi.spyOn(FakeNode.prototype, 'scrollIntoView').mockImplementation(function (this: FakeNode, ...options: unknown[]) {
      scrolled.push([this, ...options]);
    });
    for (const title of titles) {
      const heading = nodes('H2').find((node) => node.textContent === title) as FakeNode;
      scrolled.length = 0;
      await tap(buttons().find((node) => node.textContent === title) as FakeNode);
      expect(page.activeElement === heading, title).toBe(true);
      expect(scrolled).toEqual([[heading, { block: 'start' }]]);
      expect(heading.attributes.get('class')).toMatch(/(^| )scroll-mt-\[calc\(.*env\(safe-area-inset-top\)\)\]( |$)/);
    }
    expect(window.location.hash).toBe('#/yardim');
    expect(toggle().attributes.get('aria-expanded')).toBe('true');
  });

  it('geri dönüşte açık kurulur ve liste, kaydırma geri yüklenmeden çizilmiştir; yeni gidişte kapalıdır', async () => {
    const prefs = createPrefsController(createMemoryAdapter({ [PREFS_FILE]: '{"schemaVersion":1,"introSeen":true}' }));
    await prefs.load();
    unmount = mount(<App prefsController={prefs} />, '#/yardim');
    await act(async () => {});
    const labelled = (label: string) => page.descendants().find((node) => node.attributes.get('aria-label') === label) as FakeNode;
    const leave = () => tap(labelled(strings.search.title));
    await tap(toggle());
    await leave();
    const atScroll: number[] = [];
    vi.spyOn(window, 'scrollTo').mockImplementation(() => void atScroll.push(buttons().length));
    await tap(labelled('Geri'));
    expect(toggle().attributes.get('aria-expanded')).toBe('true');
    expect(atScroll).toEqual([titles.length + 1]);
    unmount();
    show();
    expect(toggle().attributes.get('aria-expanded')).toBe('false');
  });

  it('açıkken kılavuzun metninin tamamı, dosyadaki sırayla ekrandadır', async () => {
    show();
    await tap(toggle());
    const expected = guide
      .split('\n')
      .filter((line) => !line.startsWith('# '))
      .map((line) => line.replace(/^- \[(.*)\]\(#.*\)$/, '$1').replace(/^(## | *- )/, '').replace(/\*\*|`/g, ''))
      .join('\n');
    // İlk çocuk üst bölümdür (başlık).
    const body = main().childNodes.slice(1).map((node) => node.textContent).join('');
    expect(squeeze(body)).toBe(squeeze(expected));
  });
});

describe('kılavuz metninin çizimi', () => {
  const render = (text: string) => renderToStaticMarkup(<HelpSections sections={parseHelpText(text)} />).replace(/ class="[^"]*"/g, '');

  it('kalın strong olur, ters tırnak düz metindir, iç maddeler iç listedir', () => {
    expect(render('- **Kalın** ve `kod`\n  - a\n  - b\n- Son')).toBe(
      '<section><ul><li><strong>Kalın</strong> ve kod<ul><li>a</li><li>b</li></ul></li><li>Son</li></ul></section>',
    );
  });

  it('metin HTML olarak yorumlanmaz, kaçışlı yazılır', () => {
    expect(render('Bak: `<img src=x onerror=alert(1)>` & son')).toBe(
      '<section><p>Bak: &lt;img src=x onerror=alert(1)&gt; &amp; son</p></section>',
    );
  });
});

describe('“Sık sorulanlar” ekranı', () => {
  const markup = renderToStaticMarkup(<FaqScreen />);

  it('tek h1, sorular h2, yanıtlar gövde yazısı; metinler tablodakiyle aynıdır', () => {
    expect(tags(markup, 'h1').map(({ text }) => text)).toEqual(['Sık sorulanlar']);
    const questions = tags(markup, 'h2');
    const answers = tags(bodyOf(markup), 'p');
    expect(questions.map(({ text }, index) => [text, answers[index]?.text])).toEqual(FAQ);
    expect(answers).toHaveLength(FAQ.length);
    expect(questions.every(({ attributes }) => attributes.includes('text-item'))).toBe(true);
    expect(answers.every(({ attributes }) => attributes.includes('text-body'))).toBe(true);
    expect(textOf(bodyOf(markup))).toBe(FAQ.flat().join(''));
  });

  it('Google Haritalar yanıtı uygulamanın yaptığıyla aynıdır: KML açılmaz, koordinat forma yapıştırılır, bağlantı açılamaz', () => {
    const [question, answer] = FAQ.find(([text]) => text.startsWith('Google Haritalar')) as [string, string];
    expect([question.endsWith('?'), answer.startsWith('Hayır')]).toEqual([true, true]);
    // Yanıtın andığı düğme ve formun okudukları.
    expect(answer).toContain(`“${strings.ownPlace.add}”`);
    expect(readGpx(new TextEncoder().encode('<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document/></kml>'))).toEqual({ ok: false, error: 'not-gpx' });
    expect(parseCoordinates('38.445123, 39.312401').ok).toBe(true);
    expect(parseCoordinates('https://maps.app.goo.gl/uydurma')).toEqual({ ok: false, error: 'link' });
    // Kılavuz aynı nedeni ve aynı yolu verir.
    for (const claim of [/KML ve KMZ olarak verir, GPX vermez\./, /Google'ın koordinatları topluca saklanmasın diye/, /Google Haritalar'da yere uzun bas, çıkan koordinatı kopyala/]) {
      expect([answer, guide].map((text) => claim.test(text))).toEqual([true, true]);
    }
  });

  it('açılır kapanır değildir', () => {
    expect(bodyOf(markup)).not.toMatch(/<button|<details|aria-expanded|hidden/);
  });
});

describe('kılavuzun tek kopyası', () => {
  // Konum cümlesi bilerek ortaktır: uygulamada ve belgelerde birebir aynı yazar (privacyText.test.ts).
  const SHARED = 'tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır.';

  it('kılavuzun cümleleri strings.ts içinde yinelenmez; tek istisna konum cümlesidir', () => {
    const source = stringsSource.replaceAll("\\'", "'");
    const sentences = guide
      .replace(/\*\*|`/g, '')
      .split('\n')
      .filter((line) => !line.startsWith('#'))
      .flatMap((line) => line.split(/(?<=[.:;]) /))
      .filter((text) => text.length > 40);
    expect(sentences.length).toBeGreaterThan(0);
    expect([...new Set(sentences.filter((text) => source.includes(text)))]).toEqual([SHARED]);
  });
});

describe('gezinme ve Ayarlar', () => {
  let unmount = () => {};
  afterEach(() => {
    unmount();
    unmount = () => {};
    vi.restoreAllMocks();
  });

  async function open(hash: string, file = '{"schemaVersion":1,"introSeen":true}') {
    const memory = createMemoryAdapter({ [PREFS_FILE]: file });
    const prefs = createPrefsController(memory);
    await prefs.load();
    unmount = mount(<App prefsController={prefs} />, hash);
    await act(async () => {});
    return { memory, prefs };
  }
  const main = () => page.querySelector('main') as FakeNode;
  const title = () => page.querySelector('h1')?.textContent;
  const nodes = (name: string, root: FakeNode = page) => root.descendants().filter((node) => node.nodeName === name);
  const byText = (name: string, text: string) => nodes(name, main()).find((node) => node.textContent === text) as FakeNode;
  const tap = (node: FakeNode) => act(async () => void node.dispatch('click'));
  const labelled = (label: string) => page.descendants().filter((node) => node.attributes.get('aria-label') === label);

  it.each([
    ['#/yardim', 'Nasıl kullanılır'],
    ['#/sss', 'Sık sorulanlar'],
  ])('%s: ekranı açar; sekme etkin değil, dişli yok; geri düğmesi Ayarlar\'a döner', async (hash, heading) => {
    await open(hash);
    expect(title()).toBe(heading);
    const nav = page.querySelector('nav') as FakeNode;
    expect(nodes('A', nav)).toHaveLength(4);
    expect(nav.descendants().some((node) => node.attributes.has('aria-current'))).toBe(false);
    expect(labelled('Ayarlar')).toHaveLength(0);
    const [back] = labelled('Geri');
    await tap(back);
    expect(title()).toBe('Ayarlar');
  });

  it("Ayarlar'daki iki bağlantı doğru ekrana gider; bağlantılar en az 48, düğme de en az 48 hedeflidir", async () => {
    await open('#/ayarlar');
    for (const [text, hash] of [['Nasıl kullanılır', '#/yardim'], ['Sık sorulanlar', '#/sss']]) {
      const link = byText('A', text);
      expect(link.attributes.get('href')).toBe(hash);
      expect(link.attributes.get('class')).toMatch(/\bmin-h-touch(?!-)/);
      expect(link.attributes.get('class')).toMatch(/\btext-accent\b/);
      await tap(link);
      expect(title()).toBe(text);
      unmount();
      await open('#/ayarlar');
    }
    expect(byText('BUTTON', 'Tanıtımı göster').attributes.get('class')).toMatch(/\bmin-h-touch(-min)?\b/);
  });

  it('YARDIM, GÖRÜNÜM ile KAYNAKLAR arasındadır; içindekiler tasarımdaki sıradadır', () => {
    const markup = renderToStaticMarkup(<SettingsScreen />);
    const labels = [...markup.matchAll(/>(YEDEK|GÖRÜNÜM|YARDIM|Nasıl kullanılır|Sık sorulanlar|Tanıtımı göster|KAYNAKLAR|Yenilikler|SÜRÜM)</g)].map((m) => m[1]);
    expect(labels).toEqual(['YEDEK', 'GÖRÜNÜM', 'YARDIM', 'Nasıl kullanılır', 'Sık sorulanlar', 'Tanıtımı göster', 'KAYNAKLAR', 'Yenilikler', 'SÜRÜM']);
  });

  it('“Tanıtımı göster” tanıtımı ilk adımdan açar; "görüldü" kaydı değişmez', async () => {
    const { memory, prefs } = await open('#/ayarlar');
    const markIntroSeen = vi.spyOn(prefs, 'markIntroSeen');
    const before = [prefs.getState(), memory.files.get(PREFS_FILE)];
    expect(page.querySelector('dialog')).toBeNull();
    await tap(byText('BUTTON', 'Tanıtımı göster'));
    const dialog = page.querySelector('dialog') as FakeNode;
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2')?.textContent).toBe('81 il cebinde');
    expect(markIntroSeen).not.toHaveBeenCalled();
    expect([prefs.getState(), memory.files.get(PREFS_FILE)]).toEqual(before);
  });
});
