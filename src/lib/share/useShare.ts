// Paylaş düğmelerinin ortak durumu. Aynı anda tek iş vardır: bir dosya hazırlanırken ya da menü açıkken uygulamadaki
// bütün paylaş düğmeleri kapalıdır. Sonuç metni yalnızca işi başlatan yerdedir.
import { useState, useSyncExternalStore } from 'react';
import { strings } from '../../strings';
import { platformShareDeps, shareFile, type ExportOutcome, type ShareFile } from './shareFile';
import { ExportError } from './shareMenu';

export interface ShareStatus {
  text: string;
  tone: 'info' | 'error';
}

// İptalde sessiz kalınır. Dosyanın karşı tarafa ulaştığı söylenmez, uygulama bunu bilmez.
const STATUS: Record<ExportOutcome, ShareStatus | null> = {
  shared: { text: strings.share.shared, tone: 'info' },
  downloaded: { text: strings.share.downloaded, tone: 'info' },
  cancelled: null,
};
const FAILED: ShareStatus = { text: strings.share.failed, tone: 'error' };
const MENU_FAILED: ShareStatus = { text: strings.share.menuFailed, tone: 'error' };

// Ekran iş sürerken kapanabilir; kilit bu yüzden ekranda değil buradadır.
let busy = false;
const listeners = new Set<() => void>();

function setBusy(next: boolean) {
  busy = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const isBusy = () => busy;

export function useShare() {
  const working = useSyncExternalStore(subscribe, isBusy, isBusy);
  const [status, setStatus] = useState<ShareStatus | null>(null);

  // prepare dosyayı düğmeye basılınca üretir; hatası da kullanıcıya "hazırlanamadı" olarak görünür. Hazır dosyanın
  // menüye verilememesi ayrı cümledir.
  async function share(prepare: () => ShareFile | Promise<ShareFile>): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const file = await prepare();
      setStatus(STATUS[await shareFile(file, platformShareDeps())]);
    } catch (error) {
      setStatus(error instanceof ExportError && error.stage === 'menu' ? MENU_FAILED : FAILED);
    } finally {
      setBusy(false);
    }
  }

  return { working, status, share };
}
