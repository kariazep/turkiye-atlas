import { Screen, TopBar } from '../components/Screen';
import { atlasByPlate } from '../data/atlas/index.ts';
import { countRecords, getAtlas } from '../data/atlas/lookup';
import { provinces, type Province } from '../data/provinces';
import { provinceProgress } from '../lib/journal/derived';
import type { Journal } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { Link } from '../lib/navigation';
import { markedCount } from '../lib/progress';
import { formatPlate } from '../lib/turkish';
import { appVersion } from '../lib/version';
import { strings } from '../strings';

// İçeriği olan ilde bölge ve kayıt sayısı (işaretli kayıt varsa "6/56"), olmayanda yalnızca bölge.
// Yalnızca atlastan: paydası atlasın kayıt sayısıdır.
function secondaryLine(province: Province, journal: Journal): string {
  const atlas = getAtlas(province.plate, atlasByPlate);
  if (!atlas) {
    return province.region;
  }
  const total = countRecords(atlas).total;
  const marked = markedCount(provinceProgress(journal, atlas));
  return marked > 0
    ? strings.provinces.regionWithProgress(province.region, marked, total)
    : strings.provinces.regionWithCount(province.region, total);
}

// "İller" ekranı: 81 il, plaka sırasıyla; her satır il sayfasına gider.
export function ProvincesScreen() {
  const { journal } = useJournal();
  return (
    <Screen nav="provinces">
      <TopBar back={false} />
      <header className="px-margin pt-1 pb-4">
        <p className="font-sans text-label tracking-label uppercase text-ink-muted font-medium">
          {strings.provinces.countLabel(provinces.length)}
        </p>
        <h1 className="mt-2 font-serif text-title font-semibold text-ink">
          {strings.provinces.title}
        </h1>
      </header>
      <ol aria-label={strings.provinces.listLabel}>
        {provinces.map((province) => (
          <li key={province.plate} className="group">
            <Link
              to={{ name: 'province', plate: province.plate, section: 'gezilecek' }}
              className="block min-h-touch px-margin active:bg-paper-alt"
            >
              <span className="flex min-h-touch items-center gap-inline border-b border-divider py-3 group-last:border-b-0">
                <span
                  aria-label={`${strings.provinces.plateLabel} ${formatPlate(province.plate)}`}
                  className="w-plate shrink-0 font-sans text-body font-semibold tabular-nums wrap-normal text-accent"
                >
                  {formatPlate(province.plate)}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="font-serif text-item font-semibold text-ink">{province.name}</span>
                  <span className="font-sans text-meta text-ink-muted">{secondaryLine(province, journal)}</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      {/* Sürüm satırı: yeni APK kurulunca sürümün değiştiği buradan görülür. */}
      <footer className="px-margin pt-4 pb-margin">
        <p className="font-sans text-meta text-ink-muted">{strings.app.versionLabel(appVersion)}</p>
      </footer>
    </Screen>
  );
}
