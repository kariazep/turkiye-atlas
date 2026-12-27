// APK izin denetimi (D0-04). Kullanım: npm run check:apk -- <apk yolu> [--list <dosya>]
// Derlenmiş (birleşik manifestli) APK'nın izinlerini "aapt2 dump permissions" ile okur ve izin listesiyle
// (varsayılan: android/izin-listesi.txt) karşılaştırır:
//   - INTERNET ve ACCESS_NETWORK_STATE hiçbir koşulda bulunamaz; listede yazmaları da hatadır;
//   - APK'nın kullandığı her izin listede olmalıdır; listede olup APK'da olmayan izin yalnızca uyarıdır;
//   - APK'nın tanımladığı izinler (permission:) yalnızca gösterilir, listeye bakılmaz: bir izni tanımlamak
//     uygulamaya yetki kazandırmaz; uygulama onu ayrıca kullanıyorsa zaten "uses-permission" olarak denetlenir;
//   - tanınmayan çıktı satırı, boş çıktı ya da hiç kullanılan izin bulunmaması hatadır (çıktı biçimi değişirse
//     denetim sessizce körleşmesin).
// "dump permissions" bazı izin etiketlerini (ör. uses-permission-sdk-m) hiç basmaz; bu yüzden birleşik manifest
// ayrıca "aapt2 dump xmltree" ile okunur: tanınmayan "uses-permission..." öğesi hatadır ve iki kaynaktaki izin
// adları aynı olmalıdır.
// Çıktı biçimlerinin kaynağı: AOSP frameworks/base, tools/aapt2/dump/DumpManifest.cpp ve tools/aapt2/Debug.cpp.
// aapt2, $ANDROID_HOME (yoksa $ANDROID_SDK_ROOT) altındaki en yeni build-tools klasöründen alınır.
// GITHUB_STEP_SUMMARY tanımlıysa özet oraya da yazılır. Ağ kullanmaz.
// Kural ihlalinde 1, kullanım ya da ortam hatasında (APK, liste ya da aapt2 yok) 2 çıkış koduyla biter.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Karşılaştırma harfe duyarlıdır, çünkü Android izin adları harfe duyarlıdır; farklı harfle yazılan ad ağ izni vermez ve listede olmadığı için zaten hata olur.
export const FORBIDDEN_PERMISSIONS = ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE'];

const USE_SUFFIX = String.raw`(?: maxSdkVersion='\d+')?(?: usesPermissionFlags='neverForLocation')?$`;
// "optional-permission" satırı, android:required="false" verilen iznin ikinci satırıdır.
const USED_LINES = [
  new RegExp(String.raw`^uses-permission: name='([^']+)'${USE_SUFFIX}`),
  new RegExp(String.raw`^uses-permission-sdk-23: name='([^']+)'${USE_SUFFIX}`),
  new RegExp(String.raw`^optional-permission: name='([^']+)'${USE_SUFFIX}`),
];
const DEFINED_LINE = /^permission: (\S+)$/;
const PACKAGE_LINE = /^package: (\S+)$/;
// İzne bağlı özellik koşulu; izin adı taşımaz.
const FEATURE_LINE = /^required(?:-not)?-feature='[^']*'$/;

// "aapt2 dump permissions" çıktısını ayrıştırır.
export function parsePermissionDump(text) {
  let packageName = null;
  const used = new Set();
  const defined = new Set();
  const unknownLines = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '' || FEATURE_LINE.test(line)) continue;
    const usedMatch = USED_LINES.map((pattern) => line.match(pattern)).find(Boolean);
    const definedMatch = line.match(DEFINED_LINE);
    const packageMatch = line.match(PACKAGE_LINE);
    if (usedMatch) used.add(usedMatch[1]);
    else if (definedMatch) defined.add(definedMatch[1]);
    else if (packageMatch) packageName = packageMatch[1];
    else unknownLines.push(line);
  }
  return { packageName, used: [...used].sort(), defined: [...defined].sort(), unknownLines, empty: text.trim() === '' };
}

const KNOWN_ELEMENTS = ['uses-permission', 'uses-permission-sdk-23'];
const ELEMENT_LINE = /^E: (.+) \(line=\d+\)$/;
const NAME_ATTRIBUTE = /^A: http:\/\/schemas\.android\.com\/apk\/res\/android:name\(0x01010003\)=(.*)$/;
const STRING_VALUE = /^"(.*)" \(Raw: "\1"\)$/;
const REFERENCE_VALUE = /^@(?:0x[0-9a-f]+|[\w.:]+\/[\w.]+)$/;

