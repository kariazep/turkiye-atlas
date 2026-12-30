// Yalnızca testlerin kullandığı erişilebilirlik taramaları: çizilen ağaca ve sınıf adlarına bakar. Gerçek ekran
// ölçüsünü, taşmayı ve ekran okuyucunun okuyuşunu ölçemez; onlar telefonda denenir.
import { BUY_ICON_PATHS, FOOD_ICON_PATHS, PLACE_ICON_PATHS, VENUE_ICON_PATHS } from '../components/kindIconPaths';
import { MIN_MARK_DISTANCE } from '../lib/map/constants';
import { strings } from '../strings';
import type { FakeNode } from './dom.testHelper';

export interface Element {
  tag: string;
  attrs: Readonly<Record<string, string>>;
  children: (Element | string)[];
  parent: Element | null;
}

// Taramadan bilerek ayrılan öğe: adı, nedeni ve onu tanıyan koşul.
export interface Exception {
  name: string;
  reason: string;
  matches: (element: Element) => boolean;
}

const VOID_TAGS = new Set(['input', 'br', 'hr', 'img']);
const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };
const unescape = (text: string) => text.replace(/&(amp|lt|gt|quot|#x27);/g, (_, name: string) => ENTITIES[name]);

// renderToStaticMarkup çıktısını ağaca çevirir. Genel bir HTML ayrıştırıcısı değildir: React'in düzgün kapanan,
// öznitelikleri çift tırnaklı çıktısını tanır, tanımadığı biçimde hata verir.
export function parseMarkup(markup: string): Element {
  const root: Element = { tag: '#root', attrs: {}, children: [], parent: null };
  let open = root;
  for (const [token, closing, tag, attrs] of markup.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+="[^"]*")*)\s*\/?>|[^<]+|</g)) {
    if (tag === undefined) {
      if (token === '<') {
        throw new Error('Çizimde tanınmayan etiket var');
      }
      open.children.push(unescape(token));
    } else if (closing) {
      if (open.tag !== tag.toLowerCase() || !open.parent) {
        throw new Error(`Çizimde </${tag}> beklenmiyordu`);
      }
      open = open.parent;
    } else {
      const element: Element = {
        tag: tag.toLowerCase(),
        attrs: Object.fromEntries([...attrs.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1].toLowerCase(), unescape(m[2])])),
        children: [],
        parent: open,
      };
      open.children.push(element);
      if (!VOID_TAGS.has(element.tag)) {
        open = element;
      }
    }
  }
  if (open !== root) {
    throw new Error(`Çizimde <${open.tag}> kapanmadı`);
  }
  return root;
}

// Taklit belgedeki (dom.testHelper) ağacın aynı biçimdeki kopyası; react-dom'un öğeye öznitelik olarak değil doğrudan
// yazdığı stil ve form alanının türü de aktarılır.
export function fromFake(node: FakeNode, parent: Element | null = null): Element {
  const attrs = Object.fromEntries(node.attributes);
  const style = Object.entries(node.style).filter(([, value]) => typeof value === 'string' && value !== '');
  if (style.length > 0) {
    attrs.style = style.map(([name, value]) => `${name}:${String(value)}`).join(';');
  }
  const { type } = node as FakeNode & { type?: unknown };
  if (typeof type === 'string') {
    attrs.type = type;
  }
  const element: Element = { tag: node.nodeName.toLowerCase(), attrs, children: [], parent };
  element.children = node.childNodes.map((child) => (child.nodeType === 3 ? child.textContent : fromFake(child, element)));
  return element;
}

export function descendants(element: Element): Element[] {
  return element.children.flatMap((child) => (typeof child === 'string' ? [] : [child, ...descendants(child)]));
}

export function textOf(element: Element): string {
  return element.children.map((child) => (typeof child === 'string' ? child : textOf(child))).join('');
}

export function ancestor(element: Element, matches: (item: Element) => boolean): Element | null {
  let current = element.parent;
  while (current && !matches(current)) {
    current = current.parent;
  }
  return current;
}

// "active:", "supports-[height:1dvh]:" gibi ön ekler atılır; köşeli ayraç içindeki iki nokta ön ek değildir.
export function classesOf({ attrs }: Element): string[] {
  return (attrs.class ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((name) => name.replace(/^(?:(?:\[[^\]]*\]|[^:[\]])+:)+/, ''));
}

const describeElement = (element: Element) =>
  `<${element.tag}> "${(element.attrs['aria-label'] ?? textOf(element)).slice(0, 40)}" [${element.attrs.class ?? ''}]`;

// Kurala uymayan öğeler; istisnalar ayrılır ve kullanıldıkları used'a yazılır (kullanılmayan istisna listede kalmasın).
function report(found: Element[], exceptions: readonly Exception[], used: Set<string>): string[] {
  return found.flatMap((element) => {
    const exception = exceptions.find((item) => item.matches(element));
    if (exception) {
      used.add(exception.name);
      return [];
    }
    return [describeElement(element)];
  });
}

