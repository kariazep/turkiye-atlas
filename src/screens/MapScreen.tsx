import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { provinces } from '../data/provinces';
import { turkeyMap } from '../data/turkeyMap';
import { visitedProvincePlates } from '../lib/journal/derived';
import { useJournal } from '../lib/journal/react';
import { Link } from '../lib/navigation';
import { DEFAULT_SECTION } from '../lib/route';
import { strings } from '../strings';

// "Harita": gezdikçe boyanan Türkiye haritası. Üst düzey ekran; geri düğmesi yok.
// Harita uygulamaya gömülüdür (internet gerektirmez), konum istemez, defteri yalnızca okur.
export function MapScreen() {
  const { status, journal } = useJournal();
  const ready = status === 'ready';
  const visited = ready ? visitedProvincePlates(journal) : new Set<number>();
  const count = visited.size;
  return (
    <Screen nav="map">
      <ScreenHeader back={false}>
        {ready ? <LabelLine>{strings.map.countLabel(count)}</LabelLine> : null}
        <h1 className="font-serif text-title font-semibold text-ink">{strings.map.title}</h1>
      </ScreenHeader>
      {/* Yüklenirken yalnızca başlık: boyanmamış harita bir an görünüp değişmesin. */}
      {ready ? (
        <>
          <p className="px-margin pb-5 font-sans text-body text-ink">
            {count === 0 ? strings.map.empty : strings.map.summary(count)}
          </p>
          <div className="px-margin">
            <ProvinceMap visited={visited} />
          </div>
          <p className="px-margin pt-3 font-sans text-meta text-ink-muted">{strings.map.source}</p>
        </>
      ) : null}
    </Screen>
  );
}

function provinceName(plate: number): string {
  return provinces.find((province) => province.plate === plate)?.name ?? String(plate);
}

// 81 il, her biri il sayfasına giden bir bağlantı. Çizgi kalınlığı ekran ölçeğinden bağımsızdır.
function ProvinceMap({ visited }: { visited: ReadonlySet<number> }) {
  return (
    <svg
      viewBox={turkeyMap.viewBox}
      role="group"
      aria-label={strings.map.title}
      className="block h-auto w-full"
    >
      {turkeyMap.provinces.map((province) => {
        const isVisited = visited.has(province.plate);
        return (
          <Link
            key={province.plate}
            to={{ name: 'province', plate: province.plate, section: DEFAULT_SECTION }}
            aria-label={strings.map.provinceLabel(provinceName(province.plate), isVisited)}
          >
            <path
              d={province.d}
              data-plate={province.plate}
              vectorEffect="non-scaling-stroke"
              className={`${isVisited ? 'fill-accent' : 'fill-paper-alt'} stroke-divider stroke-1`}
            />
          </Link>
        );
      })}
    </svg>
  );
}
