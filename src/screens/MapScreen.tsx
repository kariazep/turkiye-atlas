import { useLayoutEffect, useRef, type RefObject } from 'react';
import { Chip, ChipGroup } from '../components/Chip';
import { RecordRow } from '../components/RecordRow';
import { provinceClass } from '../components/provinceClass';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { WITH_APPROXIMATE } from '../data/atlas/position';
import { atlasByPlate } from '../data/atlas/index.ts';
import { countRecords, getAtlas, sortByName } from '../data/atlas/lookup';
import { stopsOf } from '../data/atlas/stops';
import type { AtlasFile } from '../data/atlas/types';
import { neighborsOf } from '../data/provinceGraph';
import { provinces, type Province } from '../data/provinces';
import { turkeyMap, type TurkeyMapProvince } from '../data/turkeyMap';
import type { Locatable } from '../lib/distance';
import { recordPoints } from '../lib/map/items';
import { provinceProgress, visitedProvincePlates } from '../lib/journal/derived';
import { useJournal, useReadableJournal } from '../lib/journal/react';
import { TEXT_SCALES } from '../lib/map/constants';
import { neighborhoodOf } from '../lib/map/neighborhood';
import { useMapView } from '../lib/mapViewState';
import { Link } from '../lib/navigation';
import { appearanceOf, routeOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { CARD_MAP_ROUTE, CORRIDOR_ROUTE, DEFAULT_SECTION, ITINERARY_ROUTE, type Route } from '../lib/route';
import { toUpperTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { OUTLINE_BUTTON } from './itinerary/buttonClasses';
import { routeSummary } from './itinerary/routeText';

const BUTTON = 'flex min-h-touch w-full items-center justify-center rounded-full px-margin py-2 font-sans text-body font-semibold';

const provinceOf = (plate: number): Province => provinces[plate - 1];
const provinceRoute = (plate: number): Route => ({ name: 'province', plate, section: DEFAULT_SECTION });
const locatedCount = (records: readonly Locatable[]) => recordPoints(records.map((record) => ({ record })), WITH_APPROXIMATE).length;

// "Harita": gezdikçe boyanan Türkiye haritası; ile dokununca o ile ve komşularına yaklaşır. Üst düzey ekran; geri
// düğmesi yok. Harita uygulamaya gömülüdür (internet gerektirmez), konum istemez, defteri yalnızca okur.
export function MapScreen() {
  const { status, journal } = useJournal();
  const { mapProvince, setMapProvince, setSectionView } = useMapView();
  const source = useAtlas();
  const ready = status === 'ready';
  const visited = ready ? visitedProvincePlates(journal, source) : new Set<number>();
  const count = visited.size;
  // Paylaşılacak kart: okunabilen defterde en az bir boyalı il.
  const hasCard = useReadableJournal() !== null && count > 0;

  const titleRef = useRef<HTMLHeadingElement>(null);
  const provinceRef = useRef<HTMLHeadingElement>(null);
  // Seçim değişince dokunulan öğe kaybolabilir; odak yeni düzeyin başlığına geçer.
  const focusAfter = useRef<RefObject<HTMLHeadingElement | null> | null>(null);
  useLayoutEffect(() => {
    focusAfter.current?.current?.focus({ preventScroll: true });
    focusAfter.current = null;
  });
  const select = (plate: number | null) => {
    focusAfter.current = plate === null ? titleRef : provinceRef;
    setMapProvince(plate);
  };

  // İl sayfası harita görünümünde açılsın; gösterecek kaydı yoksa seçim olduğu gibi kalır.
  const chooseMapView = (plate: number) => {
    if (locatedCount(getAtlas(plate, source)?.places ?? []) > 0) {
      setSectionView(DEFAULT_SECTION, 'map');
    }
  };
  // Seçili ilin bağlantısı izlenir; öteki iller sayfalarını açmaz, seçilir.
  const activate = (plate: number): boolean => {
    if (plate === mapProvince) {
      chooseMapView(plate);
      return false;
    }
    select(plate);
    return true;
  };

  return (
    <Screen nav="map">
      <ScreenHeader back={false}>
        {ready ? <LabelLine>{strings.map.countLabel(count)}</LabelLine> : null}
        <h1 ref={titleRef} tabIndex={-1} className="font-serif text-title font-semibold text-ink outline-none">
          {strings.map.title}
        </h1>
      </ScreenHeader>
      {/* Yüklenirken yalnızca başlık: boyanmamış harita bir an görünüp değişmesin. */}
      {ready ? (
        <>
          <div className="flex flex-col gap-2 px-margin pb-5 font-sans text-body text-ink">
            <p>{count === 0 ? strings.map.empty : strings.map.summary(count)}</p>
            {mapProvince === null ? <p>{strings.map.prompt}</p> : null}
          </div>
          <div className="px-margin">
            {mapProvince === null ? (
              <TurkeyMap visited={visited} onActivate={activate} />
            ) : (
              <NeighborhoodMap plate={mapProvince} visited={visited} onActivate={activate} />
            )}
          </div>
          {mapProvince === null ? (
            hasCard && (
              <div className="px-margin pt-4">
                <Link to={CARD_MAP_ROUTE} className={OUTLINE_BUTTON}>
                  {strings.card.fromMap}
                </Link>
              </div>
            )
          ) : (
            <div className="flex flex-col gap-5 px-margin pt-4 pb-2">
              <SelectedProvince
                plate={mapProvince}
                headingRef={provinceRef}
                onOpen={() => chooseMapView(mapProvince)}
                onBack={() => select(null)}
              />
              <Neighbors plate={mapProvince} onSelect={select} />
            </div>
          )}
          <Entries />
          <p className="px-margin pt-3 font-sans text-meta text-ink-muted">{strings.map.source}</p>
        </>
      ) : null}
    </Screen>
  );
}

// Haritanın altından açılan ekranlar; her satırda ekranın adı ve ek bilgisi.
function Entries() {
  const { prefs } = usePrefs();
  const stops = stopsOf(routeOf(prefs).stops, useAtlas());
  return (
    <ul className="mt-5 border-y border-divider">
      <RecordRow to={ITINERARY_ROUTE} name={strings.itinerary.title} meta={stops.length === 0 ? strings.itinerary.none : routeSummary(stops)} />
      <RecordRow to={CORRIDOR_ROUTE} name={strings.corridor.title} meta={strings.corridor.entryMeta} />
    </ul>
  );
}

interface MapProps {
  visited: ReadonlySet<number>;
  // true dönerse il sayfası açılmaz.
  onActivate: (plate: number) => boolean;
}

// 81 il, her biri il sayfasının adresini taşıyan bir bağlantı.
function TurkeyMap({ visited, onActivate }: MapProps) {
  return (
    <svg viewBox={turkeyMap.viewBox} role="group" aria-label={strings.map.title} className="block h-auto w-full">
      {turkeyMap.provinces.map((shape) => (
        <ProvinceShape key={shape.plate} shape={shape} visited={visited} onActivate={onActivate} />
      ))}
      <VisitedBorders shapes={turkeyMap.provinces.filter(({ plate }) => visited.has(plate))} />
    </svg>
  );
}

// Seçili il ve komşuları; görünüme giren öteki iller de çizilir ve seçilebilir.
function NeighborhoodMap({ plate, visited, onActivate }: MapProps & { plate: number }) {
  const { prefs } = usePrefs();
  const { frame, transform, provinces: shapes, outline, names } = neighborhoodOf(plate, TEXT_SCALES[appearanceOf(prefs).textSize]);
  return (
    <svg
      viewBox={`0 0 ${frame.width} ${frame.height}`}
      role="group"
      aria-label={strings.map.title}
      className="block h-auto w-full overflow-hidden"
    >
      <g transform={transform}>
        {shapes.map((shape) => (
          <ProvinceShape key={shape.plate} shape={shape} visited={visited} current={shape.plate === plate} onActivate={onActivate} />
        ))}
        <VisitedBorders shapes={shapes.filter((shape) => visited.has(shape.plate))} />
      </g>
      {/* Bağlantıların üstünde, dokunulmayan katman: komşunun çizgisi seçili ilinkini örtmesin; adlar bağlantılarda
          zaten okunur. Adın zemin renginde kenarı, ilinden taşan adı da okunur tutar. */}
      <g aria-hidden="true" className="pointer-events-none">
        <path d={outline} transform={transform} vectorEffect="non-scaling-stroke" className="fill-none stroke-ink stroke-2" />
        {names.map(({ plate: named, text, x, y }) => (
          <text
            key={named}
            x={x}
            y={y}
            dy="0.36em"
            textAnchor="middle"
            className={`${visited.has(named) ? 'fill-on-accent stroke-accent' : 'fill-ink stroke-paper-alt'} stroke-[3px] font-sans text-label [paint-order:stroke] [stroke-linejoin:round]`}
          >
            {text}
          </text>
        ))}
      </g>
    </svg>
  );
}

interface ProvinceShapeProps extends MapProps {
  shape: TurkeyMapProvince;
  current?: boolean;
}

// İki komşu ilin ortak kenarını ikisi de çizer ve belgede sonra gelen üstte kalır. Gidilmiş illerin sınırı bütün illerin
// üstüne bir kez daha çizilir: iki gidilmiş ilin arasındaki kenarı koyu çizgi örtmez. Bağlantıların belge sırası (klavye
// ve ekran okuyucu sırası) değişmez. Dokunulmaz.
function VisitedBorders({ shapes }: { shapes: readonly TurkeyMapProvince[] }) {
  return shapes.map(({ plate, d }) => (
    <path key={plate} d={d} vectorEffect="non-scaling-stroke" className="pointer-events-none fill-none stroke-map-border-visited stroke-1" />
  ));
}

// Çizgi kalınlığı ekran ölçeğinden bağımsızdır.
function ProvinceShape({ shape: { plate, d }, visited, current, onActivate }: ProvinceShapeProps) {
  const isVisited = visited.has(plate);
  return (
    <Link
      to={provinceRoute(plate)}
      aria-label={strings.map.provinceLabel(provinceOf(plate).name, isVisited)}
      ariaCurrent={current ? 'true' : undefined}
      onActivate={() => onActivate(plate)}
    >
      <path
        d={d}
        data-plate={plate}
        vectorEffect="non-scaling-stroke"
        className={provinceClass(isVisited)}
      />
    </Link>
  );
}

interface SelectedProvinceProps {
  plate: number;
  headingRef: RefObject<HTMLHeadingElement | null>;
  // İl haritası açılmadan hemen önce.
  onOpen: () => void;
  onBack: () => void;
}

function SelectedProvince({ plate, headingRef, onOpen, onBack }: SelectedProvinceProps) {
  const atlas = getAtlas(plate, atlasByPlate);
  return (
    <div className="flex flex-col gap-2">
      <h2 ref={headingRef} tabIndex={-1} className="font-serif text-item font-semibold text-ink outline-none">
        {provinceOf(plate).name}
      </h2>
      <p className="font-sans text-body text-ink-muted">{atlas ? <ProvinceNumbers plate={plate} atlas={atlas} /> : strings.province.preparingTitle}</p>
      <Link to={provinceRoute(plate)} onOpen={onOpen} className={`${BUTTON} bg-accent text-on-accent`}>
        {atlas ? strings.map.openProvinceMap : strings.map.openProvince}
      </Link>
      <button type="button" onClick={onBack} className={`${BUTTON} border border-accent bg-transparent text-accent active:bg-paper-alt`}>
        {strings.map.backToTurkey}
      </button>
    </div>
  );
}

// "Gezilen 1/27 · Tadılan 0/19 · Mekân 0/10 · haritada 37 kayıt". İlerleme yalnızca atlastan; haritadaki kayıtlar kendi
// eklediğin yerlerle birlikte, açılacak haritadaki kadar.
function ProvinceNumbers({ plate, atlas }: { plate: number; atlas: AtlasFile }) {
  const { journal } = useJournal();
  const shown = getAtlas(plate, useAtlas()) ?? atlas;
  const { visitedPlaces, tastedFoods, visitedVenues } = provinceProgress(journal, atlas);
  const { places, foods, venues } = countRecords(atlas);
  return (
    <>
      {strings.province.progress(visitedPlaces, places, tastedFoods, foods, visitedVenues, venues)}
      {strings.map.locatedCount(locatedCount(shown.places) + locatedCount(shown.venues))}
    </>
  );
}

// Haritada küçük kalan komşuya da buradan geçilir.
function Neighbors({ plate, onSelect }: { plate: number; onSelect: (plate: number) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <LabelLine>{toUpperTr(strings.map.neighbors)}</LabelLine>
      <ChipGroup label={strings.map.neighbors}>
        {sortByName(neighborsOf(plate).map(provinceOf)).map((neighbor) => (
          <Chip key={neighbor.plate} onClick={() => onSelect(neighbor.plate)}>
            {neighbor.name}
          </Chip>
        ))}
      </ChipGroup>
    </div>
  );
}
