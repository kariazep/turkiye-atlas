import { useMemo } from 'react';
import { RecordIcon } from '../../components/RecordIcon';
import { RecordRow } from '../../components/RecordRow';
import type { NearbyRecord } from '../../data/atlas/nearby';
import { relatedRecords } from '../../data/atlas/related';
import { provinces } from '../../data/provinces';
import { formatDistance } from '../../lib/distance';
import { Link } from '../../lib/navigation';
import { SEARCH_ROUTE, sectionForType } from '../../lib/route';
import { useSearch } from '../../lib/searchState';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { withOwnMeta } from '../recordText';

function provinceName(plate: number): string {
  return provinces.find((province) => province.plate === plate)?.name ?? String(plate);
}

// "YAKINDAKİ KAYITLAR": kaydın çevresindeki kayıtlar ve Ara'yı aynı ilçeyle açan bağlantı. Uzaklıklar kaydın kendi
// koordinatından ölçülür. İkisi de yoksa bölüm çizilmez.
export function RelatedRecords({ entry: { type, plate, record } }: { entry: NearbyRecord }) {
  const { openDistrict } = useSearch();
  const source = useAtlas();
  // Bütün atlas taranır; kayıt değişmedikçe bir kez.
  const { district } = record;
  const { neighbors, districtCount } = useMemo(
    () => relatedRecords({ type, plate, record } as NearbyRecord, source),
    [type, plate, record, source],
  );
  if (neighbors.length === 0 && districtCount === 0) {
    return null;
  }
  return (
    <section className="mt-8">
      <h2 className="px-margin font-sans text-label font-semibold tracking-label text-ink-muted">
        {strings.record.nearbyLabel}
      </h2>
      {neighbors.length > 0 ? (
        <ul aria-label={strings.nearby.listLabel} className="mt-1">
          {neighbors.map(({ entry, distanceKm }) => (
            <RecordRow
              key={`${entry.type}:${entry.record.id}`}
              to={{ name: 'record', plate: entry.plate, type: entry.type, id: entry.record.id }}
              name={entry.record.name}
              icon={<RecordIcon found={entry} />}
              meta={withOwnMeta(
                entry.record,
                strings.nearby.rowMeta(
                  formatDistance(distanceKm),
                  provinceName(entry.plate),
                  strings.sections[sectionForType(entry.type)],
                ),
              )}
              markable
            />
          ))}
        </ul>
      ) : null}
      {district !== undefined && districtCount > 0 ? (
        <div className="px-margin">
          <Link
            to={SEARCH_ROUTE}
            onOpen={() => openDistrict(plate, district)}
            className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent"
          >
            {strings.record.moreInDistrict(district, districtCount)}
          </Link>
        </div>
      ) : null}
    </section>
  );
}
