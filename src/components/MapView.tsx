import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { AtlasRecordRef } from '../data/atlas/lookup';
import { WITH_APPROXIMATE, isApproximate } from '../data/atlas/position';
import type { Coordinates } from '../lib/distance';
import { entryKey } from '../lib/journal/model';
import { TEXT_SCALES } from '../lib/map/constants';
import { groundPlates, resolveGround, type GroundRequest } from '../lib/map/ground';
import { recordPosition, toMapItems, type MapItem } from '../lib/map/items';
import { circleShape, linePoints, mapScene, type MapCircle, type MapScene } from '../lib/map/scene';
import { scaleBar, type Box, type Frame } from '../lib/map/view';
import { clearZoom, dropLostSelection, isSelected, layoutMap, tapMark, zoomOut, type PlacedMark, type ZoomState } from '../lib/map/zoom';
import { focusMain } from '../lib/overlay';
import { appearanceOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { strings } from '../strings';
import { chipClass } from './Chip';
import { MapGround } from './map/MapGround';
import { MapLegend } from './map/MapLegend';
import { MapMark } from './map/MapMark';
import { useDistrictMaps } from './map/useDistrictMaps';
import { useMapZoom } from './map/useMapZoom';
import { LabelLine } from './Screen';

// Haritadaki kayıt. Çağıran, satırını çizerken gereken alanları (ör. uzaklık) ekleyebilir.
export interface MapEntry {
  readonly plate: number;
  readonly found: AtlasRecordRef;
}

interface MapViewProps<T extends MapEntry> {
  // Yaklaşma ve seçim bellekte bu kimlikle tutulur (ör. "il/23/gezilecek").
  mapId: string;
  // Kayıtları seçen her şey (ör. ilçe, yarıçap, çipler); değişince yaklaşma ve seçim boşalır.
  contextKey: string;
  // Ekranın listesindeki kayıtlar, konumlu ve konumsuz birlikte.
  entries: readonly T[];
  // Kaydın ekrandaki liste satırı (<li>).
  renderRow: (entry: T) => ReactNode;
  // Yaklaşılmamış görünümün kutusu ve yaklaşınca değişmeyen çerçeve (lib/map/view.ts, frameFor).
  baseBox: Box;
  frame: Frame;
  ground: GroundRequest;
  // Taban görünüme dönen düğme. always: yaklaşılmamışken de çizilir. onPress: yaklaşma boşaldıktan sonra.
  baseButton: { label: string; always?: boolean; onPress?: () => void };
  // İl haritasında çizgisi vurgulanacak ilçe; atlastaki adıyla.
  district?: string | null;
  // İl çokgenli altlıkta adı önce yazılacak iller, öncelik sırasıyla.
  namedPlates?: readonly number[];
  // İşaretler simge yerine durak numarası taşır; entries durak sırasındadır.
  numbered?: boolean;
  // Noktaları sırayla bağlayan kesikli çizgi.
  line?: readonly Coordinates[];
  // Kesikli yarıçap dairesi.
  circle?: MapCircle | null;
  // Bulunulan yer; bileşen konumu kendisi okumaz.
  position?: Coordinates | null;
  // Dokunulan düğme kaybolunca odağın gideceği öğe; yoksa ekranın ana bölgesi.
  returnFocusRef?: RefObject<HTMLElement | null>;
}

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;
const NOTE = 'font-sans text-meta text-ink-muted';

function locate<T extends MapEntry>(entry: T) {
  return { name: entry.found.record.name, ...recordPosition(entry.found, WITH_APPROXIMATE), entry };
}
type Located<T extends MapEntry> = ReturnType<typeof locate<T>>;

const keyOf = ({ found: { type, record } }: MapEntry) => entryKey(type, record.id);

// Kayıtların haritası: sayı satırı, sınır çizimi, işaretler ve haritanın altı (denetimler, seçili kayıt, açıklama,
// konumsuz kayıtlar, kaynak). Dört ekranda kullanılır. Kenar boşluğunu kendisi verir; yanına dolgu eklenmez.
// Genişlik ölçülmez: yerler 312 piksellik çerçevede hesaplanır, çizim kapsayıcıya oranlanır.
export function MapView<T extends MapEntry>({
  mapId,
  contextKey,
  entries,
  renderRow,
  baseBox,
  frame,
  ground: request,
  baseButton,
  district,
  namedPlates,
  numbered = false,
  line,
  circle,
  position,
  returnFocusRef,
}: MapViewProps<T>) {
  const { items, unlocated } = toMapItems(entries.map(locate), ({ entry }) => keyOf(entry));
  const [kept, setZoom] = useMapZoom(mapId, contextKey, items.map(({ key }) => key));
  const { prefs } = usePrefs();
  const layout = layoutMap(items, kept, baseBox, frame);
  const { view, marks } = layout;
  const maps = useDistrictMaps(groundPlates(request, view, layout.items.map(({ record }) => record.entry.plate)));
  const ground = resolveGround(request, maps);
  // İl haritası, altlığı belli olunca bir kez yerleşir; öteki haritaların işaretleri altlığı beklemez.
  const waiting = request.type === 'province' && ground.type === 'pending';

  // Altlık beklenirken taban kutu geçicidir; seçim ona göre düşürülmez.
  const zoom = waiting ? kept : dropLostSelection(kept, marks);
  useEffect(() => {
    if (zoom !== kept) {
      setZoom(zoom);
    }
  });

  const zoomOutRef = useRef<HTMLButtonElement>(null);
  // Kümeye dokununca odak "Uzaklaş"a geçer.
  const zoomedIn = useRef(false);
  // Haritada odaklı ya da son dokunulan öğe. Çizimden kalkarsa (dokunuşla ya da konum yenilenince) odak çağıranın
  // öğesine verilir. React, öğeyi kaldırırken "blur" iletmez; o yüzden burada hâlâ yazılıdır.
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const lost = focused.current !== null && !focused.current.isConnected;
    if (lost) {
      focused.current = null;
    }
    if (zoomedIn.current) {
      zoomedIn.current = false;
      zoomOutRef.current?.focus({ preventScroll: true });
    } else if (lost) {
      if (returnFocusRef?.current) {
        returnFocusRef.current.focus({ preventScroll: true });
      } else {
        focusMain();
      }
    }
  });
  // Harita bütünüyle kalkınca da (yenilenen konumda kayıt kalmadı) odak görünüm düğmesine geçer. Ekran da kalkıyorsa
  // düğme çoktan sökülmüştür; odağı yeni ekran alır.
  useLayoutEffect(
    () => () => {
      if (focused.current !== null) {
        returnFocusRef?.current?.focus({ preventScroll: true });
      }
    },
    [returnFocusRef],
  );

  // Duyuru yalnızca yaklaşma dokunuşundan gelir; bağlam değişince boşalır.
  const [announced, setAnnounced] = useState({ contextKey, text: '' });
  if (announced.contextKey !== contextKey) {
    setAnnounced({ contextKey, text: '' });
  }

  const countText = (state: ZoomState) => {
    const next = layoutMap(items, state, baseBox, frame);
    return strings.mapView.countLabel(next.items.length, next.marks.length);
  };
  const changeZoom = (next: ZoomState) => {
    setZoom(next);
    setAnnounced({ contextKey, text: countText(next) });
  };
  const tap = (mark: PlacedMark<Located<T>>) => {
    const next = tapMark(zoom, mark);
    if (mark.action === 'zoom') {
      zoomedIn.current = true;
      changeZoom(next);
    } else {
      setZoom(next);
    }
  };

  const scene = waiting
    ? null
    : mapScene({
        ground,
        view,
        frame,
        marks,
        points: items.map(scenePoint),
        district,
        namedPlates,
        position,
        textScale: TEXT_SCALES[appearanceOf(prefs).textSize],
      });
  const stopOf = numbered ? new Map(entries.map((entry, index) => [keyOf(entry), index + 1])) : null;
  const zoomed = zoom.levels.length > 0;
  return (
    <div
      className="flex flex-col gap-3"
      onFocus={({ target }) => {
        focused.current = target;
      }}
      onBlur={() => {
        focused.current = null;
      }}
    >
      <p aria-live="polite" className="sr-only">
        {announced.text}
      </p>
      {items.length === 0 ? (
        <p className="px-margin font-sans text-body text-ink-muted">{strings.mapView.empty}</p>
      ) : (
        <div className="flex flex-col gap-2 px-margin">
          {/* Altlık beklenirken sayılar ve ölçek henüz belli değildir: satırları boş durur, sonra yerinden oynamaz. */}
          <LabelLine>{waiting ? '\u00a0' : strings.mapView.countLabel(layout.items.length, marks.length)}</LabelLine>
          {/* Yalnızca en boy oranı: yükseklik genişlikten gelir, yaklaşınca değişmez. */}
          <div className="relative" style={{ aspectRatio: `${frame.width} / ${frame.height}` }}>
            {scene === null ? null : (
              <>
                <MapGround
                  scene={scene}
                  frame={frame}
                  line={line ? linePoints(view, line) : null}
                  circle={circle ? circleShape(view, circle) : null}
                />
                {/* İşaretlerden önce: küme sayısının üstüne binmez. */}
                {scene.position ? <PositionDot position={scene.position} frame={frame} /> : null}
                {marks.map((mark) => (
                  <MapMark
                    key={`${mark.action} ${mark.members[0].key}`}
                    left={percent(mark.x, frame.width)}
                    top={percent(mark.y, frame.height)}
                    found={mark.members.map(({ record }) => record.entry.found)}
                    stops={stopOf ? mark.members.map(({ key }) => stopOf.get(key) ?? 0).sort((a, b) => a - b) : undefined}
                    action={mark.action}
                    selected={isSelected(zoom, mark.members)}
                    onTap={() => tap(mark)}
                  />
                ))}
              </>
            )}
          </div>
          <ScaleBarLine bar={waiting ? null : scaleBar(view)} frame={frame} />
        </div>
      )}
      {zoomed || baseButton.always ? (
        <div className="flex flex-wrap gap-2 px-margin">
          {zoomed ? (
            <button
              ref={zoomOutRef}
              type="button"
              onClick={(event) => {
                focused.current = event.currentTarget;
                changeZoom(zoomOut(zoom));
              }}
              className={chipClass(false)}
            >
              {strings.mapView.zoomOut}
            </button>
          ) : null}
          <button
            type="button"
            onClick={(event) => {
              focused.current = event.currentTarget;
              changeZoom(clearZoom(zoom));
              baseButton.onPress?.();
            }}
            className={chipClass(false)}
          >
            {baseButton.label}
          </button>
        </div>
      ) : null}
      <Selection zoom={zoom} items={items} renderRow={renderRow} />
      {items.length > 0 ? (
        <div className="px-margin">
          <MapLegend numbered={numbered} approximate={!numbered && items.some(({ record }) => isApproximate(record.entry.found.record))} />
        </div>
      ) : null}
      {unlocated.length > 0 ? <Unlocated entries={unlocated.map(({ entry }) => entry)} renderRow={renderRow} /> : null}
      {items.length > 0 && ground.type !== 'pending' ? (
        <p className={`px-margin ${NOTE}`}>{ground.type === 'districts' ? strings.mapView.districtSource : strings.map.source}</p>
      ) : null}
    </div>
  );
}

