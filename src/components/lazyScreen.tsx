import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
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
    const [{ Content, error }, setState] = useState(() => ({ Content: loaded, error: false }));
    useEffect(() => {
      if (Content) {
        return undefined;
      }
      let active = true;
      const settle = (screen: ComponentType<Props> | null) => {
        loaded = screen;
        if (active) {
          setState({ Content: screen, error: screen === null });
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
