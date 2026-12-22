import guide from '../../docs/KULLANIM.md?raw';
import { Screen, ScreenHeader } from '../components/Screen';
import { parseHelpText, type HelpSection, type HelpSpan } from '../lib/helpText';
import { strings } from '../strings';

const BODY = 'font-sans text-body text-ink';

// Metin derlemede pakete girer; tek kopyası docs/KULLANIM.md'dir. Tanınmayan biçim testte yakalanır (helpText.test.ts).
// Ekranın ilk çiziminde bir kez ayrıştırılır: modül yüklenirken çıkacak hata bütün uygulamayı açılmaz yapardı.
let parsedGuide: HelpSection[] | null = null;

function guideSections(): HelpSection[] {
  parsedGuide ??= parseHelpText(guide);
  return parsedGuide;
}

// "Nasıl kullanılır": kullanım kılavuzu. Ayarlar'dan açılır; alt gezinmede hiçbir sekme etkin değil, üst satırda dişli yok
// (geri düğmesi Ayarlar'a döner).
export function HelpScreen() {
  return (
    <Screen nav={null}>
      <ScreenHeader settings={false}>
        <h1 className="font-serif text-title font-semibold text-ink">{strings.help.title}</h1>
      </ScreenHeader>
      <HelpSections sections={guideSections()} />
    </Screen>
  );
}

// Bölümler ve parçalar dosyadaki sırayla çizilir ve hiç değişmez; anahtar sıra numarasıdır.
export function HelpSections({ sections }: { sections: readonly HelpSection[] }) {
  return sections.map(({ title, blocks }, index) => (
    <section
      key={index}
      className="flex flex-col gap-3 border-t border-divider px-margin pt-5 pb-6 first-of-type:border-t-0 first-of-type:pt-0"
    >
      {title === null ? null : <h2 className="font-serif text-item font-semibold text-ink">{title}</h2>}
      {blocks.map((block, blockIndex) =>
        block.kind === 'paragraph' ? (
          <p key={blockIndex} className={BODY}>
            <Spans spans={block.spans} />
          </p>
        ) : (
          <ul key={blockIndex} className="flex list-disc flex-col gap-2 pl-5">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex} className={BODY}>
                <Spans spans={item.spans} />
                {item.children.length > 0 ? (
                  <ul className="mt-2 flex list-disc flex-col gap-2 pl-5">
                    {item.children.map((spans, childIndex) => (
                      <li key={childIndex} className={BODY}>
                        <Spans spans={spans} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        ),
      )}
    </section>
  ));
}

function Spans({ spans }: { spans: readonly HelpSpan[] }) {
  return spans.map(({ text, strong }, index) =>
    strong ? (
      <strong key={index} className="font-semibold">
        {text}
      </strong>
    ) : (
      text
    ),
  );
}
