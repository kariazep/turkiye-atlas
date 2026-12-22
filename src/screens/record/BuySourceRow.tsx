import type { BuySource } from '../../data/atlas/types';
import { buySourceMeta } from '../recordText';

// "Nereden alınır" satırı: ad, tür ve ilçe, kısa not. Kaydı olmadığı için dokunulmaz.
export function BuySourceRow({ source }: { source: BuySource }) {
  return (
    <li className="group px-margin">
      <div className="flex flex-col border-b border-divider py-3 group-last:border-b-0">
        <span className="font-serif text-item font-semibold text-ink wrap-anywhere">{source.name}</span>
        <span className="font-sans text-meta text-ink-muted">{buySourceMeta(source)}</span>
        {source.note ? <span className="font-sans text-body text-ink">{source.note}</span> : null}
      </div>
    </li>
  );
}
