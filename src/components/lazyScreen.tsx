import { useEffect, useLayoutEffect, useState, type ComponentType, type ReactNode } from 'react';
import { focusMain } from '../lib/overlay';
import { Screen, ScreenHeader } from './Screen';

// Kodu ayrı parça olan ekran: açılış parçasına girmez, ilk açılışında uygulamanın içinden yüklenir. Yüklenirken yalnızca
// başlığı görünür; yüklenemezse altında verilen metin yazar, ekran yeniden açılınca yeniden denenir. Alt gezinmede etkin
// sekmesi olmayan ekranlar içindir.
export function lazyScreen<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  // title: ekranın üst bölümündeki yazılar (üst etiket, h1); ekranınkiyle aynı olmalıdır.
  { title, failed }: { title: (props: Props) => ReactNode; failed: string },
): ComponentType<Props> {
  let loaded: ComponentType<Props> | null = null;
  return function LazyScreen(props: Props) {
    // hadFocus: parça geldiğinde odak boşta değildi (yedek ekranın ana bölgesi ya da bir düğmesi olabilir).
    const [{ Content, error, hadFocus }, setState] = useState(() => ({ Content: loaded, error: false, hadFocus: false }));
    // Ekran gelince yedek ekran bütünüyle sökülür; üstündeki odak boşa düşerse yeni ana bölgeye taşınır. Uygulama
    // doğrudan bu ekranda açıldıysa odak zaten boştadır ve dokunulmaz.
    useLayoutEffect(() => {
      if (hadFocus && Content && document.activeElement === document.body) {
        focusMain();
      }
    }, [hadFocus, Content]);
    useEffect(() => {
      if (Content) {
        return undefined;
      }
      let active = true;
      const settle = (screen: ComponentType<Props> | null) => {
        loaded = screen;
        if (active) {
          const focused = document.activeElement;
          setState({ Content: screen, error: screen === null, hadFocus: focused !== null && focused !== document.body });
        }
      };
      load().then(settle, () => settle(null));
      return () => {
        active = false;
      };
    }, [Content]);
    return Content ? (
      <Content {...props} />
    ) : (
      <Screen nav={null}>
        <ScreenHeader>{title(props)}</ScreenHeader>
        {error ? (
          <p role="alert" className="px-margin font-sans text-body text-accent">
            {failed}
          </p>
        ) : null}
      </Screen>
    );
  };
}
