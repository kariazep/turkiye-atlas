// "Aylık kontrol" iş akışının kuralları: depo herkese açık olduğu için yetki, belirteç, tetikleme ve hazır adımlar sabittir.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const text = readFileSync('.github/workflows/aylik-kontrol.yml', 'utf8');
// Açıklama satırları olmadan.
const code = text.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
// En üst düzeydeki bir anahtarın bloğu.
const block = (key) => new RegExp(`^${key}:\\n((?:(?: .*)?\\n)+)`, 'm').exec(code)[1].trimEnd();
const steps = code.split(/^ {6}- /m).slice(1);
const step = (name) => steps.find((item) => item.startsWith(`name: ${name}\n`));

describe('“Aylık kontrol” iş akışı', () => {
  it('yetkisi yalnızca depoyu okumak ve konu yazmaktır', () => {
    expect(block('permissions')).toBe('  contents: read\n  issues: write');
    expect(code.match(/permissions:/g)).toHaveLength(1);
  });

  it('ayda bir ve elle başlar; gönderim, PR ya da yorum tetiklemesi yoktur', () => {
    expect(block('on').match(/^ {2}\S.*$/gm)).toEqual(['  schedule:', '  workflow_dispatch:']);
    // Tek takvim satırı: ayın 3'ü, 05.17 UTC.
    expect(block('on')).toMatch(/^ {2}schedule:\n {4}- cron: '17 5 3 \* \*'\n {2}workflow_dispatch:$/m);
    expect(code.match(/schedule|cron/g)).toHaveLength(2);
    expect(code).not.toMatch(/push|pull_request|issue_comment|workflow_run/);
  });

  it('kip girdisi seçmelidir ve varsayılanı denemedir', () => {
    expect(block('on')).toMatch(/^ {8}default: deneme\n {8}type: choice\n {8}options:\n {10}- deneme\n {10}- yaz$/m);
  });

  it('ifadeler yalnızca ortam değişkeni tanımındadır; gizli değişken yoktur', () => {
    expect(code.split('\n').filter((line) => line.includes('${{')).map((line) => line.trim())).toEqual([
      'MODE_INPUT: ${{ inputs.mode }}',
      'GITHUB_TOKEN: ${{ github.token }}',
      'GITHUB_TOKEN: ${{ github.token }}',
    ]);
    expect(code).not.toMatch(/secrets/);
  });

  it('belirteç yalnızca konuyu okuyan ve yazan adımdadır; yazan adım yalnızca “yaz” kipinde çalışır', () => {
    const withToken = steps.filter((item) => item.includes('github.token')).map((item) => item.split('\n')[0]);
    expect(withToken).toEqual(['name: Önceki durumu oku', 'name: Konuyu yaz']);
    expect(step('Önceki durumu oku')).toMatch(/issue-command\.mjs read --state "\$OUT\/durum\.json"/);
    expect(step('Konuyu yaz')).toMatch(/^ {8}if: steps\.kip\.outputs\.mode == 'yaz'$/m);
    // Yazan adım, okuyan adımın hangi konuyu gördüğünü aynı dosyadan bilir.
    expect(step('Konuyu yaz')).toMatch(/issue-command\.mjs write --state "\$OUT\/durum\.json" --result "\$OUT\/sonuc\.json"/);
    expect(code.match(/issue-command\.mjs write /g)).toHaveLength(1);
    expect(step('Kipi belirle')).toMatch(/^ {8}id: kip$/m);
  });

  it('hazır adımlar tam SHA ile sabittir; depo kimlik bilgisi bırakmadan alınır', () => {
    const uses = code.match(/uses: .*/g);
    expect(uses).toHaveLength(2);
    for (const line of uses) expect(line).toMatch(/^uses: actions\/(checkout|setup-node)@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    expect(step('Kodu al')).toMatch(/^ {10}persist-credentials: false$/m);
  });

  it('süresi 45 dakikayla sınırlıdır ve aynı anda tek çalışma yürür', () => {
    expect(code.match(/timeout-minutes: .*/g)).toEqual(['timeout-minutes: 45']);
    expect(block('concurrency')).toBe('  group: aylik-kontrol\n  cancel-in-progress: false');
    expect(block('jobs').match(/^ {2}\S+:$/gm)).toHaveLength(1);
  });

  it('paket kurmaz, depoya bir şey göndermez', () => {
    expect(code).not.toMatch(/npm (ci|install|i)\b|npx|\bgit |\bgh |curl|contents: write/);
  });

  it('özet konudan önce, kırmızı kararı en sonda gelir', () => {
    expect(steps.map((item) => /^name: (.*)/.exec(item)[1])).toEqual([
      'Kodu al',
      'Node.js 24 kur',
      'Kipi belirle',
      'Önceki durumu oku',
      'Kayıtları denetle',
      'Özet yaz',
      'Konuyu yaz',
      'Sonucu denetle',
    ]);
    expect(code).not.toMatch(/continue-on-error|always\(\)/);
  });

  it('özet, özet sayfasına ve günlüğe birlikte yazılır; betiğin hatası adımı düşürür', () => {
    expect(step('Özet yaz')).toMatch(/issue-command\.mjs summary --result "\$OUT\/sonuc\.json" \| tee -a "\$GITHUB_STEP_SUMMARY"$/m);
    // shell: bash, boru hattının ilk komutunun hatasını da sayar (pipefail).
    expect(block('jobs')).toMatch(/^ {8}shell: bash$/m);
  });
});