function scenePoint<T extends MapEntry>({ x, y, record: { entry } }: MapItem<Located<T>>) {
  const { type, record } = entry.found;
  return { x, y, plate: entry.plate, district: type === 'lezzet' ? '' : record.district };
}

const POSITION = 'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full';

// Bulunulan yer: iğnelerden küçük, simgesiz, dolu nokta. İşaretlerin altındadır; biri üstüne gelirse yerini halkası
// gösterir. Seçili işaretin halkası mürekkep renginde ve daha küçüktür. Dokunulmaz.
function PositionDot({ position: { x, y, ringed }, frame }: { position: NonNullable<MapScene['position']>; frame: Frame }) {
  // Yalnızca konum (bkz. MapMark).
  const style = { left: percent(x, frame.width), top: percent(y, frame.height) };
  return (
    <>
      {ringed ? (
        // Kenara yakın halka çerçevede kırpılır; sayı satırına ve ölçek çubuğuna taşmaz.
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <span aria-hidden="true" data-map-position-ring="" className={`${POSITION} size-map-position-ring border-[1.5px] border-accent`} style={style} />
        </div>
      ) : null}
      <span aria-hidden="true" data-map-position="" className={`${POSITION} size-map-dot border-2 border-paper bg-accent`} style={style} />
    </>
  );
}

