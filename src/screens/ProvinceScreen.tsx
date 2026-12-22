import { useLayoutEffect, useRef } from 'react';
import { RecordIcon } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { countRecords, foodsForVenue, getAtlas, sortByName } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import type { Province } from '../data/provinces';
import { sortByDistance, type Coordinates, type Locatable, type WithDistance } from '../lib/distance';
import { useLocation } from '../lib/location/react';
import { useNavigation } from '../lib/navigation';
import { provinceProgress } from '../lib/journal/derived';
import { todayIso, visitCount } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { progressPercent } from '../lib/progress';
import { DEFAULT_SECTION, SECTIONS, type RecordType, type Section } from '../lib/route';
import { formatPlate, toUpperTr } from '../lib/turkish';
import { strings } from '../strings';
import { BuyEntry } from './province/BuyEntry';
import {
  foodListMeta,
  foodVenuesLine,
  listTags,
  placeMeta,
  venueListMeta,
  withDistanceMeta,
  withVisitsMeta,
} from './recordText';

interface ProvinceScreenProps {
  province: Province;
  section: Section;
}

// İldeki bölümler: "Ne alınır" yalnızca kaydı varsa görünür.
function visibleSections(atlas: AtlasFile): Section[] {
  return SECTIONS.filter((section) => section !== 'alinir' || sectionSize(atlas, section) > 0);
}

// İl sayfası: başlık ve ilerleme, varsa giriş yazısı, bölüm sekmeleri, seçili bölümün listesi.
export function ProvinceScreen({ province, section }: ProvinceScreenProps) {
  const atlas = getAtlas(province.plate);
  return (
    <Screen>
      <ScreenHeader>
        <LabelLine>
          {formatPlate(province.plate)}
          {strings.separator}
          {toUpperTr(province.region)}
        </LabelLine>
        <h1 className="font-serif text-title font-semibold text-ink wrap-anywhere">{province.name}</h1>
        {atlas?.tagline ? <p className="font-serif text-hook text-ink italic">{atlas.tagline}</p> : null}
        {atlas ? <ProgressSummary province={province} atlas={atlas} /> : null}
      </ScreenHeader>
      {atlas ? <ProvinceIntro atlas={atlas} /> : null}
      {atlas ? <ProvinceSections province={province} atlas={atlas} section={section} /> : <PreparingState />}
    </Screen>
  );
}

// İlin giriş yazısı ve "Ne zaman gidilir" satırı; ikisi de yoksa hiçbir şey çizilmez.
function ProvinceIntro({ atlas }: { atlas: AtlasFile }) {
  if (!atlas.intro && !atlas.whenToGo) {
    return null;
  }
  return (
    <div className="flex flex-col gap-3 px-margin pb-5 font-sans text-body text-ink">
      {atlas.intro ? <p>{atlas.intro}</p> : null}
      {atlas.whenToGo ? <p>{strings.province.whenToGo(atlas.whenToGo)}</p> : null}
    </div>
  );
}

function ProgressSummary({ province, atlas }: { province: Province; atlas: AtlasFile }) {
  const { journal } = useJournal();
  const progress = provinceProgress(journal, atlas);
  const counts = countRecords(atlas);
  const percent = progressPercent(progress, counts);
  return (
    <>
      <p className="font-sans text-body text-ink-muted">
        {strings.province.progress(
          progress.visitedPlaces,
          counts.places,
          progress.tastedFoods,
          counts.foods,
          progress.visitedVenues,
          counts.venues,
        )}
        {progress.wishes > 0 ? strings.province.progressWishes(progress.wishes) : null}
      </p>
      <div
        role="progressbar"
        aria-label={strings.province.progressLabel(province.name)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1 overflow-hidden rounded-bar bg-track"
      >
        <div className="h-1 rounded-bar bg-accent" style={{ width: `${percent}%` }} />
      </div>
    </>
  );
}

interface ProvinceSectionsProps {
  province: Province;
  atlas: AtlasFile;
  section: Section;
}

function ProvinceSections({ province, atlas, section: requested }: ProvinceSectionsProps) {
  const sections = visibleSections(atlas);
  // İlde bulunmayan bölümün adresi varsayılan bölümü açar.
  const section = sections.includes(requested) ? requested : DEFAULT_SECTION;
  const { navigate } = useNavigation();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLElement>(null);
  // Sekme değişince listeyi sekmelerin hemen altından başlatmak için hedef kaydırma konumu.
  const pendingScrollRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const target = pendingScrollRef.current;
    pendingScrollRef.current = null;
    if (target !== null) {
      window.scrollTo(0, target);
    }
  }, [section]);

  // Sekmeler yapışmış durumdaysa (sayfa onların yapıştığı noktanın altına kaydırılmışsa) o noktayı döndürür.
  const stickyScrollTarget = (): number | null => {
    const sentinel = sentinelRef.current;
    const tabs = tabsRef.current;
    if (!sentinel || !tabs) {
      return null;
    }
    const stickTop = Number.parseFloat(window.getComputedStyle(tabs).top) || 0;
    const target = sentinel.getBoundingClientRect().top + window.scrollY - stickTop;
    return window.scrollY > target ? target : null;
  };

  const selectSection = (next: Section) => {
    if (next === section) {
      return;
    }
    pendingScrollRef.current = stickyScrollTarget();
    // Sekme değişimi yeni geçmiş girişi eklemez: geri, her zaman listeye döner.
    navigate({ name: 'province', plate: province.plate, section: next }, { replace: true, keepScroll: true });
  };

  return (
    <>
      <div ref={sentinelRef} aria-hidden="true" />
      <nav
        ref={tabsRef}
        aria-label={strings.province.sectionsLabel}
        // Büyük yazı boyutunda sekmeler sığmazsa yalnızca bu satır yana kayar; sayfa yana taşmaz (F1-09).
        className="sticky top-[env(safe-area-inset-top)] z-10 flex gap-6 overflow-x-auto border-b border-divider bg-paper px-margin"
      >
        {sections.map((item) => {
          const selected = item === section;
          return (
            <button
              key={item}
              type="button"
              aria-pressed={selected}
              onClick={() => selectSection(item)}
              className={
                selected
                  ? 'min-h-touch shrink-0 whitespace-nowrap border-b-2 border-accent font-sans text-body font-semibold text-accent'
                  : 'min-h-touch shrink-0 whitespace-nowrap border-b-2 border-transparent font-sans text-body font-medium text-ink-muted'
              }
            >
              {strings.sections[item]}
            </button>
          );
        })}
      </nav>
      <SectionList plate={province.plate} atlas={atlas} section={section} />
    </>
  );
}

