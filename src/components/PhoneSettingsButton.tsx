import { useLayoutEffect, useRef, useState } from 'react';
import type { PhoneSettingsApi } from '../lib/phoneSettings/plugin';
import { strings } from '../strings';

interface PhoneSettingsButtonProps {
  // İzin kapalıysa uygulamanın ayar sayfası, konum servisi kapalıysa konum ayarları açılır.
  status: 'denied' | 'off';
  settings: PhoneSettingsApi;
  className: string;
  // Düğme odaktayken sökülürse (ör. izin verilip dönülünce) odağı başka yere verir. Her çizimde aynı işlev olmalıdır:
  // değişirse temizlik yeniden çalışır ve odağı düğme dururken taşır.
  onFocusedRemoval?: () => void;
}

// Telefonun ayar sayfasını açan düğme. İzin için açılan sayfada sonraki adım altında yazar; sayfa açılamazsa o da söylenir:
// dokunuş karşılıksız kalmış görünmesin.
export function PhoneSettingsButton({ status, settings, className, onFocusedRemoval }: PhoneSettingsButtonProps) {
  const [failed, setFailed] = useState(false);
  // Çağrı sürerken ikinci dokunuş yok sayılır; ekran yeniden çizilmeden gelebileceği için kilit durumda tutulmaz.
  const busy = useRef(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Temizlik, öğe sayfadan alınmadan önce çalışır: odağın düğmede olup olmadığı hâlâ bellidir.
  useLayoutEffect(() => {
    const button = buttonRef.current;
    return () => {
      if (document.activeElement === button) {
        onFocusedRemoval?.();
      }
    };
  }, [onFocusedRemoval]);
  const open = () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setFailed(false);
    const opening = status === 'denied' ? settings.openApp() : settings.openLocation();
    void opening
      .catch(() => setFailed(true))
      .finally(() => {
        busy.current = false;
      });
  };
  return (
    <div className="flex flex-col">
      <button ref={buttonRef} type="button" onClick={open} className={className}>
        {status === 'denied' ? strings.nearby.openAppSettings : strings.nearby.openLocationSettings}
      </button>
      {status === 'denied' ? <p className="mt-2 font-sans text-meta text-ink-muted">{strings.nearby.appSettingsSteps}</p> : null}
      {/* Canlı bölge baştan sayfadadır; söz sonradan içine girer. */}
      <div role="status">
        {failed ? <p className="mt-2 font-sans text-meta text-ink">{strings.nearby.settingsFailed}</p> : null}
      </div>
    </div>
  );
}
