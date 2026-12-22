import type { ReactNode } from 'react';
import { formatMonths } from '../../data/atlas/derive';
import type { AtlasPlace } from '../../data/atlas/types';
import { strings } from '../../strings';
import { spokenMonths } from '../recordText';

type FactIcon = 'months' | 'duration' | 'fee' | 'museumCard' | 'kids' | 'access';

interface Fact {
  icon: FactIcon;
  text: string;
  spoken: string;
}

// Kendi çizimimiz: 20'lik alanda ince çizgi simgeler.
const ICON_SHAPES: Record<FactIcon, ReactNode> = {
  // Takvim yaprağı
  months: <path d="M3.5 5h13v11.5h-13zM3.5 8.5h13M7 3v3.5M13 3v3.5" />,
  // Saat
  duration: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v4l2.5 2" />
    </>
  ),
  // Bilet
  fee: <path d="M2.5 6h15v2.5a1.5 1.5 0 000 3V14h-15v-2.5a1.5 1.5 0 000-3zM12 8.5v3" />,
  // Müze cephesi
  museumCard: <path d="M3 8l7-4.5L17 8zM5 8v6.5M8.5 8v6.5M11.5 8v6.5M15 8v6.5M3 16.5h14" />,
  // Yetişkin ve çocuk
  kids: (
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="14.5" cy="9" r="1.5" />
      <path d="M3 17v-5a3 3 0 016 0v5M12.25 17v-2.25a2.25 2.25 0 014.5 0V17" />
    </>
  ),
  // Korkuluklu rampa
  access: <path d="M2.5 16.5h15v-5H12zM4 11.5L12 6.5h5.5" />,
};

function FactIconImage({ icon }: { icon: FactIcon }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 text-ink-muted"
    >
      {ICON_SHAPES[icon]}
    </svg>
  );
}

// Yalnızca bilinen bilgiler, sabit sırayla: aylar, süre, ücret, Müzekart, çocukla, erişim.
function placeFacts(place: AtlasPlace): Fact[] {
  const { record } = strings;
  const facts: Fact[] = [];
  if (place.bestMonths !== undefined) {
    facts.push({
      icon: 'months',
      text: formatMonths(place.bestMonths),
      spoken: record.bestMonthsSpoken(spokenMonths(place.bestMonths)),
    });
  }
  if (place.duration !== undefined) {
    facts.push({ icon: 'duration', ...record.durations[place.duration] });
  }
  if (place.fee !== undefined) {
    facts.push({ icon: 'fee', ...record.fees[place.fee] });
  }
  if (place.museumCard !== undefined) {
    facts.push({ icon: 'museumCard', ...(place.museumCard ? record.museumCardAccepted : record.museumCardRejected) });
  }
  if (place.kids !== undefined) {
    facts.push({ icon: 'kids', ...record.kids[place.kids] });
  }
  if (place.access !== undefined) {
    facts.push({ icon: 'access', ...record.access[place.access] });
  }
  return facts;
}

// Künye şeridi: satıra sığmayan öğe alta geçer. Ekran okuyucu kısa metin yerine tam cümleyi okur.
export function PlaceFacts({ place }: { place: AtlasPlace }) {
  const facts = placeFacts(place);
  if (facts.length === 0) {
    return null;
  }
  return (
    <ul aria-label={strings.record.factsLabel} className="flex flex-wrap gap-x-5 gap-y-2 border-y border-divider py-3">
      {facts.map((fact) => (
        <li key={fact.icon} className="flex items-center gap-1.5 font-sans text-meta font-medium text-ink">
          <FactIconImage icon={fact.icon} />
          <span aria-hidden="true">{fact.text}</span>
          <span className="sr-only">{fact.spoken}</span>
        </li>
      ))}
    </ul>
  );
}
