// Eski sürümlerin örnek dosyaları, diskteki metinleriyle (bayt bayt karşılaştırma için). Yalnızca testler kullanır.
// Sürüm 2 örneklerini 1.12.0'ın kendi serializeJournal'ı yazdı; elle değiştirilmez.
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

// Aynı dosyanın bugünkü sürümle yazılmış hâlinden beklenen metin: yalnızca ilk satırdaki sürüm numarası değişir.
export function asVersion3(v2Text: string): string {
  const [head, version] = ['{\n  "schemaVersion": ', '2'];
  if (!v2Text.startsWith(`${head}${version},\n`)) {
    throw new Error('Sürüm 2 metni değil');
  }
  return `${head}3${v2Text.slice(head.length + version.length)}`;
}
