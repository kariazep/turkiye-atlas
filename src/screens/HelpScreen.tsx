import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode, type Ref } from 'react';
import guide from '../../docs/KULLANIM.md?raw';
import { Screen, ScreenHeader } from '../components/Screen';
import { BELOW_STATUS_BAR } from '../components/scrollClasses';
import { parseHelpText, type HelpBlock, type HelpSection, type HelpSpan } from '../lib/helpText';
import { useNavigation } from '../lib/navigation';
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

const SECTION = 'flex flex-col gap-3 border-t border-divider px-margin pt-5 pb-6 first-of-type:border-t-0 first-of-type:pt-0';
// outline-none bilerek yoktur: içindekilerden klavyeyle atlanınca odak halkası görünür (theme.css, :focus-visible).
const SECTION_TITLE = `font-serif text-item font-semibold text-ink ${BELOW_STATUS_BAR}`;

// Bölümler ve parçalar dosyadaki sırayla çizilir ve hiç değişmez; anahtar sıra numarasıdır.
export function HelpSections({ sections }: { sections: readonly HelpSection[] }) {
  // İçindekilerden atlanacak başlıklar, bölüm adıyla. Adres değişmez: çapa bağlantısı hash yönlendiriciyi bozardı.
  const headings = useRef(new Map<string, HTMLHeadingElement>());
  const jumpTo = (title: string) => {
    const heading = headings.current.get(title);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  };
  return sections.map(({ title, blocks }, index) => {
    const body = blocks.map((block, blockIndex) => <Block key={blockIndex} block={block} onJump={jumpTo} />);
    if (title !== null && blocks.some(({ kind }) => kind === 'contents')) {
      return (
        <CollapsibleSection key={index} title={title}>
          {body}
        </CollapsibleSection>
      );
    }
    const keep: Ref<HTMLHeadingElement> = (heading) => {
      if (title !== null && heading !== null) {
        headings.current.set(title, heading);
      }
    };
    return (
      <section key={index} className={SECTION}>
        {title === null ? null : (
          <h2 ref={keep} tabIndex={-1} className={SECTION_TITLE}>
            {title}
          </h2>
        )}
        {body}
      </section>
    );
  });
}

// İçindekilerin son hâli, yalnızca bellekte. Ekrandan çıkılıp geri dönülünce liste aynı hâlde kurulur; yoksa sayfa kısalır ve
// geri yüklenen kaydırma konumu (navigation.tsx) yanlış yere düşerdi.
let wasContentsOpen = false;

// İçindekiler bölümü: başlığı düğmedir, yeni gidişte kapalı başlar; atlayınca açık kalır.
function CollapsibleSection({ title, children }: { title: string; children: ReactNode }) {
  const { restored } = useNavigation();
  const [open, setOpen] = useState(() => restored && wasContentsOpen);
  // Yeni gidişte kapalı kurulduğu için hatırlanan hâl de sıfırlanır.
  useEffect(() => {
    wasContentsOpen = open;
  }, [open]);
  const bodyId = useId();
  return (
    <section className={SECTION}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={() => setOpen(!open)}
          className="min-h-touch-min w-full text-left font-sans text-body font-semibold text-accent"
        >
          {title}
        </button>
      </h2>
      {open ? (
        <div id={bodyId} className="flex flex-col gap-3">
          {children}
        </div>
      ) : null}
    </section>
  );
}

// Dönüş türü bilerek yazılıdır: yeni bir blok türü burada karşılanmazsa derleme hata verir, ekran sessizce boş kalmaz.
function Block({ block, onJump }: { block: HelpBlock; onJump: (title: string) => void }): ReactElement {
  switch (block.kind) {
    case 'paragraph':
      return (
        <p className={BODY}>
          <Spans spans={block.spans} />
        </p>
      );
    case 'list':
      return (
        <ul className="flex list-disc flex-col gap-2 pl-5">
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
      );
    case 'contents':
      return (
        <ul className="flex flex-col">
          {block.entries.map(({ title }) => (
            <li key={title}>
              <button type="button" onClick={() => onJump(title)} className="min-h-touch w-full text-left font-sans text-body text-accent">
                {title}
              </button>
            </li>
          ))}
        </ul>
      );
  }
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
