import type { ReactNode } from 'react';
import { Link } from '../lib/navigation';
import { JOURNAL_ROUTE, MAP_ROUTE, NEARBY_ROUTE, PROVINCES_ROUTE, type Route } from '../lib/route';
import { strings } from '../strings';

// Etkin öğe: Yakınımda ekranında "Yakınımda", Harita ve Rotam'da "Harita", Defterim'de, Pasaport'ta, ilin pasaport
// sayfasında, İstatistik'te, yıl özetinde, Geziler'de, gezi sayfasında, Listelerim'de ve liste sayfasında "Defterim",
// iller, il ve kayıt ekranlarında "İller". Arama ekranında hiçbiri (null).
// sayfasında, İstatistik'te, yıl özetinde, Listelerim'de, liste sayfasında ve kendi yerin formunda "Defterim", iller, il ve kayıt ekranlarında
// "İller". Arama ekranında hiçbiri (null).
// sayfasında, İstatistik'te, yıl özetinde, Listelerim'de, liste sayfasında ve sıralamada "Defterim", iller, il ve kayıt
// ekranlarında "İller". Arama ekranında hiçbiri (null).
export type NavItem = 'nearby' | 'provinces' | 'map' | 'journal';

// Konum simgesi: iç içe iki halka, öbür simgelerle aynı çizgi kalınlığında.
function LocationIcon() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  );
}

// Katlanmış harita simgesi: üç dilim, öbür simgelerle aynı çizgi kalınlığında.
function MapIcon() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />
    </svg>
  );
}

function NotebookIcon() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3V4zM5 17a3 3 0 013-3h11" />
    </svg>
  );
}

function NavLink({ to, active, icon, label }: { to: Route; active: boolean; icon: ReactNode; label: string }) {
  return (
    <Link
      to={to}
      ariaCurrent={active ? 'page' : undefined}
      className={`flex min-h-nav-item flex-col items-center justify-center gap-0.5 font-sans text-nav ${
        active ? 'font-semibold text-accent' : 'font-medium text-ink-muted'
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}

// Alt gezinme: her ekranda sabit. Yakınımda · İller · Harita · Defterim (tasarım belgesindeki sıra).
// Arama sekme değildir; her ekranın üst satırındaki düğmeyle açılır.
export function BottomNav({ active }: { active: NavItem | null }) {
  return (
    <nav
      data-bottom-nav=""
      aria-label={strings.nav.mainLabel}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-divider bg-paper-alt pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      <div className="grid grid-cols-4 px-2 py-2">
        <NavLink to={NEARBY_ROUTE} active={active === 'nearby'} icon={<LocationIcon />} label={strings.nav.nearby} />
        <NavLink to={PROVINCES_ROUTE} active={active === 'provinces'} icon={<ListIcon />} label={strings.nav.provinces} />
        <NavLink to={MAP_ROUTE} active={active === 'map'} icon={<MapIcon />} label={strings.nav.map} />
        <NavLink to={JOURNAL_ROUTE} active={active === 'journal'} icon={<NotebookIcon />} label={strings.nav.journal} />
      </div>
    </nav>
  );
}