/* Dokunma hedefi */

// theme.css'teki touch-min (48), touch (48) ve nav-item (52) ölçülerinden gelen, bugün kullanılan sınıflar.
export const TOUCH_CLASSES = ['min-h-touch-min', 'min-h-touch', 'min-h-nav-item', 'size-touch-min', 'size-touch'];
const isTouchClass = (name: string) => TOUCH_CLASSES.includes(name);
const TARGET_TAGS = ['button', 'a', 'input', 'textarea', 'select'];

export const TOUCH_EXCEPTIONS: readonly Exception[] = [
  {
    name: 'Haritadaki il',
    reason: 'Hedef ilin haritadaki biçimidir, boyu coğrafyadan gelir; küçük kalan komşu il için haritanın altında çip vardır, 81 il İller ekranında tam boy satırdır.',
    matches: ({ tag, children }) =>
      tag === 'a' && children.length === 1 && typeof children[0] !== 'string' && children[0].attrs['data-plate'] !== undefined,
  },
  {
    name: 'Dosya alanı',
    reason: 'Ekranda çizilmez (hidden) ve odaklanmaz; ona "Geri yükle" ya da "GPX dosyası seç" düğmesi dokunur.',
    matches: ({ attrs }) => attrs.type === 'file' && attrs.hidden !== undefined && attrs.tabindex === '-1',
  },
  {
    name: 'Mekânı da işaretle kutusu',
    reason: 'Kutu 20 pikseldir; hedef onu ve yazısını saran, en az 48 yüksekliğindeki etikettir.',
    matches: (element) =>
      element.attrs.type === 'checkbox' && element.parent?.tag === 'label' && classesOf(element.parent).some(isTouchClass),
  },
];

export function touchProblems(root: Element, used = new Set<string>()): string[] {
  const small = descendants(root).filter((item) => TARGET_TAGS.includes(item.tag) && !classesOf(item).some(isTouchClass));
  return report(small, TOUCH_EXCEPTIONS, used);
}

// Yatay dolgusu olmayan düğmenin genişliği yazısından gelir: gövde boyunda altı harf 48 pikseli bulmayabilir ("Yenile").
const SHORT_TEXT = 6;
// En az genişliği veren sınıflar; alt gezinme öğesi satırın dörtte biridir.
const WIDTH_CLASS = /^(?:min-w-touch-min|size-touch(?:-min)?|w-full|px-.+|min-h-nav-item)$/;

// Yalnızca kısa yazı taşıyan düğme ve bağlantılara bakar; uzun yazı hedefi kendisi genişletir.
export function widthProblems(root: Element): string[] {
  const narrow = descendants(root).filter((item) => {
    const { length } = textOf(item).trim();
    return ['button', 'a'].includes(item.tag) && length > 0 && length <= SHORT_TEXT && !classesOf(item).some((name) => WIDTH_CLASS.test(name));
  });
  return narrow.map(describeElement);
}

// Haritadaki işaretler: çerçevede yüzdeyle konumlanan düğmeler. Merkezleri birbirine en az hedef kadar uzaktır.
export function mapMarks(root: Element): Element[] {
  return descendants(root).filter(({ tag, attrs }) => tag === 'button' && /^left:[\d.]+%;top:[\d.]+%$/.test(attrs.style ?? ''));
}

export function markDistanceProblems(root: Element): string[] {
  const placed = mapMarks(root).map((mark) => {
    const [width, height] = [...(mark.parent?.attrs.style ?? '').matchAll(/\d+/g)].map(Number);
    const [left, top] = [...mark.attrs.style.matchAll(/[\d.]+/g)].map(Number);
    return { mark, x: (left / 100) * width, y: (top / 100) * height };
  });
  return placed.flatMap((a, index) =>
    placed
      .slice(index + 1)
      .filter((b) => !(Math.hypot(a.x - b.x, a.y - b.y) >= MIN_MARK_DISTANCE - 1e-6))
      .map((b) => `${describeElement(a.mark)} · ${describeElement(b.mark)}`),
  );
}

/* Adlar */

function byId(root: Element, id: string): Element | undefined {
  return descendants(root).find((item) => item.attrs.id === id);
}

// Öğenin içinden okunan yazı: gizli dallar sayılmaz, içerideki adlı simge kendi adıyla sayılır.
function spokenText(element: Element): string {
  return element.children
    .map((child) => {
      if (typeof child === 'string') {
        return child;
      }
      return child.attrs['aria-hidden'] === 'true' ? '' : (child.attrs['aria-label'] ?? spokenText(child));
    })
    .join('');
}

