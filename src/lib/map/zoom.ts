// Dokunarak yaklaşma (saf işlevler): yaklaşma yığını, seçim, bunların ömrü ve o anki görünümde çizilecek işaretler.
import { distanceKm } from '../distance.ts';
import { clusterItems, type Mark } from './cluster.ts';
import { LIST_SPREAD_KM } from './constants.ts';
import type { MapItem } from './items.ts';
import { fitBox, pointsBox, toPixel, type Box, type Frame, type MapView } from './view.ts';

// Yaklaşılan küme: üyelerinin kutusu ve anahtarları. Üye sonradan düşse de kutu değişmez; harita kıpırdamaz.
export interface ZoomLevel {
  readonly box: Box;
  readonly keys: readonly string[];
}

// Aynı anda ya tek kayıt seçilidir ya bir kümenin üyeleri listelenir.
export type MapSelection =
  | { readonly type: 'record'; readonly key: string }
  | { readonly type: 'list'; readonly keys: readonly string[] };

export interface ZoomState {
  // Çağıran ekranın bağlam anahtarı (ör. il, bölüm ve ilçe); değişince yığın ve seçim boşalır.
  readonly context: string;
  // Taban görünümün üstündeki düzeyler; boşsa taban çizilir.
  readonly levels: readonly ZoomLevel[];
  readonly selection: MapSelection | null;
}

// Dokununca ne olur: iğne seçilir, kümeye yaklaşılır ya da kümenin üyeleri listelenir.
export type MarkAction = 'select' | 'zoom' | 'list';

export interface PlacedMark<T> extends Mark<MapItem<T>> {
  readonly action: MarkAction;
}

export interface MapLayout<T> {
  readonly view: MapView;
  // O an gösterilen kayıtlar: tabanda hepsi, yaklaşınca yalnızca o kümeninkiler.
  readonly items: readonly MapItem<T>[];
  readonly marks: readonly PlacedMark<T>[];
}

export function emptyZoom(context: string): ZoomState {
  return { context, levels: [], selection: null };
}

const marksIn = <T>(items: readonly MapItem<T>[], view: MapView) => clusterItems(items, (item) => toPixel(view, item));

// Üyelerden ikisi arasında en az listeleme eşiği kadar uzaklık var mı?
function isWide(members: readonly MapItem[]): boolean {
  return members.some((a, i) => members.slice(i + 1).some((b) => distanceKm(a, b) >= LIST_SPREAD_KM));
}

function actionOf<T>(members: readonly MapItem<T>[], frame: Frame): MarkAction {
  if (members.length === 1) {
    return 'select';
  }
  const box = pointsBox(members);
  // Yaklaşınca yine tek işaret çıkacaksa yaklaşmak ilerletmez.
  return box !== null && isWide(members) && marksIn(members, fitBox(box, frame)).length > 1 ? 'zoom' : 'list';
}

// O anki görünüm ve işaretleri. Yaklaşmışken çerçeveye başka kayıt düşse de çizilmez.
export function layoutMap<T>(items: readonly MapItem<T>[], state: ZoomState, baseBox: Box, frame: Frame): MapLayout<T> {
  const level = state.levels.at(-1);
  const view = fitBox(level?.box ?? baseBox, frame);
  const keys = level && new Set(level.keys);
  const shown = keys ? items.filter(({ key }) => keys.has(key)) : items;
  return {
    view,
    items: shown,
    marks: marksIn(shown, view).map((mark) => ({ ...mark, action: actionOf(mark.members, frame) })),
  };
}

// İşarete dokunma. Seçili iğneye ya da açık listenin kümesine yeniden dokununca seçim kalkar.
export function tapMark<T>(state: ZoomState, { members, action }: PlacedMark<T>): ZoomState {
  const keys = members.map(({ key }) => key);
  if (action === 'zoom') {
    const box = pointsBox(members);
    return box === null ? state : { ...state, levels: [...state.levels, { box, keys }], selection: null };
  }
  if (isSelected(state, members)) {
    return { ...state, selection: null };
  }
  return { ...state, selection: action === 'select' ? { type: 'record', key: keys[0] } : { type: 'list', keys } };
}

// İşaret seçili iğne ya da listesi açık küme mi?
export function isSelected({ selection }: ZoomState, members: readonly { readonly key: string }[]): boolean {
  if (selection === null) {
    return false;
  }
  if (selection.type === 'record') {
    return members.length === 1 && members[0].key === selection.key;
  }
  const keys = new Set(selection.keys);
  return members.length === keys.size && members.every(({ key }) => keys.has(key));
}

// Seçim, haritada onu gösteren işaret kaldıkça durur. Taban görünüm değişince (konum yenilendi) seçili iğne bir kümeye
// girebilir, listelenen küme başkasıyla birleşebilir. Değişen bir şey yoksa aynı nesne döner.
export function dropLostSelection(state: ZoomState, marks: readonly PlacedMark<unknown>[]): ZoomState {
  return state.selection === null || marks.some(({ members }) => isSelected(state, members)) ? state : { ...state, selection: null };
}

export function zoomOut(state: ZoomState): ZoomState {
  return { ...state, levels: state.levels.slice(0, -1), selection: null };
}

// Taban görünüme döner.
export function clearZoom(state: ZoomState): ZoomState {
  return emptyZoom(state.context);
}

function keptSelection(selection: MapSelection | null, present: ReadonlySet<string>): MapSelection | null {
  if (selection === null) {
    return null;
  }
  if (selection.type === 'record') {
    return present.has(selection.key) ? selection : null;
  }
  const keys = selection.keys.filter((key) => present.has(key));
  if (keys.length === selection.keys.length) {
    return selection;
  }
  // Tek kayıt kalınca işaret iğneye döner; liste kapanır.
  return keys.length > 1 ? { type: 'list', keys } : null;
}

// Durumu, ekranın o anki bağlamına ve kayıtlarına uydurur. Değişen bir şey yoksa aynı nesne döner.
export function syncZoom(state: ZoomState, context: string, itemKeys: Iterable<string>): ZoomState {
  if (state.context !== context) {
    return emptyZoom(context);
  }
  const present = new Set(itemKeys);
  const firstEmpty = state.levels.findIndex(({ keys }) => !keys.some((key) => present.has(key)));
  if (firstEmpty !== -1) {
    return { ...state, levels: state.levels.slice(0, firstEmpty), selection: null };
  }
  const selection = keptSelection(state.selection, present);
  return selection === state.selection ? state : { ...state, selection };
}
