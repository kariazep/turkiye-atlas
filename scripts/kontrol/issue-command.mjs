// İş akışının adımları: aylık kontrolün konusunu okur ve yazar. Denetimler bu iki adımın arasında, belirteçsiz çalışır (run.mjs).
// Kullanım: node scripts/kontrol/issue-command.mjs <adım>
//   mode                                      kipi yazar: "mode=deneme" ya da "mode=yaz"
//   read --state <dosya>                      konudan önceki durumu ve işaretli kutuları alır, denetimlerin girdisini yazar;
//                                             hangi konuyu gördüğünü yazma adımı için aynı dosyaya ekler
//   summary --result <dosya>                  çalışmanın özet sayfasını yazar
//   write --state <dosya> --result <dosya>    konuyu günceller ya da açar, ayın yorumunu ekler; yalnızca "yaz" kipinde.
//                                             Okuma adımının gördüğü konu değiştiyse hiçbir şey yazmaz, hata verir
//   check --result <dosya>                    iki ağ denetimi de hiç yanıt almadıysa hata verir
// Ortam: GITHUB_EVENT_NAME, MODE_INPUT; read ve write için ayrıca GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createGitHub } from './github.mjs';
import { issueBody, issueComment, issueTitle, runSummary, stateInput, tickedMarks } from './issue.mjs';
import { findStateLine } from './state.mjs';

// Hatanın metni günlükte yeni satır açamasın: iş akışı günlüğünde satır başı komut sayılabilir.
const oneLine = (text) => text.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');

// Takvimli çalışmada girdi yoktur, konu yazılır. Elle başlatmada yalnızca tam "yaz" yazar; başka her şey denemedir.
export function resolveMode({ event, input }) {
  if (event === 'schedule') return 'yaz';
  return event === 'workflow_dispatch' && input === 'yaz' ? 'yaz' : 'deneme';
}

// Durumun okunduğu konu: açık olan; yoksa en son kapatılan, yalnızca okunarak. ref: konunun durum dosyasındaki izi.
function sourceOf({ open, closed }) {
  const issue = open ?? closed;
  return issue === null ? { body: null, ref: null } : { body: issue.body, ref: { number: issue.number, open: open !== null } };
}

// { state, checked, issue }: ilk ikisi denetimlerin girdisi, issue yazma adımınındır.
export async function readIssue(github) {
  if (!(await github.hasIssues())) throw new Error('Depoda konular (Issues) kapalı. Settings → General → Features altından açılır.');
  const { body, ref } = sourceOf(await github.findIssues());
  return { ...stateInput(body), issue: ref };
}

const refText = (ref) => (ref === null ? 'yok' : `${ref.open ? 'açık' : 'kapalı'} #${ref.number}`);

// Sonuç, okuma adımının gördüğü konunun durumundan kurulmuştur. O açık konu artık yoksa ya da durumu hiç okunmamış bir konu
// varsa (kapatılmış ya da yeniden açılmış olabilir, GitHub listeyi eksik vermiş olabilir) yazmak "baktım"ları ezerdi.
function requireSameIssue(seen, found) {
  const { body, ref } = sourceOf(found);
  if (ref?.number === seen?.number && ref?.open === seen?.open) return;
  const nothingToLose = !seen?.open && (body === null || findStateLine(body) === null);
  if (nothingToLose) return;
  throw new Error(
    `Konu, önceki durum okunduktan sonra değişti (okunan: ${refText(seen)}, şimdi: ${refText(ref)}). Hiçbir şey yazılmadı. Çalışmayı yeniden başlat: durum baştan okunur.`,
  );
}

/**
 * Sonucu konuya yazar: önce gövde, sonra yorum, sonra "yorum yazıldı" işaretli gövde. Bir adım başarısızsa sonrakiler yapılmaz;
 * aynı ay yeniden başlatılınca yorum yalnızca eksikse yazılır. seen: okuma adımının gördüğü konu (readIssue, issue).
 */
