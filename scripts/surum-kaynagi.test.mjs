// Sürüm adı tek kaynaktan gelir: yayımlanan ad yalnızca "APK derle" başlatılırken girilen version_name'dir.
// Depodaki sabitler ve yayımlanmayan derlemelerin adı yayımlanmış bir sürümle (X.Y.Z) karışmaz.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const readJson = (path) => JSON.parse(read(path));
// Açıklama satırları olmadan.
const workflow = read('.github/workflows/apk.yml').split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
const jobOf = (name) => workflow.split(new RegExp(`^ {2}${name}:$`, 'm'))[1]?.split(/^ {2}\S/m)[0] ?? '';
// İş düzeyindeki ortam değişkeni (6 boşluk girintili).
const jobEnv = (job, key) => job.match(new RegExp(`^ {6}${key}: (.*)$`, 'm'))?.[1];
// Sürüme ya da etikete benzeyen her ad "sayı.sayı" içerir (1.2.3, v0.1.4, 0.1.4-x).
const versionLike = /\d+\.\d+/;
// Kalıbın geçtiği satırlar, baştaki boşluklar olmadan.
const linesWith = (job, pattern) => job.split('\n').filter((line) => pattern.test(line)).map((line) => line.trim());

describe('sürüm numarasının kaynağı', () => {
  it('package.json ve package-lock.json bir sürüm iddia etmez', () => {
    const lock = readJson('package-lock.json');
    expect(readJson('package.json').version).toBe('0.0.0');
    expect(lock.version).toBe('0.0.0');
    expect(lock.packages[''].version).toBe('0.0.0');
  });

  it('Gradle varsayılan sürüm adı uygulamanın yerel derleme adıdır, sürüme benzemez', () => {
    const gradleName = read('android/app/build.gradle').match(/findProperty\('atlasVersionName'\) \?: '([^']*)'/)?.[1];
    const localVersion = read('src/strings.ts').match(/\blocalVersion: '([^']*)'/)?.[1];
    expect(localVersion).toBeDefined();
    expect(gradleName).not.toMatch(versionLike);
    expect(gradleName).toBe(localVersion);
  });

  it('derle işi version_name girilmişse onu, girilmemişse sürüme benzemeyen bir ad kullanır', () => {
    const expression = jobEnv(jobOf('derle'), 'ATLAS_VERSION');
    const match = expression?.match(/^\$\{\{ inputs\.version_name && inputs\.version_name \|\| format\('([^']*)', github\.run_number\) \}\}$/);
    expect(match).toBeTruthy();
    expect(match[1]).toContain('{0}');
    expect(match[1].replace('{0}', '42')).not.toMatch(versionLike);
  });

  it('derle işinde sürüm adı yeniden tanımlanmaz; web derlemesine ve Gradle\'a aynen akar', () => {
    const build = jobOf('derle');
    // Yalnızca iş düzeyindeki env; "$GITHUB_ENV"e yazan satır da sayılır. ATLAS_VERSION_CODE bu kalıba uymaz.
    expect(build.match(/\bATLAS_VERSION(:|=)/g)).toHaveLength(1);
    expect(linesWith(build, /VITE_APP_VERSION(:|=)/)).toEqual(['VITE_APP_VERSION: ${{ env.ATLAS_VERSION }}']);
    expect(linesWith(build, /-PatlasVersionName\b/)).toEqual(['-PatlasVersionName="${ATLAS_VERSION}"']);
  });

  it('yayın adı yalnızca version_name girdisinden gelir', () => {
    const publish = jobOf('imzala-yayimla');
    expect(jobEnv(publish, 'ATLAS_VERSION')).toBe('${{ inputs.version_name }}');
    // Başka bir yerde yeniden tanımlanmaz ya da üzerine yazılmaz.
    expect(publish.match(/ATLAS_VERSION(:|=)/g)).toHaveLength(1);
    // Yayın adımı sürümü başka kaynaktan almaz.
    expect(linesWith(publish, /\bVERSION=/)).toEqual(['VERSION="${ATLAS_VERSION}"']);
  });

  it('sürüm kodu çalışma numarası + 1000 olarak kalır ve Gradle\'a aynen akar', () => {
    const build = jobOf('derle');
    // İlk satır tek hesaptır; ikincisi aynı değeri sonraki adımlara taşır. Başka atama ya da tanım yoktur.
    expect(linesWith(build, /\bATLAS_VERSION_CODE(:|=)/)).toEqual([
      'ATLAS_VERSION_CODE=$(( GITHUB_RUN_NUMBER + 1000 ))',
      'echo "ATLAS_VERSION_CODE=${ATLAS_VERSION_CODE}" >> "$GITHUB_ENV"',
    ]);
    expect(linesWith(build, /-PatlasVersionCode\b/)).toEqual(['-PatlasVersionCode="${ATLAS_VERSION_CODE}" \\']);
  });
});
