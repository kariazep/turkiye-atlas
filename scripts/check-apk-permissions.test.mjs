import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  evaluatePermissions,
  parseAllowList,
  parseManifestTree,
  parsePermissionDump,
  pickNewestVersion,
} from './check-apk-permissions.mjs';

const FINE = 'android.permission.ACCESS_FINE_LOCATION';
const COARSE = 'android.permission.ACCESS_COARSE_LOCATION';
const OWN = 'ornek.uygulama.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION';

const clean = [
  'package: ornek.uygulama',
  `uses-permission: name='${COARSE}'`,
  `uses-permission: name='${FINE}'`,
  `permission: ${OWN}`,
  `uses-permission: name='${OWN}'`,
  '',
].join('\n');

const list = (...names) => parseAllowList(names.join('\n'));
// "aapt2 dump xmltree" biçiminde manifest ağacı; öğeler [öğe adı, android:name değeri] çiftidir.
const ANDROID = 'http://schemas.android.com/apk/res/android';
const tree = (...elements) =>
  [
    `N: android=${ANDROID} (line=2)`,
    '  E: manifest (line=2)',
    '    A: package="ornek.uygulama" (Raw: "ornek.uygulama")',
    ...elements.flatMap(([element, name]) => [
      `      E: ${element} (line=3)`,
      `        A: ${ANDROID}:name(0x01010003)=${name.startsWith('@') ? name : `"${name}" (Raw: "${name}")`}`,
    ]),
  ].join('\n');
const treeOf = (...names) => tree(...names.map((name) => ['uses-permission', name]));
// Ağaç verilmezse dökümle aynı izinleri taşır.
const check = (text, allowList = list(COARSE, FINE, OWN), xml = treeOf(...parsePermissionDump(text).used)) =>
  evaluatePermissions(parsePermissionDump(text), parseManifestTree(xml), allowList);

describe('parsePermissionDump', () => {
  it('paket, kullanılan ve tanımlanan izinleri ayırır', () => {
    const dump = parsePermissionDump(clean.replace(/\n/g, '\r\n'));
    expect(dump.packageName).toBe('ornek.uygulama');
    expect(dump.used).toEqual([COARSE, FINE, OWN]);
    expect(dump.defined).toEqual([OWN]);
    expect(dump.unknownLines).toEqual([]);
  });

  it('aapt2 36.0.0 çıktısını eksiksiz tanır', () => {
    const dump = parsePermissionDump(
      [
        'package: ornek.deneme',
        'permission: ornek.deneme.OZEL',
        `uses-permission: name='${FINE}'`,
        "uses-permission: name='ornek.deneme.OZEL'",
        "uses-permission: name='android.permission.WRITE_EXTERNAL_STORAGE' maxSdkVersion='28'",
        "uses-permission: name='android.permission.BLUETOOTH_SCAN' usesPermissionFlags='neverForLocation'",
        "uses-permission: name='android.permission.CAMERA'",
        "optional-permission: name='android.permission.CAMERA'",
        "uses-permission-sdk-23: name='android.permission.VIBRATE' maxSdkVersion='30'",
      ].join('\n'),
    );
    expect(dump.unknownLines).toEqual([]);
    expect(dump.used).toHaveLength(6);
  });

  it('ekleri, sdk-23 satırını, seçimlik izni ve özellik koşulunu tanır', () => {
    const dump = parsePermissionDump(
      [
        "uses-permission: name='a.B' maxSdkVersion='32' usesPermissionFlags='neverForLocation'",
        "  required-feature='x.y'",
        "  required-not-feature='x.z'",
        "optional-permission: name='a.B' maxSdkVersion='32'",
        "uses-permission-sdk-23: name='a.C' maxSdkVersion='30'",
      ].join('\n'),
    );
    expect(dump.used).toEqual(['a.B', 'a.C']);
    expect(dump.unknownLines).toEqual([]);
  });
});

