import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useMapZoom } from '../components/map/useMapZoom';
import { AddOwnLink } from '../components/AddOwnLink';
import { Picker } from '../components/Picker';
import { RecordIcon } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { Tag } from '../components/Tag';
import { ViewToggle } from '../components/ViewToggle';
import { WITH_APPROXIMATE } from '../data/atlas/position';
import { atlasByPlate } from '../data/atlas/index.ts';
import { countRecords, foodsForVenue, getAtlas, isOwnRecord, sortByName, type AtlasRecordRef } from '../data/atlas/lookup';
import type { AtlasBuy, AtlasFile, ProvinceRecords } from '../data/atlas/types';
import type { Province } from '../data/provinces';
import { useLocation } from '../lib/location/react';
import { recordPoints } from '../lib/map/items';
import { useMapView } from '../lib/mapViewState';
import { Link, useNavigation } from '../lib/navigation';
import { provinceProgress } from '../lib/journal/derived';
import { entryKey, isVisited, todayIso, visitCount } from '../lib/journal/model';
import { useJournal, useReadableJournal } from '../lib/journal/react';
import { provinceStamp } from '../lib/journal/stamps';
import { progressPercent } from '../lib/progress';
import {
  activeSort,
  arrangeRecords,
  districtChoices,
  inDistrict,
  sectionRecords,
  sortChoices,
  type ProvinceSort,
  type SectionGroup,
  type SectionItem,
} from '../lib/provinceSort';
import { chosenDistrict, useProvinceView } from '../lib/provinceViewState';
import { DEFAULT_SECTION, SECTIONS, type Section } from '../lib/route';
import { titleWordStyle } from '../lib/titleFit';
import { formatDateTr, formatPlate, toUpperTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { BuyEntry } from './province/BuyEntry';
import { ProvinceMap } from './province/ProvinceMap';
import {
  foodListMeta,
  foodVenuesLine,
  listTags,
  placeMeta,
  venueListMeta,
  withDistanceMeta,
  withOwnMeta,
  withVisitsMeta,
} from './recordText';

interface ProvinceScreenProps {
  province: Province;
  section: Section;
}

// İldeki bölümler: "Ne alınır" yalnızca kaydı varsa görünür.
function visibleSections(atlas: ProvinceRecords): Section[] {
  return SECTIONS.filter((section) => section !== 'alinir' || sectionSize(atlas, section) > 0);
}

// İl sayfası: başlık, varsa kapak cümlesi ve rozetler, ilerleme, varsa giriş yazısı, bölüm sekmeleri, seçili bölümün
// listesi.
export function ProvinceScreen({ province, section }: ProvinceScreenProps) {
  const atlas = getAtlas(province.plate, useAtlas());
  // İlerleme ve damga satırı yalnızca atlasın kayıtlarını sayar; listelerde kendi eklediğin yerler de vardır.
  const file = getAtlas(province.plate, atlasByPlate);
  return (
    <Screen>
      <ScreenHeader>
        <LabelLine>
          {formatPlate(province.plate)}
          {strings.separator}
          {toUpperTr(province.region)}
        </LabelLine>
        <h1 className="title-word-fit font-serif text-title font-semibold text-ink wrap-anywhere" style={titleWordStyle(province.name)}>
          {province.name}
        </h1>
        {atlas?.tagline ? <p className="font-serif text-hook text-ink italic">{atlas.tagline}</p> : null}
        {atlas?.badges ? (
          <div className="flex flex-wrap gap-x-inline gap-y-1.5">
            {atlas.badges.map((badge) => (
              <Tag key={badge}>{strings.province.badges[badge]}</Tag>
            ))}
          </div>
        ) : null}
        {file ? <ProgressSummary province={province} atlas={file} /> : null}
      </ScreenHeader>
      {atlas ? <ProvinceIntro atlas={atlas} /> : null}
      {atlas ? <ProvinceSections province={province} atlas={atlas} section={section} /> : <PreparingState />}
    </Screen>
  );
}

// İlin giriş yazısı ve "Ne zaman gidilir" satırı; ikisi de yoksa hiçbir şey çizilmez.
function ProvinceIntro({ atlas }: { atlas: ProvinceRecords }) {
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
      <StampLine plate={province.plate} />
    </>
  );
}