export async function writeIssue(github, seen, result, log) {
  const found = await github.findIssues();
  requireSameIssue(seen, found);
  const { open } = found;
  // Denetimler sürerken işaretlenen kutular, satırları yeni gövdede de aynıysa korunur; gelecek çalışma onları gövdeden okur.
  // Satır bu ay değiştiyse ya da sınırın dışında kaldıysa işaret düşer, satır yeniden sorulur.
  const ticked = open === null ? new Set() : tickedMarks(open.body);
  const { month, state } = result;
  const title = issueTitle(result);
  const commented = { ...result, state: { ...state, next: { ...state.next, commented: month } } };
  // İki gövde de ilk istekten önce kurulur: sığmıyorsa hiçbir şey yazılmaz.
  const bodies = [result, commented].map((version) => issueBody(version, ticked));

  let number = open?.number;
  if (open === null) {
    await github.ensureLabel();
    number = await github.createIssue({ title, body: bodies[0] });
    log(`Konu açıldı: #${number}`);
  } else {
    await github.updateIssue(number, { title, body: bodies[0] });
    log(`Konu güncellendi: #${number}`);
  }

  if (state.next.commented === month) {
    log('Bu ayın yorumu daha önce yazılmış.');
    return;
  }
  // Hiç yanıt alınmadıysa yorumun sayıları bir şey söylemez. Yazılmaz; aynı ay yeniden başlatılınca tamamlanır.
  if (result.nothingAnswered) {
    log('Hiç yanıt alınmadığı için yorum yazılmadı.');
    return;
  }
  await github.addComment(number, issueComment(result));
  await github.updateIssue(number, { title, body: bodies[1] });
  log('Ayın yorumu yazıldı.');
}

// Komutun tamamı. Ortam, ağ ve çıktı testlerde dışarıdan verilir.
export async function runIssueCommand(argv, { env = process.env, fetchImpl = fetch, log = console.log } = {}) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { state: { type: 'string' }, result: { type: 'string' } },
  });
  const [step] = positionals;
  const mode = resolveMode({ event: env.GITHUB_EVENT_NAME, input: env.MODE_INPUT });
  const required = (name) => {
    if (!values[name]) throw new Error(`--${name} verilmeli`);
    return values[name];
  };
  const readJson = (name) => JSON.parse(readFileSync(required(name), 'utf8'));
  const readResult = () => readJson('result');
  const readSeenIssue = () => {
    const { issue } = readJson('state');
    const valid = issue === null || (Number.isInteger(issue?.number) && typeof issue.open === 'boolean');
    if (!valid) throw new Error('--state dosyasında okunan konu yazmıyor');
    return issue;
  };
  const github = () =>
    createGitHub({ apiUrl: env.GITHUB_API_URL, repository: env.GITHUB_REPOSITORY, token: env.GITHUB_TOKEN, fetchImpl });

  switch (step) {
    case 'mode':
      log(`mode=${mode}`);
      return;
    case 'read': {
      const path = required('state');
      const input = await readIssue(github());
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `${JSON.stringify(input)}\n`, 'utf8');
      log(`Önceki durum ${input.state === null ? 'yok' : 'okundu'}; işaretli kutu: ${input.checked.length}`);
      return;
    }
    case 'summary':
      log(runSummary(readResult(), mode));
      return;
    case 'write':
      if (mode !== 'yaz') {
        log('Deneme: konuya dokunulmadı.');
        return;
      }
      await writeIssue(github(), readSeenIssue(), readResult(), log);
      return;
    case 'check':
      if (readResult().nothingAnswered) {
        throw new Error("OpenStreetMap'ten de kaynak sitelerinden de hiç yanıt gelmedi. Kontrol aynı ay yeniden başlatılabilir.");
      }
      log('En az bir ağ denetimi yanıt aldı.');
      return;
    default:
      throw new Error('Adım mode, read, summary, write ya da check olmalı');
  }
}

// Testten içe aktarılınca çalışmaz.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await runIssueCommand(process.argv.slice(2));
  } catch (error) {
    // Hata çıkışına yazılır: standart çıktı özet sayfasına ve sonraki adımlara gider.
    console.error(`::error title=Aylık kontrol::${oneLine(error.message).replaceAll('%', '%25')}`);
    process.exitCode = 1;
  }
}
