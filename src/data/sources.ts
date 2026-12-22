// Kaynak kütüğü: kayıtlardaki her kaynak adının sınıfı ve varsa adresi (src/data/sources.json). Alanların ve
// sınıfların açıklaması: docs/ICERIK.md, bölüm 3. Adresler yalnızca dokunulunca sistem tarayıcısında açılır;
// uygulama hiçbirine kendisi bağlanmaz. Bu dosyayı Node betikleri de (scripts/validate-atlas.ts) içe aktarır;
// JSON'un "type" özniteliği Node için gereklidir.
import rawSources from './sources.json' with { type: 'json' };

export interface SourceEntry {
  name: string;
  // 1: resmî ve birincil; 2: açık veri ve ansiklopedi; 3: basın, rehber, blog, video.
  class: 1 | 2 | 3;
  url?: string;
}

const SOURCES_SCHEMA_VERSION = 1;

// Ziyaretçiyi ya da bağlantının nereden geldiğini izleyen sorgu parametreleri.
const TRACKING_PATTERN =
  /[?&#;](?:utm_\w*|fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|igshid|igsh|mc_cid|mc_eid|si|ref|ref_src)=/i;

// Bağlantı kısaltma hizmetleri; alt alan adları da sayılır (ör. maps.app.goo.gl).
const SHORTENER_HOSTS = [
  'bit.ly',
  't.co',
  'goo.gl',
  'g.co',
  'tinyurl.com',
  'ow.ly',
  'is.gd',
  'v.gd',
  'buff.ly',
  'cutt.ly',
  'rb.gy',
  'rebrand.ly',
  'shorturl.at',
  'lnkd.in',
  'amzn.to',
  'fb.me',
  'youtu.be',
];

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rejectUnknownFields(rec: Rec, allowed: readonly string[], where: string) {
  const unknown = Object.keys(rec).find((field) => !allowed.includes(field));
  if (unknown !== undefined) {
    throw new Error(`${where}: tanınmayan alan "${unknown}"`);
  }
}

function parseUrl(value: unknown, where: string): string {
  const host = typeof value === 'string' && /^https:\/\/\S+$/.test(value) ? hostOf(value) : null;
  if (typeof value !== 'string' || host === null) {
    throw new Error(`${where}: url https:// ile başlayan geçerli bir adres olmalı`);
  }
  if (TRACKING_PATTERN.test(value)) {
    throw new Error(`${where}: url izleme parametresi içermemeli (${value})`);
  }
  if (SHORTENER_HOSTS.some((shortener) => host === shortener || host.endsWith(`.${shortener}`))) {
    throw new Error(`${where}: url kısaltılmış bağlantı olmamalı (${value})`);
  }
  return value;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

// Ham veriyi doğrular; bozuk bir kayıt varsa uygulama sessizce yanlış göstermek yerine hata verir.
export function parseSources(data: unknown): SourceEntry[] {
  if (!isRecord(data)) {
    throw new Error('Kaynak kütüğü bir nesne olmalı');
  }
  rejectUnknownFields(data, ['schemaVersion', 'sources'], 'Kaynak kütüğü');
  if (data.schemaVersion !== SOURCES_SCHEMA_VERSION) {
    throw new Error(`Kaynak kütüğü: şema sürümü ${SOURCES_SCHEMA_VERSION} olmalı`);
  }
  if (!Array.isArray(data.sources)) {
    throw new Error('Kaynak kütüğü: sources bir dizi olmalı');
  }
  const seen = new Set<string>();
  return data.sources.map((item: unknown, index): SourceEntry => {
    const at = `sources[${index}]`;
    if (!isRecord(item)) {
      throw new Error(`${at} bir nesne olmalı`);
    }
    const { name, class: sourceClass, url } = item;
    if (typeof name !== 'string' || name.trim() === '') {
      throw new Error(`${at}: ad boş olmayan bir metin olmalı`);
    }
    const where = `${at} (${name})`;
    if (seen.has(name)) {
      throw new Error(`${where}: ad yineleniyor`);
    }
    seen.add(name);
    rejectUnknownFields(item, ['name', 'class', 'url'], where);
    if (sourceClass !== 1 && sourceClass !== 2 && sourceClass !== 3) {
      throw new Error(`${where}: sınıf 1, 2 ya da 3 olmalı`);
    }
    return url === undefined ? { name, class: sourceClass } : { name, class: sourceClass, url: parseUrl(url, where) };
  });
}

let registry: ReadonlyMap<string, SourceEntry> | undefined;

// Ad → kütük kaydı. İlk çağrıda kurulur, sonra aynı kütük döner.
export function getSourceRegistry(): ReadonlyMap<string, SourceEntry> {
  registry ??= new Map(parseSources(rawSources).map((source) => [source.name, source]));
  return registry;
}