// Damgaya kalan ya da damganın tarihi; ilin pasaport sayfasını açar. Defter okunamıyorken çizilmez.
function StampLine({ plate }: { plate: number }) {
  const journal = useReadableJournal();
  if (!journal) {
    return null;
  }
  const { state, date, places, foods } = provinceStamp(journal, plate, atlasByPlate);
  return (
    <Link
      to={{ name: 'passportProvince', plate }}
      className="inline-flex min-h-touch-min items-center self-start font-sans text-body font-semibold text-accent"
    >
      {state === 'stamped'
        ? strings.province.stamped(date && formatDateTr(date))
        : strings.province.stampLeft(places.left, foods.left)}
    </Link>
  );
}

interface ProvinceSectionsProps {
  province: Province;
  atlas: ProvinceRecords;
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
      {section === 'gezilecek' || section === 'mekanlar' ? (
        <AddOwnLink text={strings.ownPlace.add} prefill={{ province: province.plate, type: section === 'gezilecek' ? 'yer' : 'mekan' }} />
      ) : null}
    </>
  );
}

function sectionSize(atlas: ProvinceRecords, section: Section): number {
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

// Seçili bölümün listesi. Bölüm boşsa (içerik şeması boş diziye izin verir) kısa bir boş durum metni.
export function SectionList({ plate, atlas, section }: { plate: number; atlas: ProvinceRecords; section: Section }) {
  if (sectionSize(atlas, section) === 0) {
    return (
      <p className="px-margin pt-5 font-sans text-body text-ink-muted">{strings.province.emptySection}</p>
    );
  }
  if (section === 'alinir') {
    return <BuyList buys={atlas.buys ?? []} />;
  }
  return <RecordSection plate={plate} atlas={atlas} section={section} />;
}

function SortLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-margin pt-4">
      <LabelLine>{children}</LabelLine>
    </div>
  );
}

// "Ne alınır": ilçe ve sıralama seçimi yoktur, her zaman ada göre.
function BuyList({ buys }: { buys: readonly AtlasBuy[] }) {
  return (
    <>
      <SortLabel>{strings.sortOrder.byName}</SortLabel>
      <ul aria-label={strings.sections.alinir}>
        {sortByName(buys).map((buy) => (
          <BuyEntry key={buy.id} buy={buy} />
        ))}
      </ul>
    </>
  );
}

// Kayıtlı bölüm: seçim satırı ve altında seçilen sırayla düz ya da başlıklı liste, istenirse yerine harita.
function RecordSection({ plate, atlas, section }: { plate: number; atlas: ProvinceRecords; section: Section }) {
  // İl sayfası konum istemez; yalnızca bellekteki son konumu kullanır.
  const { position } = useLocation();
  const view = useProvinceView();
  const { sectionViews, setSectionView } = useMapView();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const records = sectionRecords(atlas, section);
  // Seçenekler süzülmemiş listeye bakar; ilçe değişince kaybolmazlar.
  const sorts = sortChoices(records, position !== null);
  const districts = districtChoices(records);
  const sort = activeSort(view.sorts[section], sorts);
  const chosen = chosenDistrict(view, plate, section);
  // Listede olmayan ilçe süzmez: görünmeyen süzgeç listeyi daraltmaz.
  const district = districts.some((option) => option.district === chosen) ? chosen : null;
  // Konumlu kaydı olmayan bölümde (ör. Lezzetler) harita ve görünüm seçimi yoktur.
  const mappable = recordPoints(records, WITH_APPROXIMATE).length > 0;
  const mode = (mappable && sectionViews[section]) || 'list';
  // Haritada sıra yoktur: listelenen birkaç satır ada göredir.
  const groups = arrangeRecords(inDistrict(records, district), mode === 'map' ? 'byName' : sort, position);
  const items = groups.flatMap((group) => group.items);
  // Harita çizilmezken de ilçe değişimi yaklaşmayı boşaltır.
  const mapId = `il/${plate}/${section}`;
  const mapContext = `${mapId}/${district ?? ''}`;
  useMapZoom(mapId, mapContext, items.map(({ found: { type, record } }) => entryKey(type, record.id)));
  const today = todayIso(new Date());
  const sectionName = strings.sections[section];
  const renderRow = (item: SectionItem) => (
    <SectionRow key={item.found.record.id} plate={plate} atlas={atlas} item={item} today={today} />
  );
  return (
    <>
      {districts.length > 0 || sorts.length > 1 || mappable ? (
        <div className="flex flex-wrap gap-x-inline gap-y-3 px-margin pt-4">
          {districts.length > 0 ? (
            <Picker
              label={strings.districts.label}
              value={district ?? ALL_DISTRICTS}
              active={district !== null}
              onChange={(value) => view.setDistrict(plate, section, value === ALL_DISTRICTS ? null : value)}
              options={[
                { value: ALL_DISTRICTS, text: strings.districts.all },
                ...districts.map((option) => ({
                  value: option.district,
                  text: strings.province.districtOption(option.district, option.count),
                })),
              ]}
            />
          ) : null}
          {sorts.length > 1 && mode === 'list' ? (
            <Picker
              label={strings.sortLabel}
              value={sort}
              onChange={(value) => view.setSort(section, value as ProvinceSort)}
              options={sorts.map((option) => ({ value: option, text: strings.sortOptions[option] }))}
            />
          ) : null}
          {mappable ? (
            // Listelerin etiketi üstte olduğu için onların alt kenarına hizalanır.
            <div className="max-w-full self-end">
              <ViewToggle ref={toggleRef} value={mode} onChange={(next) => setSectionView(section, next)} />
            </div>
          ) : null}
        </div>
      ) : null}
      {sorts.length > 1 || mode === 'map' ? null : <SortLabel>{strings.sortOrder.byName}</SortLabel>}
      {mode === 'map' ? (
        <div className="pt-5">
          <ProvinceMap
            key={mapId}
            mapId={mapId}
            contextKey={mapContext}
            plate={plate}
            records={records}
            items={items}
            district={district}
            onShowAll={() => view.setDistrict(plate, section, null)}
            position={position}
            renderRow={renderRow}
            returnFocusRef={toggleRef}
          />
        </div>
      ) : (
        <RecordGroups groups={groups} sectionName={sectionName} renderRow={renderRow} />
      )}
    </>
  );
}

