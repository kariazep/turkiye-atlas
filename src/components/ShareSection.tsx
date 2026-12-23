import type { ReactNode } from 'react';
import { strings } from '../strings';
import { LabelLine } from './Screen';

// "PAYLAŞ": sayfanın sonunda, içindekini telefondan çıkaran düğmeler alt alta. Düğmelerin sınıfı
// src/screens/itinerary/buttonClasses.ts'teki OUTLINE_BUTTON'dur.
export function ShareSection({ children }: { children: ReactNode }) {
  return (
    <section className="px-margin pt-6 pb-margin">
      <LabelLine heading>{strings.share.sectionLabel}</LabelLine>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </section>
  );
}
