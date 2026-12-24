// Testlerin sonuc.json'u: gerçek alanlarla, uydurma bulgularla.
import { emptyState } from './state.mjs';

const base = { status: 'new', since: '2027-02', unread: false };

export const osmFinding = (extra = {}) => {
  const { reason = 'closed', tag = reason === 'closed' ? 'disused' : null, record = 'yer:23-ornek-muzesi' } = extra;
  return {
    ...base,
    key: `osm|${tag === null ? reason : `${reason}:${tag}`}|${record}`,
    check: 'osm',
    reason,
    record,
    name: 'Örnek Müzesi',
    plate: 23,
    province: 'Elazığ',
    osm: 'way/123',
    tag,
    meters: null,
    ...extra,
  };
};

export const linkFinding = (extra = {}) => {
  const { url = 'https://gazete.example/' } = extra;
  return { ...base, key: `links|gone|${url}`, check: 'links', reason: 'gone', url, code: 404, sources: ['Örnek Gazetesi'], recordCount: 2, ...extra };
};

export const shelfFinding = (extra = {}) => ({
  ...base,
  key: 'shelf|stale|mekan:23-a,mekan:23-b',
  check: 'shelf',
  reason: 'stale',
  plate: 23,
  province: 'Elazığ',
  recordCount: 2,
  newRecordCount: 2,
  names: ['Birinci Lokanta', 'İkinci Lokanta'],
  records: ['mekan:23-a', 'mekan:23-b'],
  ...extra,
});

// Verilen bulgularla bütün bir sonuç; checks ve state alan alan değiştirilebilir.
export function sampleResult({ findings = [], checks = {}, state = {}, ...extra } = {}) {
  const count = (status) => findings.filter((finding) => finding.status === status).length;
  const month = extra.month ?? '2027-02';
  return {
    version: 1,
    today: `${month}-03`,
    month,
    totals: { new: count('new'), ongoing: count('ongoing'), fixed: count('fixed'), checked: 0 },
    nothingAnswered: false,
    findings,
    pending: [],
    ...extra,
    checks: {
      osm: {
        status: 'read',
        reason: null,
        answered: true,
        counts: { records: 871, elements: 869, skippedClosed: 0, skippedUnknown: 0, missingElements: 1, recordsWithFindings: 0 },
        ...checks.osm,
      },
      links: {
        status: 'read',
        reason: null,
        answered: true,
        counts: { addresses: 286, hosts: 250, ok: 274, gone: 1, unreachable: 11, unreachableBy: { refused: 9 }, refusedHosts: 8 },
        ...checks.links,
      },
      shelf: {
        status: 'read',
        reason: null,
        counts: { records: 2096, stale: 0 },
        next: { month: '2027-06', count: 95, byType: { mekan: 95 } },
        ...checks.shelf,
      },
    },
    state: { reset: null, next: { ...emptyState(), month }, ...state },
  };
}
