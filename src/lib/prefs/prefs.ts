// Cihaz ayarları (ayarlar.json): saf işlevler. Dosya son yedeğin gününü ve o anki defterin özetini, görünüm
// seçimlerini, tanıtımın görüldüğünü, son aramaları ve Rotam'ı (savedRoute.ts), yarışmanın en iyi sonucunu tutar. Son aramalar ve rota kişisel
// içeriktir: yalnızca telefonda durur; dosya yedeğe girmez. Anlaşılmayan içerik hata değildir: geçersiz alan tek başına atılır, bozuk dosya boş ayar
// sayılır, sonraki yazmada dosya baştan yazılır.
import { isCalendarDate, journalContentText, type Journal } from '../journal/model';
import { QUIZ_LENGTH } from '../quiz';
import { foldTr, queryWords } from '../search';
import { EMPTY_ROUTE, parseSavedRoute, type SavedRoute } from './savedRoute';

export interface BackupRecord {
  // Yedeğin alındığı (ya da geri yüklendiği) yerel gün (YYYY-AA-GG).
  readonly on: string;
  // Yedekteki defterin özeti (fingerprint).
  readonly fingerprint: string;
}

// İzinli değerler, Ayarlar'daki çip sırasıyla; ilki varsayılandır.
export const THEMES = ['light', 'dark', 'system'] as const;
export const TEXT_SIZES = ['normal', 'large', 'largest'] as const;
export const CONTRASTS = ['normal', 'high'] as const;
export const MOTIONS = ['normal', 'reduced'] as const;

// "system": telefonun tercihi (lib/appearance.ts çözer).
export type ThemeChoice = (typeof THEMES)[number];
export type TextSize = (typeof TEXT_SIZES)[number];
export type Contrast = (typeof CONTRASTS)[number];
// "normal" telefonun "animasyonları kaldır" ayarını geri açmaz (theme.css).
export type Motion = (typeof MOTIONS)[number];

export interface Appearance {
  readonly theme: ThemeChoice;
  readonly textSize: TextSize;
  readonly contrast: Contrast;
  readonly motion: Motion;
}

export const DEFAULT_APPEARANCE: Appearance = Object.freeze({
  theme: THEMES[0],
  textSize: TEXT_SIZES[0],
  contrast: CONTRASTS[0],
  motion: MOTIONS[0],
});

// Son aramalar: en çok bu kadar metin, her biri kırpılmış ve bu uzunluklar arasında (karakter).
export const MAX_RECENT_SEARCHES = 8;
export const MIN_RECENT_LENGTH = 2;
export const MAX_RECENT_LENGTH = 60;

export interface Prefs {
  readonly schemaVersion: 1;
  readonly backup?: BackupRecord;
  // Bütün değerler varsayılansa yoktur; okurken appearanceOf kullanılır.
  readonly appearance?: Appearance;
  // İlk açılış tanıtımı görüldü.
  readonly introSeen?: true;
  // En yenisi başta; boşsa yoktur, okurken recentSearchesOf kullanılır.
  readonly recentSearches?: readonly string[];
  // Durağı yoksa alan da yoktur; okurken routeOf kullanılır.
  readonly route?: SavedRoute;
  // Yarışmanın en iyi sonucu (0 – QUIZ_LENGTH); hiç bitmiş tur yoksa yoktur, okurken quizBestOf kullanılır.
  readonly quizBest?: number;
}

export const EMPTY_PREFS: Prefs = Object.freeze({ schemaVersion: 1 });

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Seçili görünüm; ayarlar okunmamışken (null) ve seçim yokken varsayılan.
export function appearanceOf(prefs: Prefs | null): Appearance {
  return prefs?.appearance ?? DEFAULT_APPEARANCE;
}

// Görünümü değiştirilmiş ayarlar; bütün değerler varsayılansa alan hiç kalmaz.
export function withAppearance(prefs: Prefs, appearance: Appearance): Prefs {
  const next: Omit<Prefs, 'appearance'> & { appearance?: Appearance } = { ...prefs, appearance };
  const isDefault =
    appearance.theme === DEFAULT_APPEARANCE.theme &&
    appearance.textSize === DEFAULT_APPEARANCE.textSize &&
    appearance.contrast === DEFAULT_APPEARANCE.contrast &&
    appearance.motion === DEFAULT_APPEARANCE.motion;
  if (isDefault) {
    delete next.appearance;
  }
  return next;
}

