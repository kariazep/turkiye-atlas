import { useNavigation } from '../lib/navigation';
import type { Route } from '../lib/route';
import { strings } from '../strings';

// Yalnızca simgeli geri düğmesi: 48×48 hedef; simge 24'lük kenar boşluğuna hizalı. parent: useNavigation().back'teki gibi.
export function BackButton({ parent }: { parent?: Route }) {
  const { back } = useNavigation();
  return (
    <button
      type="button"
      aria-label={strings.nav.back}
      onClick={() => back(parent)}
      className="ml-3 flex size-touch items-center justify-center rounded-full text-ink active:bg-paper-alt"
    >
      <svg
        aria-hidden="true"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>
  );
}
