import { strings } from '../../strings';

// Yazmadan önce: sorgu boş ve hiç süzgeç yokken sonuçların yerinde.
export function SearchIdle() {
  return <p className="px-margin pt-1 font-sans text-body text-ink-muted">{strings.search.hint}</p>;
}