const NO_SEARCHES: readonly string[] = Object.freeze([]);

// Son aramalar, en yenisi başta; ayarlar okunmamışken (null) ve kayıt yokken boş.
export function recentSearchesOf(prefs: Prefs | null): readonly string[] {
  return prefs?.recentSearches ?? NO_SEARCHES;
}

// Emoji gibi iki birimli karakter ortasından bölünmesin diye uzunluk karakterle ölçülür.
function hasRecentLength(text: string): boolean {
  const { length } = [...text];
  return length >= MIN_RECENT_LENGTH && length <= MAX_RECENT_LENGTH;
}

// Sorgunun saklanacak hâli: kırpılır, uzunsa kesilir; çok kısaysa ya da aranacak sözcüğü yoksa (ör. yalnızca kesme
// işaretleri) null.
export function recentSearchText(query: string): string | null {
  const text = [...query.trim()].slice(0, MAX_RECENT_LENGTH).join('').trim();
  return hasRecentLength(text) && queryWords(text).length > 0 ? text : null;
}

// Katlanmış hâli aynı olanlardan ilki kalır, fazlası kesilir; boş liste alanı kaldırır.
function withRecentSearches(prefs: Prefs, texts: readonly string[]): Prefs {
  const next: Omit<Prefs, 'recentSearches'> & { recentSearches?: readonly string[] } = { ...prefs };
  delete next.recentSearches;
  const byFolded = new Map<string, string>();
  for (const text of texts) {
    const folded = foldTr(text);
    if (!byFolded.has(folded)) {
      byFolded.set(folded, text);
    }
  }
  const kept = [...byFolded.values()].slice(0, MAX_RECENT_SEARCHES);
  return kept.length > 0 ? { ...next, recentSearches: kept } : next;
}

// Sorguyu başa ekler; aynısı varsa başa taşınmış olur. Saklanmayan sorgu ayarları değiştirmez.
export function addRecentSearch(prefs: Prefs, query: string): Prefs {
  const text = recentSearchText(query);
  return text === null ? prefs : withRecentSearches(prefs, [text, ...recentSearchesOf(prefs)]);
}

export function clearRecentSearches(prefs: Prefs): Prefs {
  return withRecentSearches(prefs, []);
}

// Dizi olmayan değer boş listedir; geçersiz öğe tek başına atılır.
function parseRecentSearches(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(hasRecentLength)
    : [];
}

// Rotam; ayarlar okunmamışken (null) ve durak yokken boş rota.
export function routeOf(prefs: Prefs | null): SavedRoute {
  return prefs?.route ?? EMPTY_ROUTE;
}

// Durağı kalmayan rota alanı bütünüyle kaldırır.
export function withRoute(prefs: Prefs, route: SavedRoute): Prefs {
  const next: Omit<Prefs, 'route'> & { route?: SavedRoute } = { ...prefs };
  delete next.route;
  return route.stops.length > 0 ? { ...next, route } : next;
}

// Yarışmanın en iyi sonucu; ayarlar okunmamışken (null) ve hiç oynanmamışken undefined.
export function quizBestOf(prefs: Prefs | null): number | undefined {
  return prefs?.quizBest;
}

function isQuizScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= QUIZ_LENGTH;
}

// Biten turun sonucu; en iyiyi aşmıyorsa ayarlar aynı nesnedir.
export function withQuizScore(prefs: Prefs, score: number): Prefs {
  return isQuizScore(score) && (prefs.quizBest === undefined || score > prefs.quizBest) ? { ...prefs, quizBest: score } : prefs;
}

function parseBackupRecord(value: unknown): BackupRecord | null {
  if (!isObject(value)) {
    return null;
  }
  const { on, fingerprint: hash } = value;
  if (typeof on !== 'string' || !isCalendarDate(on) || typeof hash !== 'string' || !/^[0-9a-f]{8}$/.test(hash)) {
    return null;
  }
  return { on, fingerprint: hash };
}

function oneOf<T extends string>(value: unknown, allowed: readonly [T, ...T[]]): T {
  return allowed.find((item) => item === value) ?? allowed[0];
}

