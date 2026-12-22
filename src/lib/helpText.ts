// Uygulama içi yardımın kaynağı docs/KULLANIM.md'dir. Bu saf ayrıştırıcı yalnızca o dosyanın kullandığı biçimleri tanır:
// # başlık (atlanır; ekranın kendi başlığı var), ## bölüm, paragraf, "- " madde, iki boşluk girintili iç madde, **kalın** ve
// ters tırnak (düz metin olur). Başka her biçim hatadır: kılavuza eklenirse ekranda bozuk görünmeden testte yakalanır.

export interface HelpSpan {
  text: string;
  strong: boolean;
}

export interface HelpItem {
  spans: HelpSpan[];
  // İç maddeler; bir düzeyden derini yoktur.
  children: HelpSpan[][];
}

export type HelpBlock = { kind: 'paragraph'; spans: HelpSpan[] } | { kind: 'list'; items: HelpItem[] };

export interface HelpSection {
  // İlk ##'den önceki giriş bölümünde null.
  title: string | null;
  blocks: HelpBlock[];
}

// Satırın ya da maddenin başında özel anlamı olan işaretler: girinti, başlık, alıntı, tablo, öteki madde ve numara
// işaretleri, ayraç, kod bloğu. "**kalın**" ile başlayan metin serbesttir.
const BLOCK_MARKER = /^(\s|#|>|\||[-+*](\s|$)|\d+[.)](\s|$)|--|==|~~~|```)/;
// Kalın ve ters tırnak ayıklandıktan sonra düz metinde kalmaması gerekenler: bağlantı, görsel, tablo, eğik, üstü çizili,
// kaçış, HTML, çıplak adres.
const INLINE_MARKER = /[*`|\\[\]]|~~|__|(?<![\p{L}\p{N}])_\S|<[\p{L}/!?]|&#?\w+;|https?:/u;
const CODE_OR_STRONG = /`([^`]+)`|\*\*(?!\s)((?:`[^`]+`|[^*`])+)(?<!\s)\*\*/g;

function unsupported(line: number, text: string): Error {
  return new Error(`Kılavuz, satır ${line}: tanınmayan biçim: ${text}`);
}

function parseSpans(text: string, line: number): HelpSpan[] {
  if (BLOCK_MARKER.test(text)) {
    throw unsupported(line, text);
  }
  const spans: HelpSpan[] = [];
  const add = (part: string, strong: boolean) => {
    const last = spans.at(-1);
    if (last?.strong === strong) {
      last.text += part;
    } else if (part !== '') {
      spans.push({ text: part, strong });
    }
  };
  // Ters tırnağın içi denetlenmez: işaretler orada düz metindir.
  const addChecked = (part: string, strong: boolean) => {
    if (INLINE_MARKER.test(part.replace(/`[^`]+`/g, ''))) {
      throw unsupported(line, text);
    }
    add(part.replace(/`([^`]+)`/g, '$1'), strong);
  };
  let end = 0;
  for (const match of text.matchAll(CODE_OR_STRONG)) {
    addChecked(text.slice(end, match.index), false);
    if (match[1] !== undefined) {
      add(match[1], false);
    } else {
      addChecked(match[2], true);
    }
    end = match.index + match[0].length;
  }
  addChecked(text.slice(end), false);
  return spans;
}

export function parseHelpText(source: string): HelpSection[] {
  const sections: HelpSection[] = [];
  // Alt alta satırlar tek paragraftır; paragraf boş satırda, maddede, başlıkta ya da dosya sonunda biter.
  let paragraph: { line: number; text: string } | null = null;

  const blocks = (): HelpBlock[] => {
    if (sections.length === 0) {
      sections.push({ title: null, blocks: [] });
    }
    return sections[sections.length - 1].blocks;
  };
  const endParagraph = () => {
    if (paragraph !== null) {
      blocks().push({ kind: 'paragraph', spans: parseSpans(paragraph.text, paragraph.line) });
      paragraph = null;
    }
  };

  let previousBlank = true;
  source.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const text = raw.trimEnd();
    const afterBlank = previousBlank;
    previousBlank = text === '';
    if (text === '') {
      endParagraph();
      return;
    }
    // Ana başlık yalnızca dosyanın başında olur.
    if (text.startsWith('# ') && sections.length === 0 && paragraph === null) {
      return;
    }
    if (text.startsWith('## ')) {
      endParagraph();
      const spans = parseSpans(text.slice(3), line);
      if (spans.some(({ strong }) => strong)) {
        throw unsupported(line, text);
      }
      sections.push({ title: spans.map((span) => span.text).join(''), blocks: [] });
      return;
    }
    const item = /^( {2})?- (.*)$/.exec(text);
    if (item !== null) {
      endParagraph();
      const target = blocks();
      const last = target.at(-1);
      const spans = parseSpans(item[2], line);
      if (item[1] === undefined) {
        if (last?.kind === 'list') {
          last.items.push({ spans, children: [] });
        } else {
          target.push({ kind: 'list', items: [{ spans, children: [] }] });
        }
      } else if (last?.kind === 'list') {
        last.items[last.items.length - 1].children.push(spans);
      } else {
        throw unsupported(line, text);
      }
      return;
    }
    // Boş satır olmadan listenin altına yazılan metin, maddenin devamı sayılırdı.
    if (BLOCK_MARKER.test(text) || (!afterBlank && paragraph === null && blocks().at(-1)?.kind === 'list')) {
      throw unsupported(line, text);
    }
    if (paragraph === null) {
      paragraph = { line, text };
    } else {
      paragraph.text += ` ${text}`;
    }
  });
  endParagraph();
  return sections;
}
