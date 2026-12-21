import { Link } from '../lib/navigation';
import { SEARCH_ROUTE } from '../lib/route';
import { strings } from '../strings';

// Büyüteç simgesi; renk yazı renginden (temadan) gelir.
export function SearchIcon() {
  return (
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
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </svg>
  );
}

// Üst satırın sağındaki arama düğmesi: 48×48 hedef. Sağ kenar hizası TopBar'daki düğme grubundan gelir.
export function SearchButton() {
  return (
    <Link
      to={SEARCH_ROUTE}
      aria-label={strings.nav.search}
      className="flex size-touch items-center justify-center rounded-full text-ink active:bg-paper-alt"
    >
      <SearchIcon />
    </Link>
  );
}
