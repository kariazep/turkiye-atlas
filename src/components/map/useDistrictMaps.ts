import { useEffect, useReducer } from 'react';
import type { DistrictMap } from '../../data/districtMap';
import { loadDistricts, peekDistricts } from '../../data/districts';

// Verilen illerin ilçe çizimleri, okuyucunun o anki bilgisiyle: çizim, dosya yoksa null, yüklenmediyse undefined.
// Yüklenmemiş olanların yüklemesini başlatır, her biri sonuçlanınca yeniden çizdirir.
export function useDistrictMaps(plates: readonly number[]): (DistrictMap | null | undefined)[] {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const waiting = plates.filter((plate) => peekDistricts(plate) === undefined).join(' ');
  useEffect(() => {
    if (waiting === '') {
      return;
    }
    let active = true;
    for (const plate of waiting.split(' ')) {
      void loadDistricts(Number(plate)).then(() => {
        if (active) {
          redraw();
        }
      });
    }
    return () => {
      active = false;
    };
  }, [waiting]);
  return plates.map(peekDistricts);
}
