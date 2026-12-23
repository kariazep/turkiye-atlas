import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type Ref } from 'react';
import type { NavItem } from '../../components/BottomNav';
import { chipClass } from '../../components/Chip';
import { useMapZoom } from '../../components/map/useMapZoom';
import { Picker } from '../../components/Picker';
import { LabelLine, Screen, ScreenHeader } from '../../components/Screen';
import { useCloseGuard } from '../../components/useCloseGuard';
import { useTapGuard } from '../../components/useTapGuard';
import { ViewToggle } from '../../components/ViewToggle';
import { stopsOf, type Stop } from '../../data/atlas/stops';
import { legsOf, linkParts } from '../../lib/itinerary';
import { isVisited } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { buildMapsRouteUrl } from '../../lib/maps';
import { useMapView } from '../../lib/mapViewState';
import {
  addStop,
  moveStop,
  removeStops,
  setStart,
  sortStops,
  startOf,
  type RouteContext,
  type RouteStart,
  type SavedRoute,
} from '../../lib/prefs/savedRoute';
import { toUpperTr } from '../../lib/turkish';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { PointsLink } from '../export/PointsLink';
import { ItineraryMap } from './ItineraryMap';
import { OUTLINE_BUTTON, PLAIN_BUTTON, PRIMARY_BUTTON } from './buttonClasses';
import { routeSummary } from './routeText';
import { StopRow, type RouteStop, type Step } from './StopRow';
import { StopSheet } from './StopSheet';

const text = strings.itinerary;
const STARTS: readonly RouteStart[] = ['here', 'first'];

const now = () => Date.now();
const keyOf = ({ key }: Stop) => key;

function toRouteStops(stops: readonly Stop[]): RouteStop[] {
  const legs = legsOf(stops);
  return stops.map((stop, index) => ({
    ...stop,
    number: index + 1,
    isLast: index === stops.length - 1,
    legKm: legs[index],
    entersProvince: index > 0 && stops[index - 1].plate !== stop.plate,
  }));
}

interface RouteEditorProps {
  nav: NavItem;
  // Ekranın başlığı (h1).
  heading: ReactNode;
  // null: yazılmaz.
  emptyText: string | null;
  // Haritanın bellekteki kimliği.
  mapId: string;
  // false: rota henüz okunmadı, yalnızca başlık çizilir.
  ready: boolean;
  // Başlığın altında (ör. okunamayan defterin bildirimi).
  notice?: ReactNode;
  route: SavedRoute;
  context: RouteContext;
  // Rotayı verilen işlemle değiştirip saklar; yoksa rota yalnızca okunur, değiştiren düğmeler çizilmez.
  onEdit?: (edit: (route: SavedRoute) => SavedRoute) => void;
  // Durakların harita noktası kümesi (export/setIds.ts); yoksa “Noktaları paylaş” çizilmez.
  pointsSet?: string;
  // Düğmelerin sonuna, yalnızca durak varken çizilir.
  action?: ReactNode;
}

