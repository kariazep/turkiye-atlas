import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent, type Ref } from 'react';
import { chipClass } from '../components/Chip';
import { JournalNotice } from '../components/JournalNotice';
import { useMapZoom } from '../components/map/useMapZoom';
import { Picker } from '../components/Picker';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { useCloseGuard } from '../components/useCloseGuard';
import { useTapGuard } from '../components/useTapGuard';
import { ViewToggle } from '../components/ViewToggle';
import { stopIndex, stopsOf, type Stop } from '../data/atlas/stops';
import { legsOf, linkParts, orderStops } from '../lib/itinerary';
import { isVisited } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { useLocation } from '../lib/location/react';
import { buildMapsRouteUrl } from '../lib/maps';
import { useMapView } from '../lib/mapViewState';
import { routeOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import {
  addStop,
  moveStop,
  removeStops,
  setStart,
  sortStops,
  startOf,
  type RouteContext,
  type RouteStart,
} from '../lib/prefs/savedRoute';
import { toUpperTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { ItineraryMap } from './itinerary/ItineraryMap';
import { routeSummary } from './itinerary/routeText';
import { StopRow, type RouteStop, type Step } from './itinerary/StopRow';
import { StopSheet } from './itinerary/StopSheet';

const text = strings.itinerary;
const STARTS: readonly RouteStart[] = ['here', 'first'];
const BUTTON = 'flex min-h-touch w-full items-center justify-center rounded-full px-margin py-2 text-center font-sans text-body font-semibold';
const PRIMARY = `${BUTTON} bg-accent text-on-accent`;
const OUTLINE = `${BUTTON} border border-accent bg-transparent text-accent active:bg-paper-alt`;
const TEXT_BUTTON = `${BUTTON} text-accent active:bg-paper-alt`;

// Haritanın bellekteki kimliği.
const MAP_ID = 'rotam';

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

// "Rotam": istek listesinden seçilen duraklar, kısa bir sırayla ve Google Haritalar bağlantısıyla. Rota telefonda durur
// (ayarlar.json). Ekran konum istemez; bellekte varsa yalnızca sıralamada kullanır, bağlantıya yazmaz.
export function ItineraryScreen() {
  const { status, notice, journal } = useJournal();
  const source = useAtlas();
  const { prefs, editRoute } = usePrefs();
  const { position } = useLocation();
  const { itineraryView, setItineraryView } = useMapView();

  // Dosyası okunamayan defterde kendi yerlerin bilinmez; bir rota işlemi onları ayar dosyasından kalıcı düşürürdü. Rota
  // okunur, değiştiren düğmeler çizilmez.
  const editable = notice !== 'load-failed';
  const route = routeOf(prefs);
  const start = startOf(route);
  const stops = toRouteStops(stopsOf(route.stops, source));
  const visited = stops.filter(({ found: { type, record } }) => isVisited(journal, type, record.id));
  const context: RouteContext = {
    valid: stopIndex(source),
    sort: (keys, from) => orderStops(stopsOf(keys, source), from === 'here' ? position : null).map(keyOf),
  };

  // Harita çizilmezken de durak listesi değişince yaklaşma boşalır.
  const mapContext = stops.map(keyOf).join(' ');
  useMapZoom(MAP_ID, mapContext, stops.map(keyOf));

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
        editable
          ? (step) => {
              moved.current = { key: stop.key, step };
              void editRoute((saved) => moveStop(saved, stop.key, step, context));
            }
          : undefined
      }
      buttonRef={(step) => buttonRef(stop.key, step)}
    />
  );

  // Defter ve ayarlar okunurken yalnızca başlık: boş rota bir an görünüp kaybolmasın.
  const ready = status === 'ready' && prefs !== null;
  const hasStops = stops.length > 0;
  return (
    <>
      <Screen nav="map">
        <ScreenHeader>
          {ready && hasStops ? <LabelLine>{toUpperTr(routeSummary(stops))}</LabelLine> : null}
          <h1 className="font-serif text-title font-semibold text-ink">{text.title}</h1>
        </ScreenHeader>
        {ready && !editable ? <JournalNotice /> : null}
        {ready ? (
          <div onClickCapture={guardTap}>
            {hasStops ? (
              <>
                <div className="flex flex-wrap items-end gap-x-inline gap-y-3 px-margin pb-5">
                  {editable ? (
                    <>
                      <Picker
                        label={text.startLabel}
                        value={start}
                        options={STARTS.map((value) => ({ value, text: text.starts[value] }))}
                        onChange={(value) => void editRoute((saved) => setStart(saved, value as RouteStart, context))}
                      />
                      <button type="button" onClick={() => void editRoute((saved) => sortStops(saved, context))} className={chipClass(false)}>
                        {text.sort}
                      </button>
                    </>
                  ) : null}
                  <ViewToggle ref={toggleRef} value={itineraryView} onChange={setItineraryView} />
                </div>
                {itineraryView === 'map' ? (
                  <ItineraryMap mapId={MAP_ID} contextKey={mapContext} stops={stops} renderRow={renderRow} toggleRef={toggleRef} />
                ) : (
                  <ol aria-label={text.listLabel} className="border-t border-divider">
                    {stops.map(renderRow)}
                  </ol>
                )}
              </>
            ) : editable ? (
              <p className="px-margin font-sans text-body text-ink">{text.empty}</p>
            ) : null}
            {/* Ekleme düğmesi boş ve dolu rotada aynı öğedir: sayfa kapanınca odak ona döner. */}
            <div className="flex flex-col gap-2 px-margin pt-5">
              {hasStops ? <MapsLinks key="links" stops={stops} fromFirst={start === 'first'} /> : null}
              {editable ? (
                <button
                  key="add"
                  ref={addRef}
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setSheetOpen(true)}
                  className={hasStops ? OUTLINE : PRIMARY}
                >
                  {text.addStops}
                </button>
              ) : null}
              {editable && visited.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    // Düğme kaybolur; odak boşa düşmesin.
                    void editRoute((saved) => removeStops(saved, visited.map(keyOf), context));
                    addRef.current?.focus({ preventScroll: true });
                  }}
                  className={TEXT_BUTTON}
                >
                  {text.removeVisited}
                </button>
              ) : null}
            </div>
            {hasStops ? <p className="px-margin pt-4 pb-margin font-sans text-meta text-ink-muted">{text.straightLine}</p> : null}
          </div>
        ) : null}
      </Screen>
      {sheetOpen && editable ? (
        <StopSheet
          stops={stops}
          onAdd={(key) => void editRoute((saved) => addStop(saved, key, context))}
          onRemove={(key) => void editRoute((saved) => removeStops(saved, [key], context))}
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
      className={PRIMARY}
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
