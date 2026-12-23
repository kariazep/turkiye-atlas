// Kayıt anahtarı: "yer:23-harput-kalesi". Defterin kayıtları da listeler, rotalar ve sıralamalar da bununla gösterir.

// Dosyada geçerli kayıt türleri. alinir ("Ne alınır") yalnızca dosyada kabul edilir; arayüzü yoktur.
export const JOURNAL_KEY_TYPES = ['yer', 'lezzet', 'mekan', 'alinir'] as const;
export type JournalKeyType = (typeof JOURNAL_KEY_TYPES)[number];

export function entryKey(type: JournalKeyType, id: string): string {
  return `${type}:${id}`;
}

// Anahtarı türe ve kimliğe ayırır; biçim tutmazsa undefined.
export function parseEntryKey(key: string): { type: JournalKeyType; id: string } | undefined {
  const index = key.indexOf(':');
  if (index <= 0) {
    return undefined;
  }
  const type = key.slice(0, index);
  const id = key.slice(index + 1);
  if (!(JOURNAL_KEY_TYPES as readonly string[]).includes(type) || id === '') {
    return undefined;
  }
  return { type: type as JournalKeyType, id };
}
