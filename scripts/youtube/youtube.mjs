// YouTube verisi için saf yardımcılar: Türkçe katlama, terim eşleme, yanıt ayrıştırma, kanal listesi denetimi
// ve gizli anahtarı metinden silme. Ağa çıkmaz; fetch-youtube.mjs ve youtube-client.mjs kullanır.

// Türkçe ve şapkalı harfler düz ASCII karşılıklarına çevrilir (büyük-küçük ayrımı sonra kaldırılır).
const FOLD_MAP = {
  İ: 'i',
  I: 'i',
  ı: 'i',
  Ç: 'c',
  ç: 'c',
  Ğ: 'g',
  ğ: 'g',
  Ö: 'o',
  ö: 'o',
  Ş: 's',
  ş: 's',
  Ü: 'u',
  ü: 'u',
  Â: 'a',
  â: 'a',
  Î: 'i',
  î: 'i',
  Û: 'u',
  û: 'u',
};

// Eşleme için metni katlar: düz ASCII küçük harf; harf ve rakam dışındaki her dizi tek boşluk olur.
export function foldTr(text) {
  const mapped = String(text ?? '')
    .normalize('NFC')
    .replace(/[İIıÇçĞğÖöŞşÜüÂâÎîÛû]/g, (char) => FOLD_MAP[char]);
  return (
    mapped
      .toLowerCase()
      // Kalan aksanlı harflerin (é, à gibi) işaretleri atılır.
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  );
}

// Terim dosyasını ayrıştırır: boş satırlar ve # ile başlayan açıklamalar atlanır.
export function parseTerms(text) {
  const terms = String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  if (terms.length === 0) throw new Error('terim listesi boş; en az bir aranan sözcük yazılmalı');
  return terms;
}

// Terimden sonra kesme işaretsiz gelebilen Türkçe ekler (katlanmış ASCII biçimde; ı/i → i, ü/u → u).
// Ünlü uyumu katlamada kaybolduğu için her ekin iki biçimi de kabul edilir. Ekler art arda gelebilir
// (Elazığlılar = lı + lar, Erzurumdaki = da + ki, Van Gölünde = Gölü + nde).
const SUFFIX_MORPHEMES = [
  'l[iu]k', // -lık: Elazığlılık
  'l[iu]', // -lı: Elazığlı, Vanlı, Muşlu
  'l[ae]r', // çoğul
  'c[iu]', // -cı: Cağ kebapçısı
  'n?[dt][ae]n', // ayrılma: Elazığdan, Gölünden
  'n?[dt][ae]', // bulunma: Erzurumda, Gölünde
  'k[iu]', // -ki: Erzurumdaki
  'n?[iu]n', // ilgi: Malatyanın
  '[iu]m[iu]z', // iyelik: Elazığımız
  'm[iu]z',
  'y?[iu]', // belirtme, iyelik: Elazığı, Malatyayı
  'n[iu]',
  'y?[ae]', // yönelme: Elazığa, Malatyaya
  'n[ae]',
  's[iu]', // iyelik (ünlüden sonra): Malatya kayısısı → Malatyası
  'y?l[ae]', // vasıta: Erzurumlularla
  'y[iu]m', // bildirme: Elazığlıyım
  'y[iu]z',
  'd[iu]r',
  't[iu]r',
];
const SUFFIX_CHAIN = `(?:${SUFFIX_MORPHEMES.join('|')})`;
// Uzun terim: ardından herhangi bir ek zinciri gelebilir.
const LONG_TERM_REST = new RegExp(`^${SUFFIX_CHAIN}+$`);
// Kısa terim: ilk ek ünsüzle başlayan bir yer eki olmalı (-lı, -da/-ta ya da -dan/-tan); ardından herhangi bir ek gelebilir.
// Ünlüyle başlayan ekler kısa terimlerde yanlış eşleşmeye çok açık: "Musa", "musun" (Muş), "karşı",
// "karşısında" (Kars), "vana" (Van). Kesme işaretli yazım (Muş'a, Kars'ı) yine eşleşir.
const SHORT_TERM_REST = new RegExp(`^(?:l[iu]|[dt][ae]n?)${SUFFIX_CHAIN}*$`);
// Katlanmış uzunluğu (boşluklar hariç) bu sayı ya da daha az olan terim kısa sayılır.
export const SHORT_TERM_MAX_LENGTH = 4;

