import { LabelLine } from '../../components/Screen';
import { sourceLinks } from '../../data/atlas/derive';
import type { RecordIds, RecordLink } from '../../data/atlas/types';
import { strings } from '../../strings';

interface SourceListProps {
  record: { sources?: readonly string[]; ids?: RecordIds; links?: readonly RecordLink[] };
  registry: ReadonlyMap<string, { url?: string }>;
}

// "KAYNAKLAR" etiketi ve kaynak adları. Adresi bilinen ad sistem tarayıcısında açılan bağlantıdır, bilinmeyen düz
// metindir. Kaydın kendi bağlantıları (links) sonda, her biri kendi satırındadır. Kendi yerinde çizilmez.
export function SourceList({ record: { sources, ids, links }, registry }: SourceListProps) {
  if (sources === undefined) {
    return null;
  }
  return (
    <div>
      <LabelLine>{strings.record.sourcesLabel}</LabelLine>
      <ul aria-label={strings.record.sourcesListLabel} className="mt-1 flex flex-wrap gap-x-4 font-sans text-meta">
        {sourceLinks({ sources, ids }, registry).map(({ name, url }) => (
          <li key={name}>
            {url === null ? (
              <span className="flex min-h-touch-min items-center text-ink-muted">{name}</span>
            ) : (
              <ExternalLink href={url}>{name}</ExternalLink>
            )}
          </li>
        ))}
        {links?.map((link) => (
          <li key={link.url} className="basis-full">
            <ExternalLink href={link.url}>{link.label}</ExternalLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-touch-min min-w-touch-min items-center text-ink underline underline-offset-4 active:bg-paper-alt"
    >
      {children}
    </a>
  );
}
