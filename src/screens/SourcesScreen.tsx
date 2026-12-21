import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { strings } from '../strings';

const BODY = 'font-sans text-body text-ink';

// "Kaynaklar": veri kaynakları, içerik ilkesi ve açık kaynak bileşenlerin lisansları. Ayarlar'dan açılır;
// alt gezinmede hiçbir sekme etkin değil, üst satırda dişli yok (geri düğmesi Ayarlar'a döner).
export function SourcesScreen() {
  return (
    <Screen nav={null}>
      <ScreenHeader settings={false}>
        <h1 className="font-serif text-title font-semibold text-ink">{strings.sources.title}</h1>
      </ScreenHeader>
      <section className="flex flex-col gap-3 px-margin pb-6">
        <LabelLine>{strings.sources.dataLabel}</LabelLine>
        {strings.sources.data.map((item) => (
          <div key={item.name} className="flex flex-col gap-1">
            <h2 className="font-serif text-item font-semibold text-ink">{item.name}</h2>
            <p className={BODY}>{item.text}</p>
          </div>
        ))}
      </section>
      <section className="flex flex-col gap-3 border-t border-divider px-margin pt-5 pb-6">
        <LabelLine>{strings.sources.contentLabel}</LabelLine>
        {strings.sources.content.map((text) => (
          <p key={text} className={BODY}>
            {text}
          </p>
        ))}
        <p className={BODY}>{strings.sources.playServices}</p>
      </section>
      <section className="flex flex-col gap-2 border-t border-divider px-margin pt-5 pb-margin">
        <LabelLine>{strings.sources.componentsLabel}</LabelLine>
        <ul aria-label={strings.sources.componentsListLabel} className="flex flex-col">
          {strings.sources.components.map((component) => (
            <li
              key={component.name}
              data-package={component.name}
              className="border-b border-divider py-2 font-sans text-meta text-ink last:border-b-0"
            >
              {strings.sources.componentLine(component.name, component.license)}
            </li>
          ))}
        </ul>
      </section>
    </Screen>
  );
}
