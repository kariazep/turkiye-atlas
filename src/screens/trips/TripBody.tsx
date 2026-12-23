import type { ReactNode } from 'react';
import type { Journal } from '../../lib/journal/model';
import type { TripSummary } from '../../lib/journal/trips';

export interface TripBodyProps {
  journal: Journal;
  summary: TripSummary;
}

// Gezi sayfasının başlığın altındaki bölümü: sayaçlar, not, rota ve günler buraya gelir.
export const TripBody: (props: TripBodyProps) => ReactNode = () => null;
