// Sürüm geçmişi (src/data/releases.json): "Yenilikler" ekranının satırları, yeniden eskiye.
// added ve updated sayıları scripts/release-stats.ts ile bulunur.
import { isCalendarDate } from '../lib/journal/model';
import rawReleases from './releases.json';

export interface ReleaseEntry {
  // "1.7.0"
  version: string;
  // Atlas verisinin tarihi: YYYY-AA-GG
  dataDate: string;
  // Yeni ve içeriği değişen kayıt sayısı.
  added: number;
  updated: number;
  notes: string[];
}

const MAX_NOTES = 3;
const MAX_NOTE_LENGTH = 140;
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const FIELDS = ['version', 'dataDate', 'added', 'updated', 'notes'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isNote(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= MAX_NOTE_LENGTH;
}

// Sürümleri sayı olarak karşılaştırır (1.10.0, 1.9.0'dan yenidir); a daha yeniyse sonuç pozitiftir.
function compareVersions(a: string, b: string): number {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number));
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

function parseRelease(item: unknown, index: number): ReleaseEntry {
  const at = `releases[${index}]`;
  if (!isRecord(item)) {
    throw new Error(`${at} bir nesne olmalı`);
  }
  const unknownField = Object.keys(item).find((field) => !FIELDS.includes(field));
  if (unknownField !== undefined) {
    throw new Error(`${at}: tanınmayan alan "${unknownField}"`);
  }
  const { version, dataDate, added, updated, notes } = item;
  if (typeof version !== 'string' || !VERSION_PATTERN.test(version)) {
    throw new Error(`${at}: sürüm X.Y.Z biçiminde olmalı`);
  }
  const where = `${at} (${version})`;
  if (typeof dataDate !== 'string' || !isCalendarDate(dataDate)) {
    throw new Error(`${where}: veri tarihi YYYY-AA-GG biçiminde geçerli bir gün olmalı`);
  }
  if (!isCount(added)) {
    throw new Error(`${where}: added negatif olmayan bir tam sayı olmalı`);
  }
  if (!isCount(updated)) {
    throw new Error(`${where}: updated negatif olmayan bir tam sayı olmalı`);
  }
  if (!Array.isArray(notes) || notes.length > MAX_NOTES || !notes.every(isNote)) {
    throw new Error(`${where}: en çok ${MAX_NOTES} not, her biri 1 ile ${MAX_NOTE_LENGTH} karakter arasında olmalı`);
  }
  return { version, dataDate, added, updated, notes };
}

// Ham veriyi doğrular; bozuk bir satır varsa uygulama sessizce yanlış göstermek yerine hata verir.
export function parseReleases(data: unknown): ReleaseEntry[] {
  if (!Array.isArray(data)) {
    throw new Error('Sürüm geçmişi bir dizi olmalı');
  }
  const result = data.map(parseRelease);
  const seen = new Set<string>();
  result.forEach(({ version }, index) => {
    if (seen.has(version)) {
      throw new Error(`releases[${index}] (${version}): sürüm yineleniyor`);
    }
    seen.add(version);
    if (index > 0 && compareVersions(result[index - 1].version, version) < 0) {
      throw new Error(`releases[${index}] (${version}): satırlar yeniden eskiye sıralı olmalı`);
    }
  });
  return result;
}

export const releases: readonly ReleaseEntry[] = Object.freeze(parseReleases(rawReleases));