// Geçersiz tek değer varsayılana döner, ötekiler kalır.
function parseAppearance(value: unknown): Appearance {
  if (!isObject(value)) {
    return DEFAULT_APPEARANCE;
  }
  return {
    theme: oneOf(value.theme, THEMES),
    textSize: oneOf(value.textSize, TEXT_SIZES),
    contrast: oneOf(value.contrast, CONTRASTS),
    motion: oneOf(value.motion, MOTIONS),
  };
}

// Alanlar ayrı ayrı okunur: geçersiz alan ötekileri düşürmez, bilinmeyen anahtar yok sayılır. Bozuk metin ve başka
// schemaVersion boş ayardır; hata fırlatmaz.
export function parsePrefs(text: string): Prefs {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return EMPTY_PREFS;
  }
  if (!isObject(value) || value.schemaVersion !== 1) {
    return EMPTY_PREFS;
  }
  const backup = parseBackupRecord(value.backup);
  const prefs: Prefs = {
    schemaVersion: 1,
    ...(backup ? { backup } : {}),
    ...(value.introSeen === true ? { introSeen: true } : {}),
    ...(isQuizScore(value.quizBest) ? { quizBest: value.quizBest } : {}),
  };
  const chosen = withRecentSearches(withAppearance(prefs, parseAppearance(value.appearance)), parseRecentSearches(value.recentSearches));
  return withRoute(chosen, parseSavedRoute(value.route));
}

// Metin bir ayar dosyası mı: JSON, nesne ve schemaVersion 1. parsePrefs bozuk metni boş ayar saydığı için yarım yazılmış
// dosyayı ayırmak buna kalır; alanlara bakılmaz.
export function isPrefsText(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) && value.schemaVersion === 1;
  } catch {
    return false;
  }
}

// Varsayılan görünüm değerleri, boş arama listesi ve boş rota yazılmaz (JSON.stringify undefined alanı atlar).
export function serializePrefs(prefs: Prefs): string {
  const chosen = Object.entries(appearanceOf(prefs)).filter(
    ([key, value]) => value !== DEFAULT_APPEARANCE[key as keyof Appearance],
  );
  const file = {
    schemaVersion: prefs.schemaVersion,
    backup: prefs.backup,
    appearance: chosen.length > 0 ? Object.fromEntries(chosen) : undefined,
    introSeen: prefs.introSeen,
    recentSearches: recentSearchesOf(prefs).length > 0 ? prefs.recentSearches : undefined,
    route: prefs.route,
    quizBest: prefs.quizBest,
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

// FNV-1a 32 bit: metnin UTF-8 baytları üzerinden, 8 küçük onaltılık hane. Baytlar sıra numarasıyla okunur: uzun metinde
// (defterin bütünü, haritanın çizimi) dizinin üzerinde for…of birkaç kat yavaştır.
export function fnv1a(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let hash = 0x811c9dc5;
  for (let index = 0; index < bytes.length; index += 1) {
    hash = Math.imul(hash ^ bytes[index], 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Defterin özeti. Yalnızca "değişti mi" sorusu içindir; güvenlik amacı yoktur. Dosya biçiminin sürümünden bağımsızdır:
// uygulama güncellenince içeriği aynı kalan defter "değişmiş" görünmez.
export function fingerprint(journal: Journal): string {
  return fnv1a(journalContentText(journal));
}

export interface BackupStatus {
  // never: yedek alınmamış; same: defter yedekle aynı; changed: yedekten sonra değişmiş.
  kind: 'never' | 'same' | 'changed';
  // Yedek gününden bugüne takvim günü; never iken 0.
  days: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// İki takvim günü arasındaki fark. Günler UTC gece yarısı sayılır; böylece yaz saati geçişi farkı bozmaz.
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

// today: yerel bugün (todayIso). Telefonun tarihi yedekten gerideyse fark 0 sayılır.
export function backupStatus(prefs: Prefs, journal: Journal, today: string): BackupStatus {
  if (!prefs.backup) {
    return { kind: 'never', days: 0 };
  }
  return {
    kind: prefs.backup.fingerprint === fingerprint(journal) ? 'same' : 'changed',
    days: Math.max(0, daysBetween(prefs.backup.on, today)),
  };
}