function nameOf(root: Element, element: Element): string {
  const { attrs, tag } = element;
  if (attrs['aria-labelledby'] !== undefined) {
    return attrs['aria-labelledby'].split(' ').map((id) => textOf(byId(root, id) ?? { ...element, children: [] })).join(' ').trim();
  }
  if (attrs['aria-label'] !== undefined) {
    return attrs['aria-label'].trim();
  }
  if (tag === 'button' || tag === 'a') {
    return spokenText(element).trim();
  }
  // Form alanı: etiketi (for) ya da onu saran etiket. placeholder ad sayılmaz.
  const label = descendants(root).find((item) => item.tag === 'label' && attrs.id !== undefined && item.attrs.for === attrs.id);
  return textOf(label ?? ancestor(element, (item) => item.tag === 'label') ?? { ...element, children: [] }).trim();
}

const isHidden = (element: Element) =>
  element.attrs['aria-hidden'] === 'true' || ancestor(element, (item) => item.attrs['aria-hidden'] === 'true') !== null;

// Adsız düğme, bağlantı ve form alanı; ne gizli ne adlı svg; okunuşu olmayan görsel.
export function nameProblems(root: Element): string[] {
  const unnamed = descendants(root).filter((item) => {
    if (isHidden(item)) {
      return false;
    }
    if (item.tag === 'svg') {
      // İçinde bağlantı olan çizim "img" olamaz (içi okunmazdı); adlı bir gruptur.
      const role = descendants(item).some(({ tag }) => tag === 'a') ? 'group' : 'img';
      return item.attrs.role !== role || nameOf(root, item) === '';
    }
    if (item.tag === 'img') {
      return (item.attrs.alt ?? '').trim() === '';
    }
    return (TARGET_TAGS.includes(item.tag) || item.tag === 'dialog') && nameOf(root, item) === '';
  });
  return unnamed.map(describeElement);
}

const KIND_NAMES = new Map<string, string>(
  [
    [PLACE_ICON_PATHS, strings.placeKinds],
    [FOOD_ICON_PATHS, strings.foodCategories],
    [VENUE_ICON_PATHS, strings.venueRoles],
    [BUY_ICON_PATHS, strings.buyKinds],
  ].flatMap(([paths, names]) => Object.entries(paths).map(([kind, d]): [string, string] => [d, (names as Record<string, string>)[kind]])),
);

// Çizimdeki tür simgeleri ve türlerinin adı.
export function kindIcons(root: Element): { icon: Element; kind: string }[] {
  return descendants(root).flatMap((icon) => {
    const [shape] = icon.tag === 'svg' ? descendants(icon) : [];
    const kind = KIND_NAMES.get(shape?.attrs.d ?? '');
    return kind === undefined ? [] : [{ icon, kind }];
  });
}

// Tür simgesi ya kendi türünün adını taşır ya da o ad satırın yazısında geçer.
export function kindIconProblems(root: Element): string[] {
  return kindIcons(root)
    .filter(({ icon, kind }) => {
      if (icon.attrs['aria-label'] !== undefined) {
        return icon.attrs['aria-label'] !== kind;
      }
      const row = ancestor(icon, (item) => item.tag === 'a') ?? icon.parent;
      return !row || !textOf(row).includes(kind);
    })
    .map(({ icon, kind }) => `${kind}: ${describeElement(icon.parent ?? icon)}`);
}

/* Başlıklar */

// Ekranın başlık düzeni. Kip sayfası (dialog) açıkken arkası okunmaz, ama başlığı ekranın altında bir düzeydir: ekranın
// h1'i tek kalır, sayfa h2 ile başlar.
export function headingProblems(root: Element): string[] {
  const headings = (scope: Element, inDialog: boolean) =>
    descendants(scope)
      .filter((item) => /^h[1-6]$/.test(item.tag) && (ancestor(item, ({ tag }) => tag === 'dialog') !== null) === inDialog)
      .map((item) => ({ level: Number(item.tag[1]), text: textOf(item) }));
  const problems: string[] = [];
  const checkSteps = (items: { level: number; text: string }[], start: number) => {
    let previous = start;
    for (const { level, text } of items) {
      if (level > previous + 1) {
        problems.push(`h${previous} → h${level}: ${text}`);
      }
      previous = level;
    }
  };
  const screen = headings(root, false);
  const titles = screen.filter(({ level }) => level === 1);
  if (titles.length !== 1 || screen[0]?.level !== 1) {
    problems.push(`ekranda ${titles.length} h1 var; ilk başlık h${screen[0]?.level}`);
  }
  checkSteps(screen, 0);
  for (const dialog of descendants(root).filter(({ tag }) => tag === 'dialog')) {
    const items = headings(dialog, true);
    if (items[0]?.level !== 2 || items.some(({ level }) => level === 1)) {
      problems.push(`kip sayfası h2 ile başlamıyor: ${items.map(({ level }) => `h${level}`).join(' ')}`);
    }
    checkSteps(items, 1);
  }
  return problems.concat([...screen].filter(({ text }) => text.trim() === '').map(({ level }) => `boş h${level}`));
}