// "aapt2 dump xmltree --file AndroidManifest.xml" çıktısından izin öğelerini okur. Okunamayan her şey hatadır.
export function parseManifestTree(text) {
  const names = new Set();
  const references = [];
  const errors = [];
  let root = null;
  // Adı henüz okunmamış izin öğesi.
  let pending = null;
  const closePending = () => {
    if (pending !== null) errors.push(`Manifest ağacında "${pending}" öğesinin android:name değeri okunamadı.`);
    pending = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('E: ')) {
      closePending();
      const match = line.match(ELEMENT_LINE);
      if (!match) {
        errors.push(`Manifest ağacında tanınmayan öğe satırı: ${line}`);
        continue;
      }
      // Android öğe adının ad alanına bakmaz.
      const element = match[1].slice(match[1].lastIndexOf(':') + 1);
      root ??= element;
      if (KNOWN_ELEMENTS.includes(element)) pending = element;
      else if (element.startsWith('uses-permission')) errors.push(`Tanınmayan izin öğesi: ${element}`);
      continue;
    }
    const attribute = pending === null ? null : line.match(NAME_ATTRIBUTE);
    if (!attribute) continue;
    const string = attribute[1].match(STRING_VALUE);
    if (string && string[1] !== '') names.add(string[1]);
    else if (REFERENCE_VALUE.test(attribute[1])) references.push(`${pending}: ${attribute[1]}`);
    else continue;
    pending = null;
  }
  closePending();
  if (root !== 'manifest') errors.push('Manifest ağacı okunamadı: kök "manifest" öğesi bulunamadı.');
  return { names: [...names].sort(), references, errors };
}

// İzin listesi: satır başına bir izin adı; boş satır ve "#" ile başlayan satır yok sayılır.
export function parseAllowList(text) {
  const permissions = new Set();
  const errors = [];
  text.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    if (permissions.has(line)) errors.push(`İzin listesi, satır ${index + 1}: yinelenen izin: ${line}`);
    if (FORBIDDEN_PERMISSIONS.includes(line)) {
      errors.push(`İzin listesi, satır ${index + 1}: yasak izin listeye yazılamaz: ${line}`);
    }
    permissions.add(line);
  });
  return { permissions: [...permissions], errors };
}

// Ayrıştırılmış döküm ile manifest ağacını ve listeyi karşılaştırır.
export function evaluatePermissions(dump, manifest, allowList) {
  const errors = [...allowList.errors, ...manifest.errors];
  for (const name of manifest.names.filter((item) => !dump.used.includes(item))) {
    errors.push(`İzin manifest ağacında var, "dump permissions" çıktısında yok: ${name}`);
  }
  for (const name of dump.used.filter((item) => !manifest.names.includes(item))) {
    errors.push(`İzin "dump permissions" çıktısında var, manifest ağacında yok: ${name}`);
  }
  if (dump.empty) errors.push('aapt2 çıktısı boş.');
  for (const line of dump.unknownLines) errors.push(`Tanınmayan aapt2 satırı: ${line}`);
  if (dump.used.length === 0) {
    errors.push('Kullanılan izin bulunamadı; uygulama konum izni ister, çıktı okunamamış olmalı.');
  }
  for (const name of dump.used) {
    if (FORBIDDEN_PERMISSIONS.includes(name)) errors.push(`Yasak izin APK'da var: ${name}`);
    else if (!allowList.permissions.includes(name)) errors.push(`İzin listede yok: ${name}`);
  }
  const unused = allowList.permissions.filter((name) => !dump.used.includes(name));
  return { errors, unused };
}

// build-tools klasör adlarından en yenisi; "sort -V" gibi sayısal sıralar, ön sürüm (-rcN) asıl sürümden eskidir.
export function pickNewestVersion(names) {
  const key = (name) => {
    const [version, pre] = name.split(/-(.*)/);
    return { parts: version.split('.').map(Number), pre: pre ?? null };
  };
  const compare = (a, b) => {
    const x = key(a);
    const y = key(b);
    for (let i = 0; i < Math.max(x.parts.length, y.parts.length); i += 1) {
      const diff = (x.parts[i] ?? -1) - (y.parts[i] ?? -1);
      if (diff !== 0) return diff;
    }
    if (x.pre === y.pre) return 0;
    if (x.pre === null) return 1;
    if (y.pre === null) return -1;
    return x.pre.localeCompare(y.pre, 'en', { numeric: true });
  };
  return [...names].filter((name) => /^\d+(\.\d+)*(-.+)?$/.test(name)).sort(compare).at(-1) ?? null;
}

const bullets = (items) => (items.length === 0 ? ['(yok)'] : items);

