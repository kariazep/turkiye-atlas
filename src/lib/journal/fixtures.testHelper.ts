// Eski sürümlerin örnek dosyaları, diskteki metinleriyle (bayt bayt karşılaştırma için). Yalnızca testler kullanır.
// Sürüm 2 örneklerini 1.12.0'ın, sürüm 3 örneklerini 1.13.0'ın, sürüm 4 örneğini 1.18.0'ın kendi serializeJournal'ı
// yazdı; elle değiştirilmez.
const files = import.meta.glob<string>('./fixtures/s*-*.json', { query: '?raw', import: 'default', eager: true });

function fixtureText(name: string): string {
  const text = files[`./fixtures/${name}`];
  if (typeof text !== 'string') {
    throw new Error(`Örnek dosya yok: ${name}`);
  }
  return text;
}

export const V1_FIXTURE_NAMES = [
  's1-bos.json',
  's1-tek-isaret.json',
  's1-uzun-not.json',
  's1-ileri-tarih.json',
  's1-uc-tur.json',
  's1-atlasta-olmayan.json',
] as const;

export type V1FixtureName = (typeof V1_FIXTURE_NAMES)[number];

export const v1FixtureText = (name: V1FixtureName): string => fixtureText(name);

// Örnek dosyanın işaretleri, uygulama kodundan bağımsız okunmuş hâliyle.
export function v1FixtureMarks(name: V1FixtureName): Record<string, { date: string; note: string }> {
  return (JSON.parse(v1FixtureText(name)) as { marks: Record<string, { date: string; note: string }> }).marks;
}

export const V2_FIXTURE_NAMES = [
  's2-bos.json',
  's2-istekli.json',
  's2-cok-ziyaretli.json',
  's2-ileri-tarih.json',
  's2-atlasta-olmayan.json',
  's2-alinir.json',
] as const;

export type V2FixtureName = (typeof V2_FIXTURE_NAMES)[number];

export const v2FixtureText = (name: V2FixtureName): string => fixtureText(name);

// Örnek dosyanın kayıtları, uygulama kodundan bağımsız okunmuş hâliyle.
export function v2FixtureEntries(name: V2FixtureName): Record<string, { wish?: string; visits?: Record<string, unknown>[] }> {
  return JSON.parse(v2FixtureText(name)).entries;
}

export const V3_FIXTURE_NAMES = [
  's3-bos.json',
  's3-hedefli-esikli.json',
  's3-tarihsiz.json',
  's3-cok-ziyaretli.json',
  's3-ileri-tarih.json',
  's3-atlasta-olmayan.json',
  's3-alinir.json',
] as const;

export type V3FixtureName = (typeof V3_FIXTURE_NAMES)[number];

export const v3FixtureText = (name: V3FixtureName): string => fixtureText(name);

// 1.18.0'da türü “Diğer” olan, sonra kendi türünü alan kayıtların işaretlendiği defter.
export const formerlyOtherText = (): string => fixtureText('s4-turu-diger.json');

// Sürüm 2 ya da 3 dosyasının bugünkü sürümle yazılmış hâlinden beklenen metin: yalnızca ilk satırdaki sürüm numarası
// değişir.
export function asCurrentVersion(olderText: string): string {
  const head = '{\n  "schemaVersion": ';
  if (!olderText.startsWith(head) || !/^[23],\n/.test(olderText.slice(head.length))) {
    throw new Error('Sürüm 2 ya da 3 metni değil');
  }
  return `${head}4${olderText.slice(head.length + 1)}`;
}
