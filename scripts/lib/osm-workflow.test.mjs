// "Harita verisi çek" iş akışının güvenlik koşulları: başlatıldığı dala yazmaz, izinler en az gerekenle sınırlıdır.
// Gönderim adımı ayrıca sahte git, gh ve node komutlarıyla bash'te çalıştırılır; ağa çıkmaz, depoya dokunmaz.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { districtCommitMessage } from './district-batch.mjs';
import { commitMessage } from './map-batch.mjs';

// Her davranış testi birkaç süreç başlatır; bütün testler aynı anda koşarken bu saniyeler sürebilir.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const SAVE_STEP = '- name: Değiştiyse kaydet, veri dalına gönder ve PR aç';
const PREPARE_STEP = '- name: Kaydedilecekleri belirle';
const DERIVE_STEP = '- name: Türetilen dosyaları üret';
const DERIVE_SCRIPTS = ['scripts/match-osm.ts', 'scripts/apply-lists.ts', 'scripts/coverage.ts'];
const REPORT_SCRIPT = 'scripts/map-report.mjs';
// Türetme adımının komut satırlarının tamamı: listede olmayan ya da değişen her satır kırmızıdır.
const DERIVE_LINES = [
  'if [[ "${MODE_INPUT:-poi}" != "poi" || ! -s out/harita/kaydedilecek.txt ]]; then',
  'exit 0',
  'fi',
  'if ! node scripts/map-report.mjs complete --plates "$PLATES" --results "$RESULTS"; then',
  'echo yarim > out/harita/turetme.txt',
  'echo "::warning title=Türetme atlandı::Çekim tamamlanmadı; türetme atlandı. Biten çekimler yine kaydedilir; pull request elle adım ister."',
  'exit 0',
  'fi',
  'FAILED=""',
  'if ! node scripts/match-osm.ts; then',
  'FAILED="match:osm"',
  'elif ! node scripts/apply-lists.ts; then',
  'FAILED="apply:lists"',
  'elif ! node scripts/coverage.ts; then',
  'FAILED="coverage"',
  'fi',
  'if [[ -n "$FAILED" ]]; then',
  'echo "$FAILED" > out/harita/turetme.txt',
  'echo "::warning title=Türetilen dosyalar üretilemedi::${FAILED} hata verdi. Ham veri yine kaydedilir; pull request elle adım ister."',
  'exit 0',
  'fi',
  `printf '%s\\n' data-raw/kimlik/osm-adaylari.json 'src/data/atlas/*.json' docs/KAPSAM.md >> out/harita/kaydedilecek.txt`,
  'echo tamam > out/harita/turetme.txt',
];
// Atlas için dizin değil dosya deseni verilir: deseni git açar, o klasördeki .ts dosyaları eklenmez.
const DERIVED_PATHS = ['data-raw/kimlik/osm-adaylari.json', 'src/data/atlas/*.json', 'docs/KAPSAM.md'];
const SETTING = 'Allow GitHub Actions to create and approve pull requests';
const GIT_COMMANDS = ['config', 'add', 'diff', 'switch', 'commit', 'push'];
const text = readFileSync('.github/workflows/osm-veri.yml', 'utf8').replace(/\r\n/g, '\n');
// Yorum satırları komut değildir.
const withoutComments = (value) => value.split('\n').filter((line) => !line.trim().startsWith('#'));
const code = withoutComments(text);
const stepText = (marker) => (text.split(marker)[1] ?? '').split('- name:')[0];
const runScript = (step) => (step.split('run: |\n')[1] ?? '').replace(/^ {10}/gm, '');
const saveStep = stepText(SAVE_STEP);
const prepareStep = stepText(PREPARE_STEP);
const script = runScript(saveStep);
const deriveStep = stepText(DERIVE_STEP);
const deriveScript = runScript(deriveStep);

