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

// Türkçe kurala göre küçük harfe çevirir: İ → i, I → ı.
export function toLowerTr(value: string): string {
  return value.toLocaleLowerCase(TR_LOCALE);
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

// Tarih aralığı, ortak ay ve yıl bir kez yazılarak: "05.09.2026", "12 – 16.07.2026", "29.10 – 02.11.2026",
// "30.12.2026 – 02.01.2027".
export function formatDateRangeTr(start: string, end: string): string {
  if (start === end) {
    return formatDateTr(end);
  }
  // Yıl aynıysa başlangıçta yazılmaz; ay da aynıysa o da yazılmaz. "YYYY-AA" ilk yedi harftir.
  const length = start.slice(0, 7) === end.slice(0, 7) ? 2 : start.slice(0, 4) === end.slice(0, 4) ? 5 : 10;
  return `${formatDateTr(start).slice(0, length)} – ${formatDateTr(end)}`;
}

// Tarih aralığı, ay adıyla ve büyük harfle, ortak ay ve yıl bir kez yazılarak: "12 TEMMUZ 2026", "12 – 16 TEMMUZ 2026",
// "28 TEMMUZ – 2 AĞUSTOS 2026", "30 ARALIK 2026 – 2 OCAK 2027". monthName: ayın (1–12) adı; metinler strings.ts'tedir.
export function formatDateRangeLabelTr(start: string, end: string, monthName: (month: number) => string): string {
  // Tarihin ilk parçaları: gün, ay, yıl.
  const words = (date: string, count: number) =>
    [String(Number(date.slice(8))), monthName(Number(date.slice(5, 7))), date.slice(0, 4)].slice(0, count).join(' ');
  const count = start.slice(0, 7) === end.slice(0, 7) ? 1 : start.slice(0, 4) === end.slice(0, 4) ? 2 : 3;
  return toUpperTr(start === end ? words(end, 3) : `${words(start, count)} – ${words(end, 3)}`);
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

// Yazıyla sayılar ve ekli biçimleri: sıra (altıncı), iyelik + yönelme (altısına).
const ONES_WORDS = [
  ['', '', ''],
  ['bir', 'birinci', 'birine'],
  ['iki', 'ikinci', 'ikisine'],
  ['üç', 'üçüncü', 'üçüne'],
  ['dört', 'dördüncü', 'dördüne'],
  ['beş', 'beşinci', 'beşine'],
  ['altı', 'altıncı', 'altısına'],
  ['yedi', 'yedinci', 'yedisine'],
  ['sekiz', 'sekizinci', 'sekizine'],
  ['dokuz', 'dokuzuncu', 'dokuzuna'],
] as const;
const TENS_WORDS = [
  ['', '', ''],
  ['on', 'onuncu', 'onuna'],
  ['yirmi', 'yirminci', 'yirmisine'],
  ['otuz', 'otuzuncu', 'otuzuna'],
  ['kırk', 'kırkıncı', 'kırkına'],
  ['elli', 'ellinci', 'ellisine'],
  ['altmış', 'altmışıncı', 'altmışına'],
  ['yetmiş', 'yetmişinci', 'yetmişine'],
  ['seksen', 'sekseninci', 'seksenine'],
  ['doksan', 'doksanıncı', 'doksanına'],
] as const;

// Ek yalnızca son sözcüğe gelir: 81 → "seksen birinci".
function numberWords(value: number, form: 1 | 2): string {
  const tens = TENS_WORDS[Math.floor(value / 10)];
  const ones = ONES_WORDS[value % 10];
  return value % 10 === 0 ? tens[form] : `${tens[0]} ${ones[form]}`.trimStart();
}

// Sıra sayısı, yazıyla (1–99): 6 → "altıncı", 81 → "seksen birinci".
export function ordinalWord(value: number): string {
  return numberWords(value, 1);
}

// “… ilin sekizine”: iyelik ve yönelme ekli sayı, yazıyla (1–99): 8 → "sekizine", 20 → "yirmisine".
export function partitiveDativeWord(value: number): string {
  return numberWords(value, 2);
}

// Rakamla yazılan sayının okunuşundaki son sözcüğe göre ekler; sırasıyla birler ve onlar basamağı.
const LOCATIVE = [
  ['', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'],
  ['', 'da', 'de', 'da', 'ta', 'de', 'ta', 'te', 'de', 'da'],
] as const;
const GENITIVE = [
  ['', 'in', 'nin', 'ün', 'ün', 'in', 'nın', 'nin', 'in', 'un'],
  ['', 'un', 'nin', 'un', 'ın', 'nin', 'ın', 'in', 'in', 'ın'],
] as const;
const POSSESSIVE = [
  ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'],
  ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'],
] as const;

// Son iki basamağın eki; ikisi de sıfırsa undefined ("yüz" ya da "bin").
function digitSuffix(value: number, [ones, tens]: readonly (readonly string[])[]): string | undefined {
  return ones[value % 10] || tens[Math.floor(value / 10) % 10] || undefined;
}

// Yılı bulunma ekiyle yazar: 2025 → "2025'te", 2026 → "2026'da".
export function yearLocative(year: number): string {
  // "yüz" ve "bin" ikisi de 'de alır.
  return `${year}'${digitSuffix(year, LOCATIVE) ?? 'de'}`;
}

// Yılı tamlayan ekiyle yazar: 2025 → "2025'in", 2026 → "2026'nın".
export function yearGenitive(year: number): string {
  // 2000 "iki bin"in, 1900 ve 2100 "yüz"ün.
  return `${year}'${digitSuffix(year, GENITIVE) ?? (year % 1000 === 0 ? 'in' : 'ün')}`;
}

// Yer adını bulunma ekiyle yazar: "Malatya'da", "Muş'ta", "Kilis'te". Ek, son ünlüye ve son harfin sertliğine göredir.
export function placeLocative(name: string): string {
  const folded = name.toLocaleLowerCase(TR_LOCALE);
  const lastVowel = /([aâıioöuüe])[^aâıioöuüe]*$/.exec(folded)?.[1] ?? 'e';
  const hard = /[fstkçşhp]$/.test(folded);
  return `${name}'${hard ? 't' : 'd'}${/[aâıou]/.test(lastVowel) ? 'a' : 'e'}`;
}

// Rakamla yazılan sayıyı (0–999) iyelik ekiyle yazar: 2 → "2'si", 4 → "4'ü", 0 → "0'ı", 120 → "120'si", 500 → "500'ü".
export function numberPossessive(value: number): string {
  return `${value}'${digitSuffix(value, POSSESSIVE) ?? (value === 0 ? 'ı' : 'ü')}`;
}