/* Yazı boyu */

const FIXED_HEIGHT = /^(?:h|max-h|size)-(?!(?:auto|fit|min|max|none)$)/;
const ONE_LINE = /^(?:whitespace-nowrap|text-nowrap|truncate)$/;

const scrollsInside = (element: Element) => descendants(element).some((item) => classesOf(item).includes('overflow-y-auto'));
const hasClass = (element: Element, name: string) => classesOf(element).includes(name);
// Liste satırının ek satırı (RecordRow "extra"); ek bilgi satırı kesilmez, bu kurala girmez.
const isRowLine = (element: Element) =>
  element.tag === 'span' && hasClass(element, 'truncate') && hasClass(element, 'mt-0.5') && ancestor(element, ({ tag }) => tag === 'a')?.parent?.tag === 'li';
const isVenuesLine = (element: Element) => /^Nere(?:de yenir|den alınır): /.test(textOf(element));

export const TEXT_EXCEPTIONS: readonly Exception[] = [
  {
    name: 'İl sayfasının bölüm sekmeleri',
    reason: 'Sekme adı bölünmez; sığmazsa yalnızca sekme satırı yana kayar.',
    matches: (element) =>
      element.tag === 'button' && element.parent?.tag === 'nav' && hasClass(element.parent, 'overflow-x-auto'),
  },
  {
    name: 'Liste satırının etiketleri',
    reason: 'Her etiket tek satırda kalır (tasarım 9.1); sığmayan etiket bütün olarak alta geçer.',
    matches: (element) => hasClass(element, 'whitespace-nowrap') && hasClass(element, 'flex-wrap'),
  },
  {
    name: 'Arama satırının eşleşme satırı',
    reason: 'Tek satırdır, sığmazsa üç noktayla kesilir (tasarım 9.1); tamamı kaydın sayfasındadır.',
    matches: (element) => isRowLine(element) && !isVenuesLine(element),
  },
  {
    name: 'Lezzet satırının mekân satırı',
    reason: 'Tek satırdır, sığmazsa üç noktayla kesilir (tasarım 9.1); mekânların tamamı kaydın sayfasındadır.',
    matches: (element) => isRowLine(element) && isVenuesLine(element),
  },
  {
    name: 'Büyük damga',
    reason: 'Harfler çizimin parçasıdır, damgayla birlikte ölçülür; ekran okuyucudan gizlidir, ad ve tarih sayfada ayrıca yazar.',
    matches: (element) => element.tag === 'svg' && element.attrs['aria-hidden'] === 'true' && hasClass(element, 'size-stamp'),
  },
  {
    name: 'Alttan açılan sayfa',
    reason: 'İşaret sayfası, Süzgeçler, durak seçimi, damga eşiği, hedef, kutlama, gezi ve liste formu, liste seçimi ve sıralama kapsamı ekranın en çok yüzde 85’ini kaplar; sığmayan içerik kesilmez, sayfanın içi kayar.',
    matches: (element) => element.tag === 'dialog' && !hasClass(element, 'h-full') && scrollsInside(element),
  },
  {
    name: 'Tanıtım',
    reason: 'Tam ekrandır (h-full); sığmayan içerik kesilmez, adımın içi kayar.',
    matches: (element) => element.tag === 'dialog' && hasClass(element, 'h-full') && scrollsInside(element),
  },
];

// Yazı taşıyan öğede sabit yükseklik ya da satır kırmama: yazı büyüyünce kesilir ya da taşar.
export function textProblems(root: Element, used = new Set<string>()): string[] {
  const fixed = descendants(root).filter(
    (item) =>
      textOf(item).trim() !== '' &&
      (classesOf(item).some((name) => FIXED_HEIGHT.test(name) || ONE_LINE.test(name)) || /(?:^|[;-])height:/.test(item.attrs.style ?? '')),
  );
  return report(fixed, TEXT_EXCEPTIONS, used);
}

// Alt gezinmenin etiketleri yalnızca ölçeklenmeyen yazı boyunu taşır.
export function navProblems(root: Element): string[] {
  const nav = descendants(root).find(({ attrs }) => attrs['data-bottom-nav'] !== undefined);
  const links = nav ? descendants(nav).filter(({ tag }) => tag === 'a') : [];
  if (!nav || links.length !== 4) {
    return [`alt gezinmede ${links.length} bağlantı var`];
  }
  const scaled = descendants(nav).filter((item) =>
    classesOf(item).some((name) => /^text-(?:title|heading|item|hook|body|meta|label)$/.test(name)),
  );
  return [...links.filter((item) => !classesOf(item).includes('text-nav')), ...scaled].map(describeElement);
}
