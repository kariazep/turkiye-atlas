// Üç denetimin sonucunu önceki durumla birleştirir (saf işlev). Çıktı, konuyu yazan adımın tek girdisidir: cümle yoktur,
// yalnızca atlasın ve kütüğün kendi adları, kimlikler, sayılar ve kodlar vardır.
import { advanceGone, countOutcomes } from './links.mjs';
import { nextStale, staleRecords } from './stale.ts';
import { advanceFindings, findingKey, findingRows, parseFindingKey, readStateLine, statusOf } from './state.mjs';

const RESULT_VERSION = 1;
const SHELF_NAMES = 5;

// Durumdan gelen eski bir kaydın adı atlasta kalmadıysa kimliği yazılır.
const idOf = (record) => record.slice(record.indexOf(':') + 1);

/**
 * today: YYYY-AA-GG. records: atlasRecords; addresses: collectAddresses; osm: checkOsm; links: checkLinks.
 * stateLine: önceki durum satırı ya da null; marks: işaretli kutuların kısa özetleri.
 */
export function buildResult({ today, records, candidates, addresses, osm, links, stateLine, marks }) {
  const month = today.slice(0, 7);
  const { state, reset } = readStateLine(stateLine);
  const stale = staleRecords(records, today);
  const gone = links.status === 'read' ? advanceGone(state.gone, links.outcomes, today) : state.gone;

  const current = {
    osm:
      osm.status === 'read'
        ? osm.findings.map(({ record, reason, tag, meters }) => ({
            key: findingKey('osm', tag === undefined ? reason : `${reason}:${tag}`, record),
            meters,
          }))
        : null,
    links:
      links.status === 'read' ? gone.filter(({ confirmed }) => confirmed).map(({ url }) => ({ key: findingKey('links', 'gone', url) })) : null,
    shelf: stale.map(({ key }) => ({ key: findingKey('shelf', 'stale', key) })),
  };
  const findings = advanceFindings({ findings: state.findings, marks: new Set(marks), reset, month, current });

  const recordByKey = new Map(records.map((record, index) => [record.key, { ...record, index }]));
  const candidateByKey = new Map(candidates.map((candidate) => [candidate.key, candidate]));
  const addressByUrl = new Map(addresses.map((address, index) => [address.url, { ...address, index }]));
  const goneByUrl = new Map(gone.map((entry) => [entry.url, entry]));
  const place = (record) => recordByKey.get(record) ?? { name: idOf(record), plate: null, province: null, index: Infinity };

  const describe = {
    osm(row, { reason, target }) {
      const { name, plate, province, index } = place(target);
      const [kind, tag = null] = reason.split(':');
      const osmId = candidateByKey.get(target)?.osm ?? null;
      return [index, { reason: kind, record: target, name, plate, province, osm: osmId, tag, meters: row.entries[0].meters }];
    },
    links(row, { reason, target }) {
      const { sources = [], recordCount = 0, index = Infinity } = addressByUrl.get(target) ?? {};
      return [index, { reason, url: target, code: goneByUrl.get(target)?.code ?? null, sources, recordCount }];
    },
    shelf(row, { reason }) {
      const covered = row.entries
        .map(({ key, since, fixed }) => ({ record: parseFindingKey(key).target, isNew: fixed === null && since === month }))
        .sort((a, b) => place(a.record).index - place(b.record).index || a.record.localeCompare(b.record));
      const plate = Number.parseInt(idOf(covered[0].record), 10);
      return [
        plate,
        {
          reason,
          plate,
          province: records.find((record) => record.plate === plate)?.province ?? null,
          recordCount: covered.length,
          newRecordCount: covered.filter(({ isNew }) => isNew).length,
          names: covered.slice(0, SHELF_NAMES).map(({ record }) => place(record).name),
          records: covered.map(({ record }) => record),
        },
      ];
    },
  };

  const checkOrder = Object.keys(current);
  const listed = findingRows(findings)
    .map((row) => {
      const parsed = parseFindingKey(row.entries[0].key);
      const [index, fields] = describe[parsed.check](row, parsed);
      // İl satırı, içinde önceki aydan kalan bir kayıt varsa "süren"dir.
      const statuses = row.entries.map((entry) => statusOf(entry, month));
      const status = statuses.find((item) => item !== 'new') ?? 'new';
      const since = row.entries.map((entry) => entry.since).sort()[0];
      const base = { key: row.key, short: row.short, check: parsed.check, status, since, unread: current[parsed.check] === null };
      return { index, finding: { ...base, ...fields } };
    })
    .sort((a, b) => checkOrder.indexOf(a.finding.check) - checkOrder.indexOf(b.finding.check) || (a.index === b.index ? 0 : a.index - b.index))
    .map(({ finding }) => finding);

  const countStatus = (status) => listed.filter((finding) => finding.status === status).length;
  // "Baktıkların": işaretlenmiş ve hâlâ süren bulgular; raf ömründe satır gibi il başına bir sayılır.
  const seen = findings.filter(({ checked, fixed }) => checked && fixed === null).map(({ key }) => parseFindingKey(key));
  const seenShelf = new Set(seen.filter(({ check }) => check === 'shelf').map(({ target }) => Number.parseInt(idOf(target), 10)));

  return {
    version: RESULT_VERSION,
    today,
    month,
    totals: {
      new: countStatus('new'),
      ongoing: countStatus('ongoing'),
      fixed: countStatus('fixed'),
      checked: seen.filter(({ check }) => check !== 'shelf').length + seenShelf.size,
    },
    // İki ağ denetimi de hiç yanıt almadı.
    nothingAnswered: !osm.answered && !links.answered,
    checks: {
      osm: {
        status: osm.status,
        reason: osm.reason,
        answered: osm.answered,
        counts: {
          ...osm.counts,
          recordsWithFindings: osm.status === 'read' ? new Set(osm.findings.map(({ record }) => record)).size : null,
        },
      },
      links: {
        status: links.status,
        reason: links.reason,
        answered: links.answered,
        counts: {
          addresses: addresses.length,
          hosts: new Set(addresses.map(({ url }) => new URL(url).hostname)).size,
          ...(links.status === 'read' ? countOutcomes(links.outcomes) : null),
        },
      },
      shelf: {
        status: 'read',
        reason: null,
        counts: { records: records.length, stale: stale.length },
        next: nextStale(records, today),
      },
    },
    findings: listed,
    pending: gone
      .filter(({ confirmed }) => !confirmed)
      .map(({ url, firstOn, code }) => {
        const { sources = [], recordCount = 0 } = addressByUrl.get(url) ?? {};
        return { url, firstOn, month: firstOn.slice(0, 7), code, sources, recordCount };
      }),
    state: { reset, next: { month, commented: state.commented, findings, gone } },
  };
}