describe('evaluatePermissions', () => {
  it('temiz çıktı geçer', () => {
    expect(check(clean)).toEqual({ errors: [], unused: [] });
  });

  const INTERNET = 'android.permission.INTERNET';

  it('INTERNET listede yazsa da hatadır', () => {
    const text = `${clean}uses-permission: name='${INTERNET}'\n`;
    expect(check(text).errors).toEqual([`Yasak izin APK'da var: ${INTERNET}`]);
    expect(check(text, list(COARSE, FINE, OWN, INTERNET)).errors).toEqual([
      expect.stringContaining('yasak izin listeye yazılamaz'),
      `Yasak izin APK'da var: ${INTERNET}`,
    ]);
  });

  it.each([
    `uses-permission-sdk-23: name='${INTERNET}'`,
    `optional-permission: name='${INTERNET}'`,
    `uses-permission: name='${INTERNET}' maxSdkVersion='28'`,
    `uses-permission: name='${INTERNET}' usesPermissionFlags='neverForLocation'`,
  ])('INTERNET her biçimde yasaktır: %s', (line) => {
    expect(check(`${clean}${line}\n`).errors).toEqual([`Yasak izin APK'da var: ${INTERNET}`]);
  });

  it('ACCESS_NETWORK_STATE yasak değildir; liste kuralına uyar', () => {
    const name = 'android.permission.ACCESS_NETWORK_STATE';
    const text = `${clean}uses-permission: name='${name}'\n`;
    expect(check(text).errors).toEqual([`İzin listede yok: ${name}`]);
    expect(check(text, list(COARSE, FINE, OWN, name))).toEqual({ errors: [], unused: [] });
  });

  it('listede olmayan izin hatadır', () => {
    expect(check(`${clean}uses-permission: name='android.permission.CAMERA'\n`).errors).toEqual([
      'İzin listede yok: android.permission.CAMERA',
    ]);
  });

  it('uses-permission-sdk-23 de sayılır', () => {
    expect(check(`${clean}uses-permission-sdk-23: name='android.permission.CAMERA'\n`).errors).toEqual([
      'İzin listede yok: android.permission.CAMERA',
    ]);
  });

  it("listede olup APK'da olmayan izin uyarıdır, hata değildir", () => {
    const result = check(clean, list(COARSE, FINE, OWN, 'android.permission.VIBRATE'));
    expect(result).toEqual({ errors: [], unused: ['android.permission.VIBRATE'] });
  });

  it('tanınmayan satır hatadır', () => {
    expect(check(`${clean}yeni-izin-turu: name='a.B'\n`).errors).toEqual([
      "Tanınmayan aapt2 satırı: yeni-izin-turu: name='a.B'",
    ]);
    expect(check(`${clean}uses-permission: name='${FINE}' yeniEk='1'\n`).errors).toHaveLength(1);
  });

  it('boş çıktı ve izinsiz çıktı hatadır', () => {
    expect(check('').errors).toEqual(['aapt2 çıktısı boş.', expect.stringContaining('Kullanılan izin bulunamadı')]);
    expect(check('package: ornek.uygulama\n').errors).toEqual([
      expect.stringContaining('Kullanılan izin bulunamadı'),
    ]);
  });
});

describe('manifest ağacı', () => {
  const names = [COARSE, FINE, OWN];

  it('iki kaynak aynıysa temizdir', () => {
    expect(check(clean, undefined, treeOf(...names)).errors).toEqual([]);
  });

  it('dökümde görünmeyen uses-permission-sdk-m ile INTERNET hatadır', () => {
    const xml = `${treeOf(...names)}\n${tree(['uses-permission-sdk-m', 'android.permission.INTERNET']).split('\n').slice(3).join('\n')}`;
    expect(check(clean, undefined, xml).errors).toEqual(['Tanınmayan izin öğesi: uses-permission-sdk-m']);
  });

  it('ad alanlı öğe adı da tanınır', () => {
    const xml = `${treeOf(...names)}\n      E: http://ornek:uses-permission-sdk-m (line=9)`;
    expect(check(clean, undefined, xml).errors).toEqual(['Tanınmayan izin öğesi: uses-permission-sdk-m']);
  });

  it('iki kaynaktan birinde eksik ad hatadır', () => {
    expect(check(clean, undefined, treeOf(...names, 'a.EK')).errors).toEqual([
      'İzin manifest ağacında var, "dump permissions" çıktısında yok: a.EK',
    ]);
    expect(check(clean, undefined, treeOf(COARSE, FINE)).errors).toEqual([
      `İzin "dump permissions" çıktısında var, manifest ağacında yok: ${OWN}`,
    ]);
  });

  it('kaynak başvurusu izin adı sayılmaz, ayrıca gösterilir', () => {
    const manifest = parseManifestTree(tree(['uses-permission', '@0x7f010000']));
    expect(manifest).toEqual({ names: [], references: ['uses-permission: @0x7f010000'], errors: [] });
  });

  it.each(['', 'bambaşka bir çıktı', '  E: application (line=2)'])('okunamayan ağaç hatadır: "%s"', (xml) => {
    expect(check(clean, undefined, xml).errors).toContain('Manifest ağacı okunamadı: kök "manifest" öğesi bulunamadı.');
  });

  it('adı okunamayan izin öğesi ve bozuk öğe satırı hatadır', () => {
    const unreadable = `${treeOf(...names)}\n      E: uses-permission (line=9)\n        A: ${ANDROID}:name(0x01010003)=5`;
    expect(check(clean, undefined, unreadable).errors).toEqual([
      'Manifest ağacında "uses-permission" öğesinin android:name değeri okunamadı.',
    ]);
    expect(check(clean, undefined, `${treeOf(...names)}\n  E: bozuk`).errors).toEqual([
      'Manifest ağacında tanınmayan öğe satırı: E: bozuk',
    ]);
  });
});