interface RecordGroupsProps {
  groups: readonly SectionGroup[];
  sectionName: string;
  renderRow: (item: SectionItem) => ReactNode;
}

function RecordGroups({ groups, sectionName, renderRow }: RecordGroupsProps) {
  const { journal } = useJournal();
  return (
    <>
      {groups.map(({ key, name, items }) => {
        const rows = items.map(renderRow);
        if (name === null) {
          return (
            <ul key={key} aria-label={sectionName}>
              {rows}
            </ul>
          );
        }
        // Paydalı sayı yalnızca atlasın kayıtlarını sayar; yalnızca kendi yerlerin olan grupta sayı yazılmaz.
        const counted = items.filter(({ found }) => !isOwnRecord(found.record));
        const visited = counted.filter(({ found }) => isVisited(journal, found.type, found.record.id)).length;
        return (
          <Fragment key={key}>
            <div className="px-margin pt-5">
              <LabelLine heading>
                <span aria-hidden="true">{counted.length === 0 ? toUpperTr(name) : strings.province.groupLabel(name, visited, counted.length)}</span>
                <span className="sr-only">{counted.length === 0 ? name : strings.province.groupSpoken(name, visited, counted.length)}</span>
              </LabelLine>
            </div>
            <ul aria-label={strings.province.groupListLabel(sectionName, name)}>{rows}</ul>
          </Fragment>
        );
      })}
    </>
  );
}

// "Tüm ilçeler" seçeneğinin değeri; kayıtlarda ilçe boş olamaz.
const ALL_DISTRICTS = '';

interface SectionRowProps {
  plate: number;
  atlas: ProvinceRecords;
  item: SectionItem;
  today: string;
}

function SectionRow({ plate, atlas, item: { found, distanceKm }, today }: SectionRowProps) {
  const { journal } = useJournal();
  const { type, record } = found;
  return (
    <RecordRow
      to={{ name: 'record', plate, type, id: record.id }}
      name={record.name}
      icon={<RecordIcon found={found} kindInText />}
      tags={listTags(found, today)}
      meta={withOwnMeta(record, withVisitsMeta(visitCount(journal, type, record.id), withDistanceMeta(distanceKm, rowMeta(atlas, found))))}
      text={type === 'lezzet' ? record.description : record.why}
      extra={type === 'lezzet' ? foodVenuesLine(atlas, record.id) : undefined}
      markable
    />
  );
}

function rowMeta(atlas: ProvinceRecords, { type, record }: AtlasRecordRef): string {
  switch (type) {
    case 'yer':
      return placeMeta(record);
    case 'lezzet':
      return foodListMeta(record);
    case 'mekan':
      return venueListMeta(record, foodsForVenue(atlas, record));
  }
}

function PreparingState() {
  return (
    <section className="px-margin pt-2">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.province.preparingTitle}</h2>
      <p className="mt-2 font-sans text-body text-ink-muted">{strings.province.preparingBody}</p>
    </section>
  );
}
