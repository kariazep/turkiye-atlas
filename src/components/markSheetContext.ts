// İşaret sayfasının bağlamı: sayfa uygulamada tek yerde çizilir (MarkSheet.tsx, MarkSheetProvider); ekranlar onu
// buradaki işlevlerle, kayıt türü ve kimliğiyle açar.
import { createContext, useContext } from 'react';
import type { RecordType } from '../lib/route';

// İşlevler hiç değişmez; atlasta bulunmayan kayıtta bir şey yapmazlar.
export interface MarkSheetActions {
  // Sayfayı kaydın o anki durumuna göre açar.
  openRecord: (type: RecordType, id: string) => void;
  // Bugünün tarihiyle ziyaret EKLER ve formunu açar; çağıran ayrıca addVisit çağırmaz.
  openNewVisit: (type: RecordType, id: string) => void;
  // Var olan ziyareti (dizideki sırasıyla) düzenleme formunda açar.
  openVisit: (type: RecordType, id: string, index: number) => void;
}

export interface MarkSheetStatus {
  // İşaret sayfası ya da ardından gelen kutlama açık; ikisi tek oturumdur.
  open: boolean;
  // Sayfanın son açıldığı an (ms); işlemin o sayfa açıkken yapılıp yapılmadığını ayırır.
  openedAt: number | null;
  // Oturumun son kapandığı an (ms); geri al çubuğunun süresi o an başlar.
  closedAt: number | null;
}

const noop = () => {};

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) sayfa açılmaz.
export const MarkSheetActionsContext = createContext<MarkSheetActions>({
  openRecord: noop,
  openNewVisit: noop,
  openVisit: noop,
});

export const MarkSheetStatusContext = createContext<MarkSheetStatus>({ open: false, openedAt: null, closedAt: null });

// Az önce kapanan işaret sayfasında ilk kez gidilen kayıt: dairesi bir kez basılır.
export interface PressedMark {
  // entryKey
  key: string;
  // Hareket bitince çağrılır; işaret düşer, satır yeniden kurulsa da hareket yinelenmez.
  onEnd: () => void;
}

export const PressedMarkContext = createContext<PressedMark | null>(null);

export function useMarkSheet(): MarkSheetActions {
  return useContext(MarkSheetActionsContext);
}

export function useMarkSheetStatus(): MarkSheetStatus {
  return useContext(MarkSheetStatusContext);
}

export function usePressedMark(): PressedMark | null {
  return useContext(PressedMarkContext);
}