describe('komut satırı', () => {
  const script = fileURLToPath(new URL('./check-apk-permissions.mjs', import.meta.url));
  let dir;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'apk-izin-'));
    writeFileSync(join(dir, 'sahte.apk'), '');
  });
  afterAll(() => {
    rmSync(dir, { recursive: true });
  });

  // Android SDK gerektirmez: hepsi aapt2 aranmadan ya da bulunamadan biter.
  const run = (args, summary = '') =>
    spawnSync(process.execPath, [script, ...args], {
      encoding: 'utf8',
      env: { ...process.env, ANDROID_HOME: '', ANDROID_SDK_ROOT: '', GITHUB_STEP_SUMMARY: summary },
    });

  it('argümansız 2 ile çıkar', () => {
    const result = run([]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Kullanım:');
  });

  it('APK yoksa 2 ile çıkar', () => {
    const result = run([join(dir, 'yok.apk')]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('APK bulunamadı');
  });

  it('SDK tanımlı değilse 2 ile çıkar ve çalışma özetine yazar', () => {
    const summary = join(dir, 'ozet.md');
    const result = run([join(dir, 'sahte.apk')], summary);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('aapt2 bulunamadı');
    expect(readFileSync(summary, 'utf8')).toMatch(/## APK izin denetimi[\s\S]*aapt2 bulunamadı/);
  });
});

describe('parseAllowList', () => {
  it('yorum ve boş satırı atlar, boşlukları kırpar', () => {
    expect(parseAllowList(`# başlık\r\n\r\n  ${FINE}  \r\n  # not\r\n`)).toEqual({ permissions: [FINE], errors: [] });
  });

  it('yinelenen satır ve yasak izin hatadır', () => {
    expect(list(FINE, FINE).errors).toEqual([`İzin listesi, satır 2: yinelenen izin: ${FINE}`]);
    expect(list('android.permission.INTERNET').errors).toEqual([
      'İzin listesi, satır 1: yasak izin listeye yazılamaz: android.permission.INTERNET',
    ]);
  });
});

describe('android/izin-listesi.txt', () => {
  // Liste sessizce genişlemesin: yeni izin bu testte de yazılmalıdır.
  it('tam olarak onaylanan beş izni içerir', () => {
    const { permissions, errors } = parseAllowList(
      readFileSync(new URL('../android/izin-listesi.txt', import.meta.url), 'utf8'),
    );
    expect(errors).toEqual([]);
    expect(permissions).not.toContain('android.permission.INTERNET');
    expect([...permissions].sort()).toEqual([
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.USE_LOCATION_BUTTON',
      'tr.kisisel.turkiyeatlasi.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
    ]);
  });
});

describe('pickNewestVersion', () => {
  it('sayısal sıralar ve ön sürümü asıl sürümden eski sayar', () => {
    expect(pickNewestVersion(['9.0.0', '36.0.0', '37.0.0-rc2', '37.0.0-rc10'])).toBe('37.0.0-rc10');
    expect(pickNewestVersion(['37.0.0', '37.0.0-rc10', '36.1.0'])).toBe('37.0.0');
    expect(pickNewestVersion([])).toBeNull();
  });
});
