// Aylık kontrolün GitHub yüzü: konuyu bulma ve yazma (REST, fetch ile). Yorumları okumaz; konudan başka hiçbir şeyi değiştirmez.
// Belirteç yalnızca istek başlığındadır. Hatada yalnızca isteğin kendisi ve durum kodu yazar; sunucunun metni hiçbir yere çıkmaz.
// İstek yinelenmez: başarısız istek çalışmayı durdurur, çalışma yeniden başlatılabilir.
import { USER_AGENT } from '../lib/overpass-client.mjs';

export const ISSUE_LABEL = 'aylik-kontrol';
const LABEL = { name: ISSUE_LABEL, color: '0e8a16', description: 'Aylık kontrolün konusu; betik yazar' };
const AUTHOR = 'github-actions[bot]';

const REQUEST_LIMIT_MS = 20_000;
const PAGE_SIZE = 100;
// Etiketi yalnızca depoda yetkisi olan koyabilir; sayfalar bundan çoksa bir şey yanlıştır.
const MAX_PAGES = 20;

export class GitHubError extends Error {
  constructor(request, problem, status = null) {
    super(`GitHub isteği başarısız: ${request} → ${problem}`);
    this.name = 'GitHubError';
    this.status = status;
  }
}

const labelName = (label) => (typeof label === 'string' ? label : (label?.name ?? ''));

// Konu bizim mi: etiketi taşır ve github-actions[bot] açmıştır. Birleştirme istekleri (PR) de konu listesinde gelir, elenir.
function isOurs({ pull_request: pullRequest, user, labels }) {
  return (
    pullRequest === undefined &&
    user?.login === AUTHOR &&
    user.type === 'Bot' &&
    Array.isArray(labels) &&
    // GitHub etiket adında büyük küçük harfi ayırmaz.
    labels.some((label) => labelName(label).toLowerCase() === ISSUE_LABEL)
  );
}

// Listeden bizim konularımız: en yeni açık ve en yeni kapalı konu; yoksa null.
export function pickIssues(list) {
  const ours = list.filter(isOurs).sort((a, b) => b.number - a.number);
  const newest = (wanted) => ours.find(({ state }) => state === wanted) ?? null;
  return { open: newest('open'), closed: newest('closed') };
}

/**
 * apiUrl: GITHUB_API_URL; repository: "sahip/depo". fetchImpl ve limitMs yalnızca testler için değiştirilir.
 */
export function createGitHub({ apiUrl, repository, token, fetchImpl = fetch, limitMs = REQUEST_LIMIT_MS }) {
  if (!apiUrl || !URL.canParse(apiUrl)) throw new Error('GITHUB_API_URL tanımlı değil');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '')) throw new Error('GITHUB_REPOSITORY "sahip/depo" biçiminde olmalı');
  if (!token) throw new Error('GITHUB_TOKEN tanımlı değil');
  const base = `${apiUrl.replace(/\/+$/, '')}/repos/${repository}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'User-Agent': USER_AGENT,
    'X-GitHub-Api-Version': '2022-11-28',
  };

  // what: günlükte görünecek kısa ad. Dönen: { data, link } (link: sonraki sayfanın başlığı).
  async function send(method, url, what, payload) {
    const request = `${method} ${what}`;
    let response;
    let text;
    try {
      response = await fetchImpl(url, {
        method,
        headers: payload === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        // Belirteç başka bir adrese taşınmaz.
        redirect: 'error',
        signal: AbortSignal.timeout(limitMs),
      });
      text = await response.text();
    } catch (error) {
      throw new GitHubError(request, error?.name === 'TimeoutError' ? 'süre doldu' : 'bağlantı kurulamadı ya da kesildi');
    }
    if (!response.ok) throw new GitHubError(request, response.status, response.status);
    try {
      return { data: JSON.parse(text), link: response.headers.get('link') };
    } catch {
      throw new GitHubError(request, 'yanıt okunamadı');
    }
  }

  // Sonraki sayfanın adresi GitHub'dan gelir; başka bir sunucuyu gösteriyorsa gidilmez.
  function nextPage(link) {
    const [, next] = /<([^<>]+)>;\s*rel="next"/.exec(link ?? '') ?? [];
    if (next === undefined) return null;
    if (!URL.canParse(next) || new URL(next).origin !== new URL(apiUrl).origin) throw new GitHubError('GET issues', 'sonraki sayfanın adresi tanınmıyor');
    return next;
  }

  const numberOf = (issue, request) => {
    if (!Number.isInteger(issue?.number)) throw new GitHubError(request, 'yanıtta konu numarası yok');
    return issue.number;
  };

  return {
    async hasIssues() {
      const { data } = await send('GET', base, 'depo');
      return data?.has_issues === true;
    },

    // { open, closed }: her biri { number, body } ya da null.
    async findIssues() {
      const list = [];
      let url = `${base}/issues?${new URLSearchParams({ labels: ISSUE_LABEL, state: 'all', sort: 'created', direction: 'desc', per_page: String(PAGE_SIZE) })}`;
      for (let page = 1; url !== null; page += 1) {
        if (page > MAX_PAGES) throw new GitHubError('GET issues', 'konu listesi bitmiyor');
        const { data, link } = await send('GET', url, 'issues');
        if (!Array.isArray(data)) throw new GitHubError('GET issues', 'yanıt konu listesi değil');
        list.push(...data);
        url = nextPage(link);
      }
      const { open, closed } = pickIssues(list);
      const read = (issue) => {
        if (issue === null) return null;
        // Boş gövde null gelir. Alanın hiç gelmemesi boş gövde sayılmaz: "baktım"lar boş durumla ezilirdi.
        if (issue.body !== null && typeof issue.body !== 'string') throw new GitHubError('GET issues', 'konunun gövdesi okunamadı');
        return { number: numberOf(issue, 'GET issues'), body: issue.body ?? '' };
      };
      return { open: read(open), closed: read(closed) };
    },

    async ensureLabel() {
      try {
        await send('GET', `${base}/labels/${ISSUE_LABEL}`, 'etiket');
      } catch (error) {
        if (error.status !== 404) throw error;
        await send('POST', `${base}/labels`, 'etiket', LABEL);
      }
    },

    async createIssue({ title, body }) {
      const { data } = await send('POST', `${base}/issues`, 'konu', { title, body, labels: [ISSUE_LABEL] });
      return numberOf(data, 'POST konu');
    },

    async updateIssue(number, { title, body }) {
      await send('PATCH', `${base}/issues/${number}`, `konu #${number}`, { title, body });
    },

    async addComment(number, body) {
      await send('POST', `${base}/issues/${number}/comments`, `konu #${number}, yorum`, { body });
    },
  };
}
