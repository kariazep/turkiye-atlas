// Simge föyü: 37 tür simgesini tür anahtarıyla dizen HTML parçasını standart çıktıya yazar. Kullanım:
//   node scripts/icon-sheet.ts > foy.html
// Çıktı depoya girmez. Türkçe adlar yazılmaz: strings.ts Node ile doğrudan açılamaz.
import { BUY_ICON_PATHS, FOOD_ICON_PATHS, PLACE_ICON_PATHS, VENUE_ICON_PATHS } from '../src/components/kindIconPaths.ts';

const items = [PLACE_ICON_PATHS, FOOD_ICON_PATHS, VENUE_ICON_PATHS, BUY_ICON_PATHS]
  .flatMap((paths) => Object.entries(paths))
  .map(
    ([kind, d]) => `  <figure>
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>
    <figcaption>${kind}</figcaption>
  </figure>`,
  );

console.log(`<div>\n${items.join('\n')}\n</div>`);