// Terimin son sözcüğünden sonra kalan parçanın Türkçe ek zinciri olup olmadığı.
export function isTurkishSuffix(rest, { short = false } = {}) {
  if (rest === '') return true;
  return (short ? SHORT_TERM_REST : LONG_TERM_REST).test(rest);
}

// Metinde geçen terimleri (özgün yazımlarıyla, terim listesindeki sırayla) döndürür.
// Eşleşme Türkçe büyük-küçük harf ve i/İ/ı farkına duyarsızdır (katlama) ve sözcük başında olmalıdır:
// "Kervan", "minivan" içinde Van eşleşmez. Terimin son sözcüğünden sonra kesme işaretsiz ek gelebilir
// ("Elazığlı", "Elazığda"); ama kalan parça Türkçe ek değilse eşleşmez ("Vanilya", "Muşamba", "Paluze",
// "Karşıyaka"). Kesme işaretinden sonraki ek katlamada ayrı sözcük olduğu için her terimde eşleşir (Van'da).
// Çok sözcüklü terimlerde önceki sözcükler tam eşleşmeli (Hazar Gölü ≠ "Hazar kıyısında bir göl").
export function matchesTerms(text, terms) {
  const words = foldTr(text).split(' ').filter((word) => word !== '');
  const matched = [];
  for (const term of terms) {
    const termWords = foldTr(term).split(' ').filter((word) => word !== '');
    if (termWords.length === 0 || matched.includes(term)) continue;
    const short = termWords.join('').length <= SHORT_TERM_MAX_LENGTH;
    const last = termWords.at(-1);
    const head = termWords.slice(0, -1);
    for (let start = 0; start + termWords.length <= words.length; start += 1) {
      if (!head.every((word, offset) => words[start + offset] === word)) continue;
      const candidate = words[start + head.length];
      if (candidate.startsWith(last) && isTurkishSuffix(candidate.slice(last.length), { short })) {
        matched.push(term);
        break;
      }
    }
  }
  return matched;
}

const nonEmptyString = (value) => (typeof value === 'string' && value.trim() !== '' ? value : null);

// playlistItems.list öğesinden video bilgisini çıkarır; kimlik ya da başlık yoksa null döner.
export function pickVideo(item) {
  if (!item || typeof item !== 'object') return null;
  const snippet = item.snippet && typeof item.snippet === 'object' ? item.snippet : {};
  const details = item.contentDetails && typeof item.contentDetails === 'object' ? item.contentDetails : {};
  const videoId = nonEmptyString(details.videoId) ?? nonEmptyString(snippet.resourceId?.videoId);
  const title = nonEmptyString(snippet.title);
  if (!videoId || !title) return null;
  const description = typeof snippet.description === 'string' ? snippet.description : '';
  const publishedAt = nonEmptyString(details.videoPublishedAt) ?? nonEmptyString(snippet.publishedAt);
  return { videoId, title, description, publishedAt };
}

// Kanal listesini denetler: boş olmayan dizi; her öğede ad ve @ ile başlayan tanıtıcı.
export function validateChannels(value) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('kanal listesi boş olmayan bir dizi olmalı');
  }
  value.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`kanal listesindeki ${index}. öğe bir nesne olmalı`);
    }
    if (typeof entry.name !== 'string' || entry.name.trim() === '') {
      throw new Error(`kanal listesindeki ${index}. öğenin "name" alanı boş olmayan bir metin olmalı`);
    }
    if (typeof entry.handle !== 'string' || !entry.handle.startsWith('@') || entry.handle.length < 2) {
      throw new Error(`kanal listesindeki ${index}. öğenin "handle" alanı @ ile başlayan bir tanıtıcı olmalı`);
    }
  });
  return value;
}

// Metindeki gizli değeri (ve URL'de kodlanmış biçimlerini) *** ile değiştirir.
export function redact(text, secret) {
  const source = String(text ?? '');
  if (typeof secret !== 'string' || secret === '') return source;
  const forms = new Set([secret, encodeURIComponent(secret), new URLSearchParams({ k: secret }).toString().slice(2)]);
  let result = source;
  for (const form of forms) {
    if (form !== '') result = result.split(form).join('***');
  }
  return result;
}