describe('osm-veri.yml izinleri ve gönderimi', () => {
  // YAML ayrıştırıcı doğrudan bağımlılık değildir; yapı metinden, girintiye göre okunur.
  it('tek iş vardır; iş akışı düzeyinde izin yoktur, işin izinleri yalnızca contents ve pull-requests yazmadır', () => {
    const jobs = text.split(/^jobs:$/m)[1];
    expect(jobs.split('\n').filter((line) => /^ {2}[^\s#]/.test(line))).toEqual(['  osm:']);
    expect(text.match(/permissions/g)).toHaveLength(2);
    expect(text).not.toContain('write-all');
    expect(code).toContain('permissions: {}');
    // İşin izin bloğu bir sonraki iş düzeyi anahtara kadardır; boş satır bloğu bitirmez.
    const lines = jobs.split('\n');
    const start = lines.indexOf('    permissions:');
    expect(start).toBeGreaterThan(-1);
    const rest = lines.slice(start + 1);
    const granted = rest
      .slice(0, rest.findIndex((line) => /^ {0,4}[^\s#]/.test(line)))
      .map((line) => line.replace(/#.*$/, '').trim())
      .filter(Boolean);
    expect(granted).toEqual(['contents: write', 'pull-requests: write']);
  });

  it('checkout belirteci git ayarlarında bırakmaz', () => {
    expect(stepText('- name: Kodu al')).toMatch(/^ {10}persist-credentials: false$/m);
  });

  // İzin listesi: listede olmayan her ifade (github['token'], toJSON(github), secrets.* dahil) kırmızıdır.
  it('dosyadaki ifadeler yalnızca bunlardır; belirteç yalnızca gönderim adımının ortamındadır', () => {
    expect(text.split('\n').filter((line) => line.includes('${{')).map((line) => line.trim())).toEqual([
      'group: osm-veri-${{ github.ref }}',
      'MODE_INPUT: ${{ inputs.mode }}',
      'PLATES_INPUT: ${{ inputs.plates }}',
      'PLATE_INPUT: ${{ inputs.plate }}',
      'ISO_INPUT: ${{ inputs.iso }}',
      'GH_TOKEN: ${{ github.token }}',
      "if: ${{ !cancelled() && env.MODE_INPUT == 'ilce' && env.PLATES != '' }}",
      'FETCH_OUTCOME: ${{ steps.fetch.outcome }}',
    ]);
    expect(saveStep.split('run: |\n')[0]).toContain('GH_TOKEN: ${{ github.token }}');
  });

  it('git ve gh yalnızca gönderim adımında, sabit alt komutlarla geçer; başka yoldan yazma yoktur', () => {
    const commands = code.join('\n');
    expect(commands).not.toMatch(/\b(curl|wget)\b/);
    const saveCode = withoutComments(script).join('\n');
    const count = (value, pattern) => (value.match(pattern) ?? []).length;
    // Sözcük tek başına aranır: "setup-git" ve ".git" komut sayılmaz.
    const git = /(?<![-\w.])git(?![-\w.])(.*)/g;
    const gh = /(?<![-\w.])gh(?![-\w.])(.*)/g;
    for (const tool of [git, gh]) expect(count(commands, tool)).toBe(count(saveCode, tool));
    for (const [, rest] of saveCode.matchAll(git)) expect(rest).toMatch(new RegExp(`^ (${GIT_COMMANDS.join('|')})\\b`));
    for (const [, rest] of saveCode.matchAll(gh)) expect(rest).toMatch(/^ (auth setup-git$|pr create )/);
  });

  it('başlatıldığı dala ya da ana dala gönderim yoktur; her gönderim veri dalınadır', () => {
    const pushes = code.filter((line) => /\bgit\b.*\bpush\b/.test(line)).map((line) => line.trim());
    expect(pushes).toEqual(['git push origin "HEAD:refs/heads/veri/${NAME}"']);
    expect(code.join('\n')).not.toContain('HEAD:${GITHUB_REF');
  });

  it('sonuç betikleri gönderimden önce, belirteçsiz ayrı adımda çalışır; hata verirse gönderim yapılmaz', () => {
    expect(text.indexOf(PREPARE_STEP)).toBeGreaterThan(-1);
    expect(text.indexOf(PREPARE_STEP)).toBeLessThan(text.indexOf(SAVE_STEP));
    expect(prepareStep).not.toMatch(/TOKEN|github\.token/);
    expect(withoutComments(script).join('\n')).not.toMatch(/\bnode\b/);
    // Koşul yazılmadığında adım yalnızca öncekiler başarılıysa çalışır.
    for (const step of [prepareStep, saveStep]) expect(step).not.toMatch(/^\s+(if|continue-on-error):/m);
    expect(stepText('- name: Sonucu denetle')).toMatch(/^ {8}if: always\(\)$/m);
  });

  it('türetme adımı listeden sonra, gönderimden önce, belirteçsiz çalışır; git ve gh içermez', () => {
    expect(text.indexOf(DERIVE_STEP)).toBeGreaterThan(text.indexOf(PREPARE_STEP));
    expect(text.indexOf(DERIVE_STEP)).toBeLessThan(text.indexOf(SAVE_STEP));
    expect(deriveStep).not.toMatch(/TOKEN|github\.token|\$\{\{/);
    expect(deriveStep).not.toMatch(/^\s+(if|continue-on-error|env):/m);
    const commands = withoutComments(deriveScript).join('\n');
    expect(commands).not.toMatch(/(?<![-\w.])(git|gh)(?![-\w.])/);
    expect(commands.match(/\bnode [^\s;]+/g)).toEqual([REPORT_SCRIPT, ...DERIVE_SCRIPTS].map((name) => `node ${name}`));
  });

  it('türetme adımı yalnızca izinli satırları çalıştırır; iş akışı dosyalarına yazmaz, paket ya da indirme aracı çağırmaz', () => {
    const lines = withoutComments(deriveScript).map((line) => line.trim()).filter(Boolean);
    expect(lines).toEqual(DERIVE_LINES);
    expect(lines.join('\n')).not.toMatch(/GITHUB_(ENV|OUTPUT|PATH|STEP_SUMMARY)|\b(npm|npx|python3?|curl|wget)\b/);
  });

  // İş akışı "npm ci" çalıştırmaz: türetme betiklerinin import zinciri yalnızca Node'un ve deponun dosyaları olmalı.
  it('türetme betikleri npm paketi istemez', () => {
    const seen = new Set();
    const external = [];
    const visit = (file) => {
      if (seen.has(file) || file.endsWith('.json')) return;
      seen.add(file);
      const source = readFileSync(file, 'utf8');
      const imports = /^\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*?\sfrom\s+)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]/gm;
      for (const [, fixed, dynamic] of source.matchAll(imports)) {
        const target = fixed ?? dynamic;
        if (target.startsWith('.')) visit(normalize(join(dirname(file), target)));
        else if (!target.startsWith('node:')) external.push(`${file}: ${target}`);
      }
    };
    [REPORT_SCRIPT, ...DERIVE_SCRIPTS].forEach(visit);
    expect(seen.size).toBeGreaterThan(DERIVE_SCRIPTS.length);
    expect(external).toEqual([]);
  });

  // Davranışını district-cli.test.mjs sınar; burada uzun çekimden önceki adımda durduğu korunur.
  it('daldan başlatılmadıysa girdi denetimi adımında, çekimden önce durur', () => {
    expect(stepText('- name: Girdileri denetle')).toMatch(/if \[\[ "\$GITHUB_REF_TYPE" != "branch" \]\]; then\n.*\n\s+exit 1\n/);
    expect(text.indexOf('- name: Girdileri denetle')).toBeLessThan(text.indexOf('- name: Harita verisini il il çek'));
  });

  it('kayıt iletileri denetimi atlatan ibareyi taşımaz', () => {
    expect(commitMessage([{ iso: 'TR-23', osm: { ok: true } }])).toBe('Harita verisi: TR-23');
    expect(districtCommitMessage([{ iso: 'TR-79', ok: true }])).toBe('İlçe sınırları: TR-79');
    expect(text).not.toMatch(/\[(skip ci|ci skip|no ci|skip actions|actions skip)\]|skip-checks/i);
  });

  it('hazır adımlar tam commit SHA ile sabittir', () => {
    const uses = code.filter((line) => /\buses:/.test(line));
    // Yeni bir hazır adım varsayılan belirteci alabilir: liste tamdır. Sürüm (SHA) sabitlenmez.
    expect(uses.map((line) => line.match(/uses: ([^@\s]+)/)?.[1])).toEqual(['actions/checkout', 'actions/setup-node']);
    for (const line of uses) expect(line).toMatch(/uses: [\w./-]+@[0-9a-f]{40} # v\d/);
  });
});

describe('osm-veri.yml gönderim adımı (sahte git, gh ve node ile)', () => {
  // Her çağrı günlüğe yazılır: argümanlar NUL ile, çağrılar \x1e ile ayrılır.
  const record = (name) => `#!/bin/sh\nprintf '%s\\0' ${name} "$@" >> "$FAKE_LOG"\nprintf '\\036' >> "$FAKE_LOG"\n`;
  const fakes = {
    git: `${record('git')}if [ "$1" = diff ]; then exit "$FAKE_CHANGED"; fi\n`,
    gh: `${record('gh')}if [ "$1 $2" = "pr create" ]; then echo https://example.invalid/pull/7; exit "$FAKE_PR_STATUS"; fi\n`,
    node: `${record('node')}case "$2" in\n  paths) echo data-raw/osm/23.json ;;\n  commit-message) echo "Harita verisi: TR-23" ;;\nesac\nif [ "$2" = complete ]; then exit "$FAKE_INCOMPLETE"; fi\nif [ "$1" = "$FAKE_FAIL" ]; then exit 1; fi\nexit "$FAKE_NODE_STATUS"\n`,
    // Ağa çıkacak bir komut eklenirse gerçeği çalışmaz, çağrı günlükte görünür.
    curl: record('curl'),
    wget: record('wget'),
  };
  // Sahteler PATH'in başına bash içinde konur (Windows'ta yol biçimi böylece tutar). Konamazsa gerçek
  // komutlar çalışmasın diye betik başlamadan durur.
  const guard = [
    'FAKES=$(cd "$FAKE_BIN" && pwd)',
    'PATH="$FAKES:$PATH"',
    `for TOOL in ${Object.keys(fakes).join(' ')}; do [[ "$(command -v "$TOOL")" == "$FAKES/$TOOL" ]] || exit 97; done`,
    '',
  ].join('\n');

  let dir;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'atlas-gonderim-'));
    mkdirSync(join(dir, 'bin'));
    for (const [name, body] of Object.entries(fakes)) writeFileSync(join(dir, 'bin', name), body, { mode: 0o755 });
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  // Adımın betiğini geçici klasörde, iş akışındaki gibi bash -eo pipefail ile çalıştırır.
  function run(body, env) {
    const log = join(dir, 'log');
    const summary = join(dir, 'summary');
    writeFileSync(log, '');
    writeFileSync(summary, '');
    const result = spawnSync('bash', ['-eo', 'pipefail', '-c', guard + body], {
      encoding: 'utf8',
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        HOME: dir,
        FAKE_BIN: join(dir, 'bin'),
        FAKE_LOG: log,
        FAKE_CHANGED: '1',
        FAKE_PR_STATUS: '0',
        FAKE_NODE_STATUS: '0',
        FAKE_FAIL: '',
        FAKE_INCOMPLETE: '0',
        GITHUB_STEP_SUMMARY: summary,
        GITHUB_REF_NAME: 'is-dali',
        GITHUB_RUN_ID: '555',
        GITHUB_RUN_ATTEMPT: '2',
        GITHUB_SERVER_URL: 'https://github.com',
        GITHUB_REPOSITORY: 'ornek/atlas',
        MODE_INPUT: '',
        OUTCOME_SCRIPT: 'scripts/map-report.mjs',
        PLATES: '23',
        RESULTS: 'out/sonuc.json',
        ...env,
      },
    });
    const calls = readFileSync(log, 'utf8')
      .split('\x1e')
      .filter(Boolean)
      .map((call) => call.split('\0').slice(0, -1));
    return { status: result.status, stdout: result.stdout, summary: readFileSync(summary, 'utf8'), calls };
  }

  // Önceki adımların yazdığı dosyalarla gönderim adımı; derived: türetme adımının sonuç dosyası (null: yazılmadı).
  function save(env, derived = null) {
    mkdirSync(join(dir, 'out/harita'), { recursive: true });
    writeFileSync(join(dir, 'out/harita/kaydedilecek.txt'), 'data-raw/osm/23.json\n');
    writeFileSync(join(dir, 'out/harita/kayit-iletisi.txt'), 'Harita verisi: TR-23\n');
    if (derived !== null) writeFileSync(join(dir, 'out/harita/turetme.txt'), `${derived}\n`);
    return run(script, env);
  }

  const subcommands = (calls) => calls.filter((call) => call[0] === 'git').map((call) => call[1]);
  const others = (calls) => calls.filter((call) => call[0] !== 'git');
  const option = (call, name) => call[call.indexOf(name) + 1];

  it('önceki adım listeyi ve iletiyi yazar; betik hata verirse adım da hata verir', () => {
    const prepare = runScript(prepareStep);
    expect(run(prepare, {}).status).toBe(0);
    expect(readFileSync(join(dir, 'out/harita/kaydedilecek.txt'), 'utf8')).toBe('data-raw/osm/23.json\n');
    expect(readFileSync(join(dir, 'out/harita/kayit-iletisi.txt'), 'utf8')).toBe('Harita verisi: TR-23\n');
    expect(run(prepare, { FAKE_NODE_STATUS: '1' }).status).toBe(1);
  });

  it('dosya değişmediyse gönderim ve pull request yoktur', () => {
    const result = save({ FAKE_CHANGED: '0' });
    expect(result.status).toBe(0);
    expect(subcommands(result.calls)).toEqual(['config', 'config', 'add', 'diff']);
    expect(others(result.calls)).toEqual([]);
    expect(result.summary).toContain('Dosya değişmedi');
  });

  it.each([
    ['', 'main', 'veri/poi-555-2'],
    ['ilce', 'is-dali', 'veri/ilce-555-2'],
  ])('kip "%s": veri dalına gönderir, %s tabanlı pull request açar', (MODE_INPUT, base, branch) => {
    const result = save({ MODE_INPUT, GITHUB_REF_NAME: base }, MODE_INPUT === 'ilce' ? null : 'tamam');
    expect(result.status).toBe(0);
    // Çağrıların tamamı: listede olmayan bir git ya da gh komutu kırmızıdır.
    expect(subcommands(result.calls)).toEqual(['config', 'config', 'add', 'diff', 'switch', 'commit', 'push']);
    // Yalnızca listedeki dosyalar eklenir; "-A" gibi bir ek kırmızıdır.
    expect(result.calls.filter((call) => call[1] === 'add')).toEqual([['git', 'add', '--', 'data-raw/osm/23.json']]);
    expect(result.calls).toContainEqual(['git', 'switch', '-c', branch]);
    expect(result.calls).toContainEqual(['git', 'push', 'origin', `HEAD:refs/heads/${branch}`]);
    expect(others(result.calls)).toEqual([
      ['gh', 'auth', 'setup-git'],
      ['gh', 'pr', 'create', '--base', base, '--head', branch, '--title', 'Harita verisi: TR-23', '--body', expect.any(String)],
    ]);
    const body = option(others(result.calls)[1], '--body');
    expect(body).toContain('https://github.com/ornek/atlas/actions/runs/555');
    expect(body).toContain('Approve workflows to run');
    expect(body).toContain('data-raw/README.md');
    if (MODE_INPUT === 'ilce') {
      expect(body).toContain('ortak sınırı değişen komşularını');
      expect(body).not.toContain('match:osm');
      expect(body).not.toContain('üret');
      expect(result.summary).not.toContain('Türetilen');
    } else {
      for (const part of ['bu çalışmada üretildi', '`npm run match:osm`', '`npm run apply:lists`', '`npm run coverage`', '`npm test`', 'src/data/atlas', 'kırmızı', 'düğmesiz', '`ids.osm`', 'yeniden çalıştır']) {
        expect(body).toContain(part);
      }
      expect(body).not.toContain('üretilemedi');
      expect(body).not.toContain('ortak sınır');
      expect(result.summary).toContain('Türetilen dosyalar üretildi');
    }
    expect(result.summary).toContain(branch);
    expect(result.summary).toContain('https://example.invalid/pull/7');
    expect(result.summary).toContain('onay bekler');
  });

  // Listeyi yazan adım, türetme ve gönderim; gerçek iş akışındaki sırayla, aynı klasörde.
  const chain = (env) => {
    expect(run(runScript(prepareStep), env).status).toBe(0);
    const derive = run(deriveScript, env);
    const list = readFileSync(join(dir, 'out/harita/kaydedilecek.txt'), 'utf8').split('\n').filter(Boolean);
    const resultFile = join(dir, 'out/harita/turetme.txt');
    const derived = existsSync(resultFile) ? readFileSync(resultFile, 'utf8') : null;
    return { derive, list, derived };
  };
  const scripts = (result) => result.calls.map((call) => call.slice(0, 2).join(' '));
  const completeCall = ['node', REPORT_SCRIPT, 'complete', '--plates', '23', '--results', 'out/sonuc.json'];

  it.each(['', 'poi'])('kip "%s": üç komut sırayla çalışır, türetilen yollar listeye ve "git add"e birebir girer', (MODE_INPUT) => {
    const { derive, list, derived } = chain({ MODE_INPUT });
    expect(derive.status).toBe(0);
    expect(derive.calls).toEqual([completeCall, ...DERIVE_SCRIPTS.map((name) => ['node', name])]);
    expect(derive.stdout).not.toContain('::warning');
    expect(derived).toBe('tamam\n');
    expect(list).toEqual(['data-raw/osm/23.json', ...DERIVED_PATHS]);
    const result = run(script, { MODE_INPUT });
    expect(result.status).toBe(0);
    expect(result.calls.filter((call) => call[1] === 'add')).toEqual([['git', 'add', '--', 'data-raw/osm/23.json', ...DERIVED_PATHS]]);
  });

  it.each([
    ['match:osm', 0],
    ['apply:lists', 1],
    ['coverage', 2],
  ])('%s hata verirse sonrakiler çalışmaz, ham veri yine kaydedilir ve pull request elle adımı söyler', (command, index) => {
    const { derive, list, derived } = chain({ FAKE_FAIL: DERIVE_SCRIPTS[index] });
    expect(derive.status).toBe(0);
    expect(scripts(derive)).toEqual([REPORT_SCRIPT, ...DERIVE_SCRIPTS.slice(0, index + 1)].map((name) => `node ${name}`));
    expect(derive.stdout).toContain('::warning title=Türetilen dosyalar üretilemedi::');
    expect(derive.stdout).toContain(command);
    expect(derived).toBe(`${command}\n`);
    expect(list).toEqual(['data-raw/osm/23.json']);

    const result = run(script, {});
    expect(result.status).toBe(0);
    expect(result.calls.filter((call) => call[1] === 'add')).toEqual([['git', 'add', '--', 'data-raw/osm/23.json']]);
    const body = option(others(result.calls)[1], '--body');
    for (const part of [`üretilemedi: \`npm run ${command}\` hata verdi`, 'günlüğü', 'Önce nedeni gider', '`npm run match:osm`', '`npm run apply:lists`', '`npm run coverage`', '`npm test`', '`ids.osm`', 'Wikidata']) {
      expect(body).toContain(part);
    }
    expect(body).not.toContain('bu çalışmada üretildi');
    expect(result.summary).toContain(`Türetilen dosyalar üretilemedi: \`npm run ${command}\``);
  });

  it('çekim tamamlanmadıysa türetme atlanır; biten çekimler kaydedilir ve pull request bunu söyler', () => {
    const { derive, list, derived } = chain({ FAKE_INCOMPLETE: '1' });
    expect(derive.status).toBe(0);
    expect(derive.calls).toEqual([completeCall]);
    expect(derive.stdout).toContain('::warning title=Türetme atlandı::');
    expect(derived).toBe('yarim\n');
    expect(list).toEqual(['data-raw/osm/23.json']);

    const result = run(script, {});
    expect(result.status).toBe(0);
    expect(result.calls.filter((call) => call[1] === 'add')).toEqual([['git', 'add', '--', 'data-raw/osm/23.json']]);
    const body = option(others(result.calls)[1], '--body');
    for (const part of ['Çekim tamamlanmadı; türetme atlandı', '`npm run match:osm`', '`npm run apply:lists`', '`npm run coverage`', '`npm test`']) {
      expect(body).toContain(part);
    }
    expect(body).not.toContain('bu çalışmada üretildi');
    expect(body).not.toContain('nedeni gider');
    expect(result.summary).toContain('Çekim tamamlanmadı; türetme atlandı');
  });

  it('türetme sonucu dosyasının içeriği gövdeye ve özete geçmez', () => {
    const result = save({}, 'beklenmeyen $(curl example.invalid) metin');
    expect(result.status).toBe(0);
    const body = option(others(result.calls)[1], '--body');
    for (const output of [body, result.summary]) expect(output).not.toContain('beklenmeyen');
    expect(body).not.toContain('bu çalışmada üretildi');
    expect(body).toContain('`npm run match:osm`');
  });

  it.each([
    ['ilce kipinde', { MODE_INPUT: 'ilce' }, 'data-raw/ilce/23.json\n'],
    ['kaydedilecek dosya yokken', {}, ''],
  ])('%s türetme çalışmaz, liste değişmez', (_, env, list) => {
    mkdirSync(join(dir, 'out/harita'), { recursive: true });
    writeFileSync(join(dir, 'out/harita/kaydedilecek.txt'), list);
    const result = run(deriveScript, env);
    expect(result.status).toBe(0);
    expect(result.calls).toEqual([]);
    expect(readFileSync(join(dir, 'out/harita/kaydedilecek.txt'), 'utf8')).toBe(list);
    expect(existsSync(join(dir, 'out/harita/turetme.txt'))).toBe(false);
  });

  it('pull request açılamazsa veri dalı kalır, adım hata verir ve ayarı söyler', () => {
    const result = save({ FAKE_PR_STATUS: '1' });
    expect(result.status).toBe(1);
    expect(subcommands(result.calls).filter((name) => name === 'push')).toHaveLength(1);
    expect(result.stdout).toContain('::error title=Pull request açılamadı::');
    for (const output of [result.stdout, result.summary]) {
      expect(output).toContain(SETTING);
      expect(output).toContain('https://github.com/ornek/atlas/compare/is-dali...veri/poi-555-2?expand=1');
    }
  });
});