function sectionSize(atlas: AtlasFile, section: Section): number {
  switch (section) {
    case 'gezilecek':
      return atlas.places.length;
    case 'lezzetler':
      return atlas.foods.length;
    case 'mekanlar':
      return atlas.venues.length;
    case 'alinir':
      return atlas.buys?.length ?? 0;
  }
}

// Konum varsa yakından uzağa (koordinatsız kayıtlar sonda), yoksa ada göre; mesafe yalnızca konumla.
function ordered<T extends Locatable>(items: readonly T[], origin: Coordinates | null): WithDistance<T>[] {
  return origin ? sortByDistance(items, origin) : sortByName(items).map((item) => ({ item, distanceKm: null }));
}

// Seçili bölümün listesi. Bölüm boşsa (içerik şeması boş diziye izin verir) kısa bir boş durum metni.
export function SectionList({ plate, atlas, section }: { plate: number; atlas: AtlasFile; section: Section }) {
  // İl sayfası konum istemez; yalnızca bellekteki son konumu kullanır.
  const { position } = useLocation();
  const { journal } = useJournal();
  if (sectionSize(atlas, section) === 0) {
    return (
      <p className="px-margin pt-5 font-sans text-body text-ink-muted">{strings.province.emptySection}</p>
    );
  }
  const today = todayIso(new Date());
  const withVisits = (type: RecordType, id: string, meta: string) => withVisitsMeta(visitCount(journal, type, id), meta);
  // Lezzetlerin ve ne alınır kayıtlarının konumu yoktur; her zaman ada göre.
  const byDistance = position !== null && section !== 'lezzetler' && section !== 'alinir';
  return (
    <>
      <div className="px-margin pt-4">
        <LabelLine>{byDistance ? strings.sortOrder.byDistance : strings.sortOrder.byName}</LabelLine>
      </div>
      <ul aria-label={strings.sections[section]}>
        {section === 'gezilecek' &&
          ordered(atlas.places, position).map(({ item: place, distanceKm }) => (
            <RecordRow
              key={place.id}
              to={{ name: 'record', plate, type: 'yer', id: place.id }}
              name={place.name}
              icon={<RecordIcon found={{ type: 'yer', record: place }} kindInText />}
              tags={listTags({ type: 'yer', record: place }, today)}
              meta={withVisits('yer', place.id, withDistanceMeta(distanceKm, placeMeta(place)))}
              text={place.why}
              markable
            />
          ))}
        {section === 'lezzetler' &&
          sortByName(atlas.foods).map((food) => (
            <RecordRow
              key={food.id}
              to={{ name: 'record', plate, type: 'lezzet', id: food.id }}
              name={food.name}
              icon={<RecordIcon found={{ type: 'lezzet', record: food }} kindInText />}
              tags={listTags({ type: 'lezzet', record: food }, today)}
              meta={withVisits('lezzet', food.id, foodListMeta(food))}
              text={food.description}
              extra={foodVenuesLine(atlas, food.id)}
              markable
            />
          ))}
        {section === 'mekanlar' &&
          ordered(atlas.venues, position).map(({ item: venue, distanceKm }) => (
            <RecordRow
              key={venue.id}
              to={{ name: 'record', plate, type: 'mekan', id: venue.id }}
              name={venue.name}
              icon={<RecordIcon found={{ type: 'mekan', record: venue }} />}
              tags={listTags({ type: 'mekan', record: venue }, today)}
              meta={withVisits(
                'mekan',
                venue.id,
                withDistanceMeta(distanceKm, venueListMeta(venue, foodsForVenue(atlas, venue))),
              )}
              text={venue.why}
              markable
            />
          ))}
        {section === 'alinir' && sortByName(atlas.buys ?? []).map((buy) => <BuyEntry key={buy.id} buy={buy} />)}
      </ul>
    </>
  );
}

function PreparingState() {
  return (
    <section className="px-margin pt-2">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.province.preparingTitle}</h2>
      <p className="mt-2 font-sans text-body text-ink-muted">{strings.province.preparingBody}</p>
    </section>
  );
}
