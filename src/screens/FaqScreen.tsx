import { Screen, ScreenHeader } from '../components/Screen';
import { strings } from '../strings';

// "Sık sorulanlar": sorular ve yanıtları, hepsi açık durur. Ayarlar'dan açılır; alt gezinmede hiçbir sekme etkin değil,
// üst satırda dişli yok (geri düğmesi Ayarlar'a döner).
export function FaqScreen() {
  return (
    <Screen nav={null}>
      <ScreenHeader settings={false}>
        <h1 className="font-serif text-title font-semibold text-ink">{strings.faq.title}</h1>
      </ScreenHeader>
      <div className="flex flex-col gap-5 px-margin pb-margin">
        {strings.faq.items.map(({ question, answer }) => (
          <section key={question} className="flex flex-col gap-1">
            <h2 className="font-serif text-item font-semibold text-ink">{question}</h2>
            <p className="font-sans text-body text-ink">{answer}</p>
          </section>
        ))}
      </div>
    </Screen>
  );
}
