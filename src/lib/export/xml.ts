// Dışa verilen XML'in ortak parçaları (saf): bildirim, kaçış ve açılış etiketi.
export const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

// XML 1.0'da yeri olmayan karakterler: denetim karakterleri, U+FFFE, U+FFFF ve tek kalmış vekil harfler (eşli olanlar u
// bayrağıyla tek karakter sayılır).
const INVALID_CHARACTERS = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;
// Satır başı çıplak yazılırsa okuyucu onu satır sonuna çevirir.
const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\r': '&#13;' };

export const escapeXml = (value: string): string => value.replace(INVALID_CHARACTERS, '').replace(/[&<>"\r]/g, (char) => ESCAPES[char]);

export type Attributes = Readonly<Record<string, string>>;

export const openTag = (name: string, attributes: Attributes = {}): string =>
  `<${[name, ...Object.entries(attributes).map(([key, value]) => `${key}="${escapeXml(value)}"`)].join(' ')}>`;