function sections(dump, manifest, result) {
  return [
    ['Kullanılan izinler', dump.used],
    ["APK'nın tanımladığı izinler (listeye bakılmaz)", dump.defined],
    ['Kaynak başvurusuyla yazılmış izin adları (izin adı sayılmaz)', manifest.references],
    ["Uyarı: listede olup APK'da olmayanlar", result.unused],
    ['Hatalar', result.errors],
  ];
}

function textReport(dump, manifest, result, raw) {
  const lines = ['APK izin denetimi', `Paket: ${dump.packageName ?? '(okunamadı)'}`];
  for (const [title, items] of sections(dump, manifest, result)) {
    lines.push('', `${title}:`, ...bullets(items).map((item) => `  ${item}`));
  }
  lines.push('', 'Ham aapt2 çıktısı:', raw.trimEnd());
  lines.push('', result.errors.length === 0 ? 'Sonuç: izinler listeye uygun.' : `Sonuç: ${result.errors.length} hata.`);
  return lines.join('\n');
}

function markdownReport(dump, manifest, result, raw) {
  const lines = ['## APK izin denetimi', '', `Paket: \`${dump.packageName ?? '(okunamadı)'}\``];
  lines.push('', result.errors.length === 0 ? 'Sonuç: izinler listeye uygun.' : `Sonuç: **${result.errors.length} hata.**`);
  for (const [title, items] of sections(dump, manifest, result)) {
    lines.push('', `### ${title}`, '', ...bullets(items).map((item) => `- \`${item}\``));
  }
  lines.push('', '### Ham aapt2 çıktısı', '', '````text', raw.trimEnd(), '````', '');
  return lines.join('\n');
}

// Kullanım ya da ortam hatası: çıkış kodu 2.
class UsageError extends Error {}

const USAGE = 'Kullanım: node scripts/check-apk-permissions.mjs <apk yolu> [--list <dosya>]';

function parseArgs(args) {
  let apk = null;
  let list = fileURLToPath(new URL('../android/izin-listesi.txt', import.meta.url));
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--list' && args[i + 1] !== undefined) {
      i += 1;
      list = args[i];
    } else if (!args[i].startsWith('--') && apk === null) {
      apk = args[i];
    } else {
      throw new UsageError(USAGE);
    }
  }
  if (apk === null) throw new UsageError(USAGE);
  return { apk, list };
}

const isFile = (path) => existsSync(path) && statSync(path).isFile();

function findAapt2() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk) throw new UsageError('aapt2 bulunamadı: ANDROID_HOME (ya da ANDROID_SDK_ROOT) tanımlı değil.');
  const buildTools = join(sdk, 'build-tools');
  const version = existsSync(buildTools) ? pickNewestVersion(readdirSync(buildTools)) : null;
  if (version === null) throw new UsageError(`aapt2 bulunamadı: ${buildTools} altında build-tools sürümü yok.`);
  const aapt2 = join(buildTools, version, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
  if (!isFile(aapt2)) throw new UsageError(`aapt2 bulunamadı: ${aapt2}`);
  return aapt2;
}

function runAapt2(aapt2, args) {
  const run = spawnSync(aapt2, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (run.error || run.status !== 0) {
    throw new UsageError(`aapt2 çalışmadı: ${run.error?.message ?? run.stderr.trim()}`);
  }
  if (run.stderr.trim() !== '') console.error(run.stderr.trimEnd());
  return run.stdout;
}

const appendSummary = (text) => {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
};

function main(args) {
  const { apk, list } = parseArgs(args);
  if (!isFile(apk)) throw new UsageError(`APK bulunamadı: ${apk}`);
  if (!isFile(list)) throw new UsageError(`İzin listesi bulunamadı: ${list}`);
  const aapt2 = findAapt2();
  const output = runAapt2(aapt2, ['dump', 'permissions', apk]);
  const dump = parsePermissionDump(output);
  const manifest = parseManifestTree(runAapt2(aapt2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', apk]));
  const result = evaluatePermissions(dump, manifest, parseAllowList(readFileSync(list, 'utf8')));
  console.log(textReport(dump, manifest, result, output));
  appendSummary(markdownReport(dump, manifest, result, output));
  return result.errors.length === 0 ? 0 : 1;
}

// Testler yalnızca işlevleri içe aktarır; denetim dosya doğrudan çalıştırılınca yapılır.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(error.message);
    appendSummary(['## APK izin denetimi', '', 'Denetim çalışmadı:', '', '````text', error.message, '````', ''].join('\n'));
    process.exitCode = 2;
  }
}