// Rota ekranının tamamı: istek listesinden seçilen duraklar, kısa bir sırayla ve Google Haritalar bağlantısıyla. Rotanın
// nerede durduğunu bilmez; Rotam da gezinin rotası da budur.
export function RouteEditor({ nav, heading, emptyText, mapId, ready, notice, route, context, onEdit, pointsSet, action }: RouteEditorProps) {
  const { journal } = useJournal();
  const source = useAtlas();
  const { itineraryView, setItineraryView } = useMapView();

  const start = startOf(route);
  const stops = toRouteStops(stopsOf(route.stops, source));
  const visited = stops.filter(({ found: { type, record } }) => isVisited(journal, type, record.id));

  // Harita çizilmezken de durak listesi değişince yaklaşma boşalır.
  const mapContext = stops.map(keyOf).join(' ');
  useMapZoom(mapId, mapContext, stops.map(keyOf));

  const toggleRef = useRef<HTMLButtonElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { start: onSheetClosing } = useCloseGuard(now);
  const onSheetClosed = useCallback(() => setSheetOpen(false), []);

  // Taşınan durağın satırı yer değiştirir; odak aynı düğmesine geri verilir. Düğme uçta pasifleştiyse öteki düğmeye,
  // satır haritada kapandıysa görünüm düğmesine.
  const moveButtons = useRef(new Map<string, HTMLButtonElement>());
  const moved = useRef<{ key: string; step: Step } | null>(null);
  // Sırayı en son değiştiren işlem bir taşımaysa taşınan durak.
  const lastMoved = useRef<string | null>(null);
  useLayoutEffect(() => {
    lastMoved.current = moved.current?.key ?? null;
  }, [mapContext]);
  useLayoutEffect(() => {
    if (moved.current === null) {
      return;
    }
    const { key, step } = moved.current;
    moved.current = null;
    const isAtEnd = stops.at(step === -1 ? 0 : -1)?.key === key;
    (moveButtons.current.get(`${key} ${isAtEnd ? -step : step}`) ?? toggleRef.current)?.focus({ preventScroll: true });
  });
  const buttonRef = (key: string, step: Step): Ref<HTMLButtonElement> => (node) => {
    const id = `${key} ${step}`;
    if (node) {
      moveButtons.current.set(id, node);
    } else {
      moveButtons.current.delete(id);
    }
  };

  // Duraklar değişince satırlar ve alttaki düğmeler kayar: çift dokunuşun ikincisi parmağın altına gelene işlemesin.
  // Taşınan durağın düğmeleri parmağın altından gitmiştir; onlara dokunuş bilerektir, arka arkaya taşınabilir.
  const isArmed = useTapGuard(mapContext, now, false);
  const isOnMoved = (target: Node) =>
    ([-1, 1] as const).some((step) => moveButtons.current.get(`${lastMoved.current} ${step}`)?.contains(target));
  const guardTap = (event: MouseEvent) => {
    if (event.detail !== 0 && !isArmed() && !isOnMoved(event.target as Node)) {
      // Bağlantıyı tarayıcı da açmasın.
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const renderRow = (stop: RouteStop) => (
    <StopRow
      key={stop.key}
      stop={stop}
      onMove={
        onEdit &&
        ((step) => {
          moved.current = { key: stop.key, step };
          onEdit((saved) => moveStop(saved, stop.key, step, context));
        })
      }
      buttonRef={(step) => buttonRef(stop.key, step)}
    />
  );

  const hasStops = stops.length > 0;
  return (
    <>
      <Screen nav={nav}>
        <ScreenHeader>
          {ready && hasStops ? <LabelLine>{toUpperTr(routeSummary(stops))}</LabelLine> : null}
          {heading}
        </ScreenHeader>
        {ready ? notice : null}
        {ready ? (
          <div onClickCapture={guardTap}>
            {hasStops ? (
              <>
                <div className="flex flex-wrap items-end gap-x-inline gap-y-3 px-margin pb-5">
                  {onEdit ? (
                    <>
                      <Picker
                        label={text.startLabel}
                        value={start}
                        options={STARTS.map((value) => ({ value, text: text.starts[value] }))}
                        onChange={(value) => onEdit((saved) => setStart(saved, value as RouteStart, context))}
                      />
                      <button type="button" onClick={() => onEdit((saved) => sortStops(saved, context))} className={chipClass(false)}>
                        {text.sort}
                      </button>
                    </>
                  ) : null}
                  <ViewToggle ref={toggleRef} value={itineraryView} onChange={setItineraryView} />
                </div>
                {itineraryView === 'map' ? (
                  <ItineraryMap mapId={mapId} contextKey={mapContext} stops={stops} renderRow={renderRow} toggleRef={toggleRef} />
                ) : (
                  <ol aria-label={text.listLabel} className="border-t border-divider">
                    {stops.map(renderRow)}
                  </ol>
                )}
              </>
            ) : emptyText !== null ? (
              <p className="px-margin font-sans text-body text-ink">{emptyText}</p>
            ) : null}
            {/* Ekleme düğmesi boş ve dolu rotada aynı öğedir: sayfa kapanınca odak ona döner. */}
            <div className="flex flex-col gap-2 px-margin pt-5">
              {hasStops ? <MapsLinks key="links" stops={stops} fromFirst={start === 'first'} /> : null}
              {hasStops && pointsSet !== undefined ? <PointsLink key="points" set={pointsSet} /> : null}
              {onEdit ? (
                <button
                  key="add"
                  ref={addRef}
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setSheetOpen(true)}
                  className={hasStops ? OUTLINE_BUTTON : PRIMARY_BUTTON}
                >
                  {text.addStops}
                </button>
              ) : null}
              {onEdit && visited.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    // Düğme kaybolur; odak boşa düşmesin.
                    onEdit((saved) => removeStops(saved, visited.map(keyOf), context));
                    addRef.current?.focus({ preventScroll: true });
                  }}
                  className={PLAIN_BUTTON}
                >
                  {text.removeVisited}
                </button>
              ) : null}
              {hasStops ? action : null}
            </div>
            {hasStops ? <p className="px-margin pt-4 pb-margin font-sans text-meta text-ink-muted">{text.straightLine}</p> : null}
          </div>
        ) : null}
      </Screen>
      {sheetOpen && onEdit ? (
        <StopSheet
          stops={stops}
          onAdd={(key) => onEdit((saved) => addStop(saved, key, context))}
          onRemove={(key) => onEdit((saved) => removeStops(saved, [key], context))}
          onClosing={onSheetClosing}
          onClosed={onSheetClosed}
        />
      ) : null}
    </>
  );
}

// Rotanın Google Haritalar bağlantısı; bir bağlantıya sığmayan rotada bölüm başına bir tane.
function MapsLinks({ stops, fromFirst }: { stops: readonly RouteStop[]; fromFirst: boolean }) {
  const parts = linkParts(stops);
  const links = parts.map(({ from, to, stops: part }, index) => (
    <a
      key={from}
      // Başlangıç yalnızca ilk bölümde yazılır; sonrakiler bulunulan yerden başlar.
      href={buildMapsRouteUrl(part, fromFirst && index === 0)}
      target="_blank"
      rel="noopener noreferrer"
      className={PRIMARY_BUTTON}
    >
      {parts.length === 1 ? text.openInMaps : text.linkPart(index + 1, from, to)}
    </a>
  ));
  return parts.length === 1 ? (
    links
  ) : (
    <div role="group" aria-label={text.openInMaps} className="flex flex-col gap-2">
      {links}
    </div>
  );
}
