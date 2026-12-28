// Uygulamanın ayrı adla sakladığı defter kopyalarının adları: kurucular ve onların tersi (saf işlevler).
import { JOURNAL_SCHEMA_VERSION, type JournalSourceVersion } from './model';

// kept: yedekten geri yüklemeden önceki defter; corrupt: okunamayıp kenara alınan dosya; older: eski biçimin kopyası.
export type CopyKind = 'kept' | 'corrupt' | 'older';

// time: adın taşıdığı an (ms). attempt: aynı anda çakışmada kurucuya verilen sıra (0: eksiz).
export interface CopyName {
  kind: CopyKind;
  time: number;
  attempt: number;
  // Yalnızca older: dosyanın yazıldığı sürüm.
  version?: JournalSourceVersion;
}

const suffix = (attempt: number) => (attempt === 0 ? '' : `-${attempt + 1}`);

export function corruptFileName(time: number, attempt: number): string {
  return `defter.bozuk-${time}${suffix(attempt)}.json`;
}

export function keptCopyFileName(time: number, attempt: number): string {
  return `onceki-kayit-${time}${suffix(attempt)}.json`;
}

// Geçişte alınan kopya; version: dosyanın yazıldığı sürüm.
export function olderCopyFileName(version: JournalSourceVersion, time: number, attempt: number): string {
  return `defter.s${version}-${time}${suffix(attempt)}.json`;
}

const PATTERN = /^(onceki-kayit|defter\.bozuk|defter\.s[1-9])-(\d+)(?:-(\d+))?\.json$/;

// Kurucuların tam tersi; kalıba uymayan her ad için null.
export function parseCopyName(name: string): CopyName | null {
  const match = PATTERN.exec(name);
  if (!match) {
    return null;
  }
  const [, prefix, timeText, suffixText] = match;
  const time = Number(timeText);
  const attempt = suffixText === undefined ? 0 : Number(suffixText) - 1;
  if (Number.isNaN(new Date(time).getTime()) || attempt < 0) {
    return null;
  }
  let parsed: CopyName;
  let rebuilt: string;
  if (prefix === 'onceki-kayit') {
    parsed = { kind: 'kept', time, attempt };
    rebuilt = keptCopyFileName(time, attempt);
  } else if (prefix === 'defter.bozuk') {
    parsed = { kind: 'corrupt', time, attempt };
    rebuilt = corruptFileName(time, attempt);
  } else {
    const version = Number(prefix.slice('defter.s'.length));
    if (version > JOURNAL_SCHEMA_VERSION) {
      return null;
    }
    parsed = { kind: 'older', time, attempt, version: version as JournalSourceVersion };
    rebuilt = olderCopyFileName(version as JournalSourceVersion, time, attempt);
  }
  // Kurucunun yazmayacağı yazım (baştaki sıfır, "-1" eki) bizim dosyamız değildir.
  return rebuilt === name ? parsed : null;
}
