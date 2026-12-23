import type { Ref } from 'react';
import { LabelLine } from '../../components/Screen';
import { strings } from '../../strings';

interface ImportTitleProps {
  // Dosyanın adı ve nokta sayısı; seçilmiş dosya yoksa yazılmaz.
  label?: string;
  ref?: Ref<HTMLHeadingElement>;
}

// İçe alma ekranının üst etiketi ve başlığı; ekranın kodu yüklenirken yalnızca başlığı görünür (App.tsx).
export function ImportTitle({ label, ref }: ImportTitleProps) {
  return (
    <>
      {label === undefined ? null : <LabelLine>{label}</LabelLine>}
      <h1 ref={ref} tabIndex={-1} className="font-serif text-title font-semibold text-ink outline-none">
        {strings.importPlaces.title}
      </h1>
    </>
  );
}
