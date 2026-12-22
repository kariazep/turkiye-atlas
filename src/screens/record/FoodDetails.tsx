import type { ReactNode } from 'react';
import { formatMonths } from '../../data/atlas/derive';
import type { AtlasFood } from '../../data/atlas/types';
import { strings } from '../../strings';
import { RegistrationRows } from './RegistrationRows';

const HEADING_CLASS = 'font-sans text-label font-semibold tracking-label text-ink-muted';

function TextSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h2 className={HEADING_CLASS}>{label}</h2>
      <div className="mt-1 flex flex-col gap-1 font-sans text-body text-ink">{children}</div>
    </section>
  );
}

// Lezzetin başlıklı bölümleri ve tescil künyesi paneli; yalnızca dolu olanlar çizilir.
export function FoodDetails({ food }: { food: AtlasFood }) {
  const { record } = strings;
  return (
    <>
      {food.ingredients ? (
        <TextSection label={record.ingredientsLabel}>
          <p>{food.ingredients.join(strings.separator)}</p>
        </TextSection>
      ) : null}
      {food.origin ? (
        <TextSection label={record.originLabel}>
          <p>{food.origin}</p>
        </TextSection>
      ) : null}
      {food.whenEaten || food.months ? (
        <TextSection label={record.whenEatenLabel}>
          {food.whenEaten ? <p>{food.whenEaten}</p> : null}
          {food.months ? <p>{record.season(formatMonths(food.months))}</p> : null}
        </TextSection>
      ) : null}
      {food.howEaten ? (
        <TextSection label={record.howEatenLabel}>
          <p>{food.howEaten}</p>
        </TextSection>
      ) : null}
      {food.variants ? (
        <TextSection label={record.variantsLabel}>
          <p>{food.variants}</p>
        </TextSection>
      ) : null}
      {food.registration ? (
        <section className="flex flex-col gap-3 border border-divider p-4">
          <h2 className={HEADING_CLASS}>{record.registrationLabel}</h2>
          <RegistrationRows registration={food.registration} type={food.registrationType} />
        </section>
      ) : null}
    </>
  );
}
