// Sürüm 1 örnek dosyaları, diskteki metinleriyle (bayt bayt karşılaştırma için). Yalnızca testler kullanır.
const files = import.meta.glob<string>('./fixtures/s1-*.json', { query: '?raw', import: 'default', eager: true });

export const V1_FIXTURE_NAMES = [
  's1-bos.json',
  's1-tek-isaret.json',
  's1-uzun-not.json',
  's1-ileri-tarih.json',
  's1-uc-tur.json',
  's1-atlasta-olmayan.json',
] as const;

export type V1FixtureName = (typeof V1_FIXTURE_NAMES)[number];

export function v1FixtureText(name: V1FixtureName): string {
  const text = files[`./fixtures/${name}`];
  if (typeof text !== 'string') {
    throw new Error(`Örnek dosya yok: ${name}`);
  }
  return text;
}

// Örnek dosyanın işaretleri, uygulama kodundan bağımsız okunmuş hâliyle.
export function v1FixtureMarks(name: V1FixtureName): Record<string, { date: string; note: string }> {
  return (JSON.parse(v1FixtureText(name)) as { marks: Record<string, { date: string; note: string }> }).marks;
}
