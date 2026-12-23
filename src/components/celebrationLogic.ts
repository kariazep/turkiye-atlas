// Kutlama kararı (saf): bir işaretle ilin damgası tamamlandı mı, tamamlandıysa kutlamada ne yazar.
import { atlasByPlate } from '../data/atlas/index.ts';
import { locateRecord } from '../data/atlas/lookup';
import { stampThresholdOf, type Journal } from '../lib/journal/model';
import { provinceStamp, stampSummary } from '../lib/journal/stamps';
import type { RecordType } from '../lib/route';

export interface Celebration {
  readonly plate: number;
  // Damganın tarihi; bilinmiyorsa undefined.
  readonly date: string | undefined;
  // Damga için gereken yer ve lezzet sayısı.
  readonly places: number;
  readonly foods: number;
  // Defterdeki damga sayısı, bu damga dahil.
  readonly stamps: number;
}

// before: işaretten önceki defter. Yalnızca işaretlenen kaydın iline bakılır; iki defter de sonrakinin eşiğiyle ölçülür.
// Damga yalnızca atlasın kayıtlarını sayar: kendi eklediğin yer atlasta bulunmaz, kutlama açmaz. Kutlama defterin önüne
// geçmez: hesap hata verirse yok sayılır.
export function celebrationOf(before: Journal, after: Journal, type: RecordType, id: string): Celebration | null {
  try {
    const plate = locateRecord(type, id, atlasByPlate)?.atlas.province;
    if (plate === undefined) {
      return null;
    }
    const threshold = stampThresholdOf(after);
    const { state, date, places, foods } = provinceStamp(after, plate, atlasByPlate, threshold);
    if (state !== 'stamped' || provinceStamp(before, plate, atlasByPlate, threshold).state === 'stamped') {
      return null;
    }
    return { plate, date, places: places.need, foods: foods.need, stamps: stampSummary(after, atlasByPlate).stamped };
  } catch {
    return null;
  }
}
