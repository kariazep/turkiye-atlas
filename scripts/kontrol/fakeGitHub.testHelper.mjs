// Testlerin GitHub'ı: 127.0.0.1'de çalışan küçük bir sunucu. Konuları, yorumları ve etiketleri bellekte tutar, istekleri saklar.
import { createServer } from 'node:http';

export const REPOSITORY = 'ornek/atlas';
export const TOKEN = 'gizli-belirtec';
export const BOT = { login: 'github-actions[bot]', type: 'Bot' };

// Bizim bir konumuz; extra ile bozulur.
export function botIssue(number, extra = {}) {
  return { number, title: 'Aylık kontrol: Ocak 2027', body: '', state: 'open', user: BOT, labels: [{ name: 'aylik-kontrol' }], ...extra };
}

/**
 * fail: istekten önce çağrılır, { method, path } alır. Bir sayı dönerse o durum koduyla, 'timeout' dönerse hiç yanıtlanmaz,
 * bir metin dönerse 200 ve o gövdeyle yanıtlanır.
 */
export async function startFakeGitHub({ issues = [], labels = ['aylik-kontrol'], hasIssues = true, pageSize = 100, nextOrigin, fail = () => undefined } = {}) {
  const state = { issues: [...issues], labels: [...labels], comments: [], calls: [], fail };
  const prefix = `/repos/${REPOSITORY}`;

  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const payload = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined;
    const url = new URL(request.url, origin);
    const { method } = request;
    const path = url.pathname.slice(prefix.length);
    state.calls.push({ method, path, query: url.searchParams, payload, headers: request.headers });

    const send = (status, data, headers = {}) => {
      response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      response.end(typeof data === 'string' ? data : JSON.stringify(data));
    };
    const failure = state.fail({ method, path });
    if (failure === 'timeout') return;
    if (typeof failure === 'number') {
      send(failure, { message: '::error::sunucunun metni' }, failure === 302 ? { Location: `${origin}/baska` } : {});
      return;
    }
    if (typeof failure === 'string') {
      send(200, failure);
      return;
    }

    const [, number] = /^\/issues\/(\d+)/.exec(path) ?? [];
    const issue = state.issues.find((item) => item.number === Number(number));
    const route = `${method} ${path.replace(/\d+/, 'N')}`;
    if (route === 'GET ') send(200, { has_issues: hasIssues });
    else if (route === 'GET /issues') {
      // Gerçek sunucu gibi etikete göre süzer, en yeniyi önce verir.
      const page = Number(url.searchParams.get('page') ?? 1);
      const list = state.issues
        .filter((item) => item.labels.some((label) => (label.name ?? label).toLowerCase() === url.searchParams.get('labels')))
        .sort((a, b) => b.number - a.number);
      url.searchParams.set('page', page + 1);
      const next = `<${nextOrigin ?? origin}${url.pathname}${url.search}>; rel="next"`;
      send(200, list.slice((page - 1) * pageSize, page * pageSize), page * pageSize < list.length ? { Link: `${next}, <${origin}/son>; rel="last"` } : {});
    } else if (route === 'GET /labels/aylik-kontrol') send(state.labels.includes('aylik-kontrol') ? 200 : 404, {});
    else if (route === 'POST /labels') {
      state.labels.push(payload.name);
      send(201, payload);
    } else if (route === 'POST /issues') {
      const created = botIssue(Math.max(0, ...state.issues.map((item) => item.number)) + 1, { ...payload, labels: payload.labels.map((name) => ({ name })) });
      state.issues.push(created);
      send(201, created);
    } else if (route === 'PATCH /issues/N' && issue !== undefined) {
      Object.assign(issue, payload);
      send(200, issue);
    } else if (route === 'POST /issues/N/comments' && issue !== undefined) {
      state.comments.push({ number: issue.number, body: payload.body });
      send(201, {});
    } else send(404, {});
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  return Object.assign(state, {
    apiUrl: origin,
    writes: () => state.calls.filter(({ method }) => method !== 'GET').map(({ method, path }) => `${method} ${path}`),
    stop: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  });
}
