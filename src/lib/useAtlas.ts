// Ekranların kayıt kaynağı: atlas ve kullanıcının eklediği yerler, tek dizinde. Ekranlar atlası doğrudan okumaz; yalnızca
// atlası sayması gerekenler (damga, "3/27", oranlar, günün kaydı, yarışma) atlasSource.test.ts'teki listededir.
import { atlasFor } from '../data/atlas/merged';
import type { AtlasSource } from '../data/atlas/types';
import { useJournal } from './journal/react';

// Defter yüklenirken ve dosyası okunamadıysa kendi yerlerin bilinmez: atlasın kendisi döner. İşaret dokunuşu dizini
// değiştirmez.
export function useAtlas(): AtlasSource {
  return atlasFor(useJournal().journal);
}
