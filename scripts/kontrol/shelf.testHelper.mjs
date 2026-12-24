// Raf ömrünün testlerdeki beklentisi, il dosyalarının kendisinden: atlasa kayıt eklenince beklenti de değişir. Uygulamanın
// raf ömrü işlevleri burada kullanılmaz.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ATLAS_DIR = 'src/data/atlas';

// Bölüm → anahtarın başı ve raf ömrü (ay).
const SECTIONS = {
  places: ['yer', ({ kind, fee }) => (kind === 'muze' || fee === 'ucretli' ? 12 : 24)],
  foods: ['lezzet', () => 24],
  venues: ['mekan', () => 6],
  buys: ['alinir', () => 24],
};

// Kaydın dolu sayıldığı ilk gün: doğrulamadan bu kadar ay sonraki günün ertesi. O ayda gün yoksa ayın son gününün ertesi.
function firstStaleDay(verifiedOn, months) {
  const [year, month, day] = verifiedOn.split('-').map(Number);
  const nextMonth = new Date(Date.UTC(year, month - 1 + months + 1, 1));
  const sameDay = new Date(Date.UTC(year, month - 1 + months, day + 1));
  return (sameDay < nextMonth ? sameDay : nextMonth).toISOString().slice(0, 10);
}

// Atlasın bütün kayıtları: { key, type, plate, staleOn }.
export const SHELF_ROWS = readdirSync(ATLAS_DIR)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(ATLAS_DIR, name), 'utf8')))
  .flatMap((file) =>
    Object.entries(SECTIONS).flatMap(([section, [type, lifeOf]]) =>
      (file[section] ?? []).map((record) => ({
        key: `${type}:${record.id}`,
        type,
        plate: file.province,
        staleOn: firstStaleDay(record.verifiedOn, lifeOf(record)),
      })),
    ),
  );

export const staleBy = (today) => SHELF_ROWS.filter(({ staleOn }) => staleOn <= today);

export const countBy = (rows, field) => {
  const counts = {};
  for (const row of rows) counts[row[field]] = (counts[row[field]] ?? 0) + 1;
  return counts;
};

// Bugünden sonra ilk dolacakların ayı, sayısı ve türleri.
export function firstToExpire(today) {
  const fresh = SHELF_ROWS.filter(({ staleOn }) => staleOn > today);
  const month = fresh.map(({ staleOn }) => staleOn.slice(0, 7)).sort()[0];
  const due = fresh.filter(({ staleOn }) => staleOn.startsWith(month));
  return { month, count: due.length, byType: countBy(due, 'type') };
}

// Verilen günden başlayarak, ardındaki ayda hiçbir kaydın dolmadığı ilk ay başı ve sonraki ay başı.
export function quietMonth(from) {
  const [year, month] = from.split('-').map(Number);
  for (let ahead = 0; ; ahead += 1) {
    const [start, end] = [ahead, ahead + 1].map((step) => new Date(Date.UTC(year, month - 1 + step, 1)).toISOString().slice(0, 10));
    if (staleBy(end).length === staleBy(start).length) return [start, end];
  }
}