// Çerçevenin altında durur, işaretlerle çakışmaz. Çubuk yokken de satırı boş kalır: yaklaşınca altındakiler oynamaz.
function ScaleBarLine({ bar, frame }: { bar: ReturnType<typeof scaleBar>; frame: Frame }) {
  return (
    <div aria-hidden="true" data-map-scale="" className="flex items-center gap-2 font-sans text-label text-ink">
      {/* Yalnızca uzunluk: çubuk görünümün ölçeğinden hesaplanır. */}
      {bar ? <div className="h-1.5 shrink-0 border-x border-b border-ink" style={{ width: percent(bar.pixels, frame.width) }} /> : null}
      <span>{bar ? strings.mapView.scale(bar.meters) : '\u00a0'}</span>
    </div>
  );
}

interface RowsProps<T extends MapEntry> {
  label: string;
  entries: readonly T[];
  renderRow: (entry: T) => ReactNode;
}

function Rows<T extends MapEntry>({ label, entries, renderRow }: RowsProps<T>) {
  return (
    <ul aria-label={label}>
      {entries.map((entry) => (
        <Fragment key={keyOf(entry)}>{renderRow(entry)}</Fragment>
      ))}
    </ul>
  );
}

// Seçili iğnenin satırı ya da "Bu noktada N kayıt" listesi.
function Selection<T extends MapEntry>({
  zoom: { selection },
  items,
  renderRow,
}: {
  zoom: ZoomState;
  items: readonly MapItem<Located<T>>[];
  renderRow: (entry: T) => ReactNode;
}) {
  if (selection === null) {
    return null;
  }
  const keys = selection.type === 'record' ? [selection.key] : selection.keys;
  const entries = keys.flatMap((key) => items.filter((item) => item.key === key).map(({ record }) => record.entry));
  const { selectedLabel, selectedListLabel, hereLabel } = strings.mapView;
  const [title, listLabel] = selection.type === 'record' ? [selectedLabel, selectedListLabel] : [hereLabel(entries.length), hereLabel(entries.length)];
  return (
    <div>
      <div className="px-margin">
        <LabelLine>{title}</LabelLine>
      </div>
      <Rows label={listLabel} entries={entries} renderRow={renderRow} />
    </div>
  );
}

// Konumu olmayan kayıtlar: düğme satırları açar ve kapatır.
function Unlocated<T extends MapEntry>({ entries, renderRow }: Omit<RowsProps<T>, 'label'>) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const label = strings.mapView.unlocated(entries.length);
  return (
    <div>
      <div className="px-margin">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onClick={() => setOpen(!open)}
          className="min-h-touch-min text-left font-sans text-body font-semibold text-accent"
        >
          {label}
        </button>
      </div>
      {open ? (
        <div id={listId}>
          <Rows label={label} entries={entries} renderRow={renderRow} />
        </div>
      ) : null}
    </div>
  );
}
