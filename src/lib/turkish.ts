// Türkçe yazım ve sıralama yardımcıları.
const TR_LOCALE = 'tr-TR';

const collator = new Intl.Collator(TR_LOCALE, { sensitivity: 'base' });

// Plaka numarasını iki haneli yazar: 1 → "01".
export function formatPlate(plate: number): string {
  return String(plate).padStart(2, '0');
}

// Türkçe alfabe sırasıyla karşılaştırır (ç, ğ, ı, i, ö, ş, ü doğru yerinde).
export function compareTr(a: string, b: string): number {
  return collator.compare(a, b);
}

// Türkçe kurala göre büyük harfe çevirir: i → İ, ı → I.
export function toUpperTr(value: string): string {
  return value.toLocaleUpperCase(TR_LOCALE);
}

// Karşılaştırma için katlanmış biçim. Türkçe kurala göre küçük harfe çevrilir (İ → i, I → ı), sonra ı → i;
// böylece i, İ, ı, I aynı sayılır. Ayrıca ç, ğ, ö, ş, ü ve şapkalı â, î, û düz harfe iner (telefonda
// "kofte" yazan "köfte"yi bulsun); kesme işaretleri atılır ("Amca'nın" → "amcanin"); baştaki ve sondaki
// boşluk kırpılır, iç boşluklar teke iner.
export function foldTr(value: string): string {
  return value
    .toLocaleLowerCase(TR_LOCALE)
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’‘`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ISO tarihi (YYYY-AA-GG) Türkçe biçimde yazar: "2026-12-12" → "12.12.2026".
// Saat dilimi kaymasına düşmemek için Date kullanılmaz; biçim tutmazsa girdi aynen döner.
export function formatDateTr(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return value;
  }
  const [, year, month, day] = match;
  return `${day}.${month}.${year}`;
}

// Anı cihazın yerel saatiyle 24 saat biçiminde, noktayla yazar: "10.52", "09.05".
export function formatClockTr(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}.${pad(date.getMinutes())}`;
}

// Yılın okunuşundaki son sözcüğe göre çıkma eki (dört → 'ten, altı → 'dan, yirmi → 'den).
const ONES_ABLATIVE = ['', 'den', 'den', 'ten', 'ten', 'ten', 'dan', 'den', 'den', 'dan'];
const TENS_ABLATIVE = ['', 'dan', 'den', 'dan', 'tan', 'den', 'tan', 'ten', 'den', 'dan'];

// Yılı çıkma ekiyle yazar: 1926 → "1926'dan", 1920 → "1920'den", 1923 → "1923'ten".
export function yearAblative(year: number): string {
  // İki basamak da sıfırsa son sözcük "yüz" ya da "bin"dir; ikisi de 'den alır.
  const suffix = ONES_ABLATIVE[year % 10] || TENS_ABLATIVE[Math.floor(year / 10) % 10] || 'den';
  return `${year}'${suffix}`;
}
