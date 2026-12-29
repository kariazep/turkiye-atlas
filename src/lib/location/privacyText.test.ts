// Uygulamadaki ve belgelerdeki konum cümleleri: konumun hiçbir zaman saklanmadığını ya da yalnızca Yakınımda'da istendiğini
// söyleyen cümle yoktur. Kendi yerin noktası saklandığı için doğru cümle tektir ve her yerde aynıdır.
import { describe, expect, it } from 'vitest';
import contributing from '../../../CONTRIBUTING.md?raw';
import content from '../../../docs/ICERIK.md?raw';
import guide from '../../../docs/KULLANIM.md?raw';
import notice from '../../../NOTICE.md?raw';
import readme from '../../../README.md?raw';
import releases from '../../data/releases.json?raw';
import { strings } from '../../strings';
import stringsSource from '../../strings.ts?raw';

const EXCEPTION = 'Konumun saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır.';

// Noktanın ne zaman yazıldığı: form ve içe alma birlikte anılır.
const WHEN_STORED = 'formda “Kaydet”e ya da içe alırken “ekle”ye basınca';

const LOCATION = /konum|bulunduğun (?:yer|nokta)/i;
const NEVER_STORED = /sakla(?:n)?m(?:az|ıyor)|kayded(?:il)?m(?:ez|iyor)|kaydetme(?:z|yiz)|tutulm(?:az|uyor)|depolanm(?:az|ıyor)|kalıcı değil/i;
const ONLY_NEARBY = /yalnızca Yakınımda|Yakınımda(?:'da)? (?:dışında|yalnızca)/i;

// Satır satır; bir cümlenin öznesi önceki cümlede kalabilir ("Konumun … kullanılır. Kaydedilmez."), bu yüzden ikisine
// birlikte bakılır. Doğru cümle önce çıkarılır.
function absoluteClaims(text: string): string[] {
  return text.split('\n').flatMap((line) => {
    const sentences = line.replaceAll(EXCEPTION, '').split(/(?<=[.!?;])\s+/);
    return sentences.filter((sentence, index) => {
      const context = `${sentences[index - 1] ?? ''} ${sentence}`;
      return LOCATION.test(context) && (NEVER_STORED.test(sentence) || ONLY_NEARBY.test(sentence));
    });
  });
}

// Gönderenin kim olduğunu söylemeyen edilgen söz: uygulama göndermez, ama konumu Google Play hizmetleri hesaplar.
const PASSIVE_SEND = /gönderil(?:m|em)/i;

// absoluteClaims gibi: konumdan söz eden bir cümlede ya da onun ardından gelende. Defter kayıtlarının cümlesi konum
// anmadığı için takılmaz.
function passiveSendClaims(text: string): string[] {
  return text.split('\n').flatMap((line) => {
    const sentences = line.split(/(?<=[.!?;])\s+/);
    return sentences.filter((sentence, index) => LOCATION.test(`${sentences[index - 1] ?? ''} ${sentence}`) && PASSIVE_SEND.test(sentence));
  });
}

// Kod yorumları kullanıcı metni değildir.
const withoutComments = (code: string) =>
  code
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n');

const TEXTS: Readonly<Record<string, string>> = {
  'src/strings.ts': withoutComments(stringsSource),
  'src/data/releases.json': releases,
  'docs/KULLANIM.md': guide,
  'docs/ICERIK.md': content,
  'README.md': readme,
  'CONTRIBUTING.md': contributing,
  'NOTICE.md': notice,
};

describe('konum cümleleri', () => {
  it.each(Object.keys(TEXTS))('%s: konumun hiç saklanmadığını ya da yalnızca Yakınımda için istendiğini söylemez', (name) => {
    expect(TEXTS[name].length).toBeGreaterThan(100);
    expect(absoluteClaims(TEXTS[name])).toEqual([]);
  });

  it('istisna cümlesi izin metninde, sık sorulanlarda ve kılavuzun iki bölümünde birebir yazar', () => {
    expect(strings.nearby.prompt.body).toContain(EXCEPTION);
    expect(strings.faq.items.filter(({ answer }) => answer.includes(EXCEPTION)).map(({ question }) => question)).toEqual(['Konumum saklanıyor mu?']);
    const sections = guide.split('\n## ').filter((section) => section.includes(EXCEPTION));
    expect(sections.map((section) => section.split('\n')[0])).toEqual(['Yakınımda ve konum izni', 'Uygulamanın saklamadıkları']);
  });

  it('noktanın ne zaman yazıldığını söyleyen üç yerde de içe alma anılır; yalnızca formu anan cümle kalmaz', () => {
    expect(strings.faq.items.filter(({ answer }) => answer.includes(WHEN_STORED)).map(({ question }) => question)).toEqual(['Konumum saklanıyor mu?']);
    const lines = guide.split('\n').filter((line) => line.includes(WHEN_STORED));
    expect(lines.map((line) => guide.slice(0, guide.indexOf(line)).split('\n## ').at(-1)?.split('\n')[0])).toEqual(['Kendi yerin', 'Yakınımda ve konum izni']);
    expect(lines[0]).toContain('**Nokta ne zaman saklanır**');
    for (const [name, text] of Object.entries(TEXTS)) {
      expect(text, name).not.toMatch(/senin yazdığın noktadır|(?:yalnızca|ancak|nokta|formda) “Kaydet”e basınca/i);
    }
  });

  it('Kaynaklar ekranındaki Google Play cümlesi: göndermeyen uygulamadır; konum için genel bir "gönderilmez" sözü yoktur', () => {
    const { playServices } = strings.sources;
    expect(playServices).toContain('Uygulama konumu hiçbir sunucuya göndermez;');
    expect(playServices).toContain('Google ile veri alışverişi yapabilir.');
    expect(playServices).toContain('çoğunlukla');
    expect(TEXTS['src/strings.ts']).not.toMatch(/konum(?:u)? hiçbir sunucuya gönderilm/i);
  });

  it('izin metni göndermeyenin uygulama olduğunu ve konumu Google Play hizmetlerinin hesapladığını söyler', () => {
    const { body } = strings.nearby.prompt;
    expect(body).toContain('Uygulama, konumunu hiçbir yere göndermez');
    expect(body).toContain('Google Play hizmetleri');
    // Play hizmetleri kullanılamazsa Android'in kendi konum servisi hesaplar: kesin söz yazılmaz.
    expect(body).toContain('çoğunlukla');
  });

  it('src/strings.ts: konum için öznesiz "gönderilmez" kalmadı; defter kayıtlarının cümlesi takılmaz', () => {
    expect(passiveSendClaims(TEXTS['src/strings.ts'])).toEqual([]);
    for (const text of [
      'Konumun yalnızca uygulama açıkken kullanılır. Hiçbir yere gönderilmez.',
      'Konum hiçbir sunucuya gönderilmez.',
      'Bulunduğun yer gönderilmiyor.',
    ]) {
      expect(passiveSendClaims(text), text).toHaveLength(1);
    }
    for (const text of [
      'Yalnızca bu telefonda, uygulamanın kendi klasöründe. Hiçbir yere gönderilmez; Google yedeğine de girmez.',
      'Uygulama, konumunu hiçbir yere göndermez; konumu telefonun kendisi hesaplar, çoğunlukla Google Play hizmetleriyle.',
    ]) {
      expect(passiveSendClaims(text), text).toEqual([]);
    }
  });

  it('kendi yerin formundaki açıklama noktanın yazıldığını söyler', () => {
    const { point } = strings.ownPlace;
    expect(point.storage).toMatch(/defterine yazılır; yedeğe de girer/);
    expect(absoluteClaims([point.storage, point.permission, point.denied].join('\n'))).toEqual([]);
  });

  it('tarama eskiyen cümleleri yakalar, doğru cümleyi ve başka şeylerin saklanmadığını söyleyeni geçirir', () => {
    for (const text of [
      'Konumun saklanmaz, yalnızca uygulama açıkken bellekte durur.',
      'Konumun yalnızca uygulama açıkken kullanılır. Kaydedilmez, hiçbir yere gönderilmez.',
      'Konumu yalnızca Yakınımda ister; Rotam orada alınmış konumu kullanır.',
      'Uygulama konumunu saklamaz.',
      `${EXCEPTION} Konumun hiçbir zaman kaydedilmez.`,
      // İçe almadan önceki hâli.
      'Konumun saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın noktadır.',
    ]) {
      expect(absoluteClaims(text), text).toHaveLength(1);
    }
    for (const text of [EXCEPTION, 'Damga saklanmaz, defterinden hesaplanır.', 'Konum uygulama açıkken bellekte durur, kapanınca gider.']) {
      expect(absoluteClaims(text), text).toEqual([]);
    }
  });
});
