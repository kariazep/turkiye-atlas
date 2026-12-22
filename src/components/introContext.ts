// Tanıtımın bağlamı: sayfa uygulamada tek yerde çizilir (Intro.tsx, IntroProvider); ekranlar onu useIntro() ile açar.
import { createContext, useContext } from 'react';

export interface IntroApi {
  // Tanıtımı elle açar: açılma koşuluna bakmaz, "görüldü" kaydına dokunmaz. İşlev hiç değişmez.
  open: () => void;
}

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) tanıtım açılmaz.
export const IntroContext = createContext<IntroApi>({ open: () => {} });

export function useIntro(): IntroApi {
  return useContext(IntroContext);
}
