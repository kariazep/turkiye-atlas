import { openVenuesForFood, venuesForFood } from '../../data/atlas/lookup';
import type { AtlasFood, ProvinceRecords, Venue } from '../../data/atlas/types';
import { RecordIcon } from '../../components/RecordIcon';
import { RecordRow } from '../../components/RecordRow';
import { sortByDistance, type Coordinates } from '../../lib/distance';
import { strings } from '../../strings';
import { venueListMeta, withDistanceMeta } from '../recordText';
import { BuySourceRow } from './BuySourceRow';
import { MatchSection } from './MatchSection';

interface FoodLayersProps {
  plate: number;
  atlas: ProvinceRecords;
  food: AtlasFood;
  // Bellekteki konum; ekran verir (konum katmanını yalnızca ekranlar okur).
  position: Coordinates | null;
}

// Lezzete nasıl ulaşılır: "Nerede yenir", "Nereden alınır", "Nasıl bulunur". Kapanan mekân
// önerilmez. Üçü de boşsa nedeni yazar.
export function FoodLayers({ plate, atlas, food, position }: FoodLayersProps) {
  const venues = openVenuesForFood(atlas, food.id);
  const eatVenues = venues.filter((venue) => venue.role !== 'satis');
  const buyVenues = venues.filter((venue) => venue.role === 'satis');
  const buySources = food.whereToBuy ?? [];
  if (venues.length + buySources.length === 0 && !food.howToFind) {
    const { allVenuesClosed, noVenues } = strings.record;
    return (
      <MatchSection title={strings.record.whereToEat}>
        <p className="mt-2 px-margin font-sans text-body text-ink-muted">
          {venuesForFood(atlas, food.id).length > 0 ? allVenuesClosed : noVenues}
        </p>
      </MatchSection>
    );
  }
  return (
    <>
      {eatVenues.length > 0 ? (
        <MatchSection title={strings.record.whereToEat}>
          <ul aria-label={strings.record.whereToEat} className="mt-1">
            <VenueRows plate={plate} venues={eatVenues} position={position} />
          </ul>
        </MatchSection>
      ) : null}
      {buyVenues.length > 0 || buySources.length > 0 ? (
        <MatchSection title={strings.record.whereToBuy}>
          <ul aria-label={strings.record.whereToBuy} className="mt-1">
            <VenueRows plate={plate} venues={buyVenues} position={position} />
            {buySources.map((source) => (
              <BuySourceRow key={`${source.kind}:${source.name}`} source={source} />
            ))}
          </ul>
        </MatchSection>
      ) : null}
      {food.howToFind ? (
        <MatchSection title={strings.record.howToFind}>
          <p className="mt-2 px-margin font-sans text-body text-ink">{food.howToFind}</p>
        </MatchSection>
      ) : null}
    </>
  );
}

// Konum varsa yakından uzağa ve mesafeli, yoksa ada göre.
function VenueRows({ plate, venues, position }: { plate: number; venues: Venue[]; position: Coordinates | null }) {
  const rows = position ? sortByDistance(venues, position) : venues.map((item) => ({ item, distanceKm: null }));
  return rows.map(({ item: venue, distanceKm }) => (
    <RecordRow
      key={venue.id}
      to={{ name: 'record', plate, type: 'mekan', id: venue.id }}
      name={venue.name}
      meta={withDistanceMeta(distanceKm, venueListMeta(venue, []))}
      icon={<RecordIcon found={{ type: 'mekan', record: venue }} />}
      text={venue.why}
      markable
    />
  ));
}
