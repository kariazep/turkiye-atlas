// İçe almayı geri almanın hesabı (saf): dosyadan eklenen yerlerden hangileri silinebilir. Silmeyi deleteOwnMany yapar.
import { entryKey, isSameOwn, type Journal, type OwnEntry } from '../journal/model';

export interface AddedOwn {
  // Eklendiğinden beri dokunulmamış yerlerin anahtarları.
  readonly removable: readonly string[];
  // Bilgisi değişmiş ya da defterin veya Rotam'ın başka bir yerinde geçen yerlerin anahtarları; silinmez.
  readonly used: readonly string[];
}

// Defterin, kendi yerlerin bilgisi dışında andığı bütün kayıtlar: ziyaretler, istekler, lezzetin tadıldığı mekânlar,
// listeler, gezi rotaları, sıralamalar ve kapandı notları.
function mentionedKeys({ entries, lists = {}, trips = {}, rankings = {}, closed = [] }: Journal): string[] {
  const tastedAt = Object.values(entries).flatMap(({ visits = [] }) =>
    visits.flatMap(({ where }) => (where !== undefined && 'venue' in where ? [entryKey('mekan', where.venue)] : [])),
  );
  return [
    ...Object.keys(entries),
    ...tastedAt,
    ...Object.values(lists).flatMap(({ items = [] }) => items),
    ...Object.values(trips).flatMap(({ route }) => route?.stops ?? []),
    ...Object.values(rankings).flat(),
    ...closed,
  ];
}

// added: eklenen yerlerin anahtarı ve bilgisi. routeStops: Rotam'ın durakları (ayar dosyasındadır). Elle silinmiş yer iki
// listede de yoktur.
export function untouchedOwn(added: readonly OwnEntry[], journal: Journal, routeStops: readonly string[]): AddedOwn {
  const mentioned = new Set([...mentionedKeys(journal), ...routeStops]);
  const standing = added.filter(({ key }) => journal.own !== undefined && Object.hasOwn(journal.own, key));
  const isUntouched = ({ key, info }: OwnEntry) => !mentioned.has(key) && isSameOwn(journal, key, info);
  const keysOf = (entries: readonly OwnEntry[]) => entries.map(({ key }) => key);
  return {
    removable: keysOf(standing.filter(isUntouched)),
    used: keysOf(standing.filter((entry) => !isUntouched(entry))),
  };
}
