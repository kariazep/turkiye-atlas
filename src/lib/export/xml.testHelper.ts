// Testler için küçük ve katı bir XML okuyucusu: yazıcıdan bağımsızdır, düzgün olmayan metinde hata fırlatır. Yorum, CDATA
// ve belge türü tanımı tanımaz; yazılan dosyada bunların hiçbiri yoktur.
export interface XmlElement {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: XmlElement[];
  // Yalnızca kendi metni; alt öğelerin arasındaki boşluk da buradadır.
  text: string;
}

const DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>\n';
// XML 1.0'ın karakter kümesi; tek kalmış vekil harf bu kümede değildir.
const VALID = /^[\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]*$/u;
// Öznitelik adının ad alanı ön eki olabilir (xml:space).
const TOKEN = /<(\/?)([A-Za-z]+)((?:\s+[A-Za-z:]+="[^"<]*")*)\s*(\/?)>|([^<]+)/y;
const NAMED: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(raw: string): string {
  // Okuyucu, varlık yazımından önce satır sonlarını LF yapar.
  return raw.replace(/\r\n?/g, '\n').replace(/&([^;]*;)?/g, (whole, body: string | undefined) => {
    const name = body?.slice(0, -1) ?? '';
    const code = /^#(\d+)$/.exec(name)?.[1];
    const value = code === undefined ? NAMED[name] : String.fromCodePoint(Number(code));
    if (value === undefined) {
      throw new Error(`Geçersiz varlık: ${whole}`);
    }
    return value;
  });
}

function readAttributes(raw: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const [, name, value] of raw.matchAll(/([A-Za-z:]+)="([^"]*)"/g)) {
    if (Object.hasOwn(attributes, name)) {
      throw new Error(`Yinelenen öznitelik: ${name}`);
    }
    attributes[name] = decode(value);
  }
  return attributes;
}

export function readXml(text: string): XmlElement {
  if (!text.startsWith(DECLARATION) || !VALID.test(text)) {
    throw new Error('XML bildirimi yok ya da geçersiz karakter var');
  }
  const root: XmlElement = { name: '', attributes: {}, children: [], text: '' };
  const open = [root];
  TOKEN.lastIndex = DECLARATION.length;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (!match) {
      throw new Error(`Okunamadı: ${text.slice(at, at + 40)}`);
    }
    const [, closing, name, attributes, empty, chars] = match;
    const current = open[open.length - 1];
    if (chars !== undefined) {
      current.text += decode(chars);
    } else if (closing) {
      if (current === root || current.name !== name) {
        throw new Error(`Kapanış tutmuyor: ${name}`);
      }
      open.pop();
    } else {
      const element: XmlElement = { name, attributes: readAttributes(attributes), children: [], text: '' };
      current.children.push(element);
      if (!empty) {
        open.push(element);
      }
    }
  }
  if (open.length !== 1 || root.children.length !== 1 || root.text.trim() !== '') {
    throw new Error('Tek kök öğe bekleniyordu');
  }
  return root.children[0];
}

export const childrenNamed = (element: XmlElement, name: string): XmlElement[] =>
  element.children.filter((child) => child.name === name);

// Tek alt öğenin metni; yoksa ya da birden çoksa undefined.
export function childText(element: XmlElement, name: string): string | undefined {
  const found = childrenNamed(element, name);
  return found.length === 1 ? found[0].text : undefined;
}
