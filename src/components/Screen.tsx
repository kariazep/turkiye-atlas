import type { ReactNode } from 'react';
import { useJournal } from '../lib/journal/react';
import { Link, useNavigation } from '../lib/navigation';
import { JOURNAL_ROUTE, type Route } from '../lib/route';
import { strings } from '../strings';
import { BackButton } from './BackButton';
import { BottomNav, type NavItem } from './BottomNav';
import { ContourLines } from './ContourLines';
import { SearchButton } from './SearchButton';
import { SettingsButton } from './SettingsButton';
import { UndoBar } from './UndoBar';

// Ekran gövdesi: kâğıt zemin, güvenli alan boşlukları (uygulama kenardan kenara çalışır), alt gezinme,
// geri al ve kaydetme hatası çubukları. Alttaki boşluk, içeriğin alt gezinmenin arkasında kalmamasını sağlar.
// nav null ise alt gezinmede hiçbir sekme etkin görünmez (ör. arama ekranı; arama bir sekme değildir).
// tabIndex: ekran değişince odak buraya verilir (navigation.tsx); işaret sayfası kapanınca açan öğe artık yoksa da
// (overlay.ts, rescueFocus).
// print: baskıda yükseklik ve boşluk kalmaz (boş ikinci sayfa doğururdu); çubuklar, üst satır ve gezinme basılmaz.
// wrap-break-word: satıra sığmayan tek bir uzun kelime (ad, adres, not) ekranı yana taşırmaz, bölünür (F1-09).
export function Screen({ children, nav = 'provinces' }: { children: ReactNode; nav?: NavItem | null }) {
  return (
    <>
      <main
        tabIndex={-1}
        className="min-h-dvh bg-paper text-ink outline-none wrap-break-word pt-[env(safe-area-inset-top)] pb-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] print:min-h-0 print:p-0"
      >
        {children}
      </main>
      <div data-bottom-bars="" className="fixed inset-x-0 z-30 flex flex-col print:hidden">
        <UndoBar />
        <SaveErrorBanner />
      </div>
      <BottomNav active={nav} />
    </>
  );
}

// Kaydetme başarısızsa alt gezinmenin hemen üstünde ince çubuk (yeri: theme.css, data-bottom-bars).
function SaveErrorBanner() {
  const { saveState, notice, retrySave } = useJournal();
  const { route } = useNavigation();
  if (saveState !== 'error') {
    return null;
  }
  // Kaydetme bir uyarı yüzünden kapalıyken yeniden denemek bir şey yazmaz: düğmenin yerine uyarıyı gösteren Defterim'e
  // bağlantı durur. Defterim'de uyarı zaten ekrandadır. Ölçüt rotadır; alt gezinmede "Defterim" başka ekranlarda da etkin.
  const isBlocked = notice === 'load-failed' || notice === 'migration-blocked';
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-inline bg-ink py-2 pr-[calc(var(--spacing-margin)+env(safe-area-inset-right))] pl-[calc(var(--spacing-margin)+env(safe-area-inset-left))] font-sans text-body text-paper"
    >
      <span>{strings.journal.saveFailed}</span>
      {!isBlocked ? (
        <button type="button" onClick={retrySave} className="min-h-touch-min font-semibold underline">
          {strings.journal.retrySave}
        </button>
      ) : route.name !== 'journal' ? (
        <Link to={JOURNAL_ROUTE} className="flex min-h-touch-min items-center font-semibold underline">
          {strings.journal.blockedReason}
        </Link>
      ) : null}
    </div>
  );
}

// Üst satır: solda geri düğmesi (üst düzey ekranlarda yok), sağda dişli (Ayarlar ve Kaynaklar'da yok) ve
// arama düğmesi (arama ekranında yok). Sağdaki grup simgeyi 24'lük kenar boşluğuna hizalar (48'lik hedefin
// 12'si + 12). Satır akışın içindedir; başlık her zaman bu satırın altında başlar, düğmelerle çakışmaz.
// Durum çubuğu boşluğunu Screen'in üst dolgusu (env(safe-area-inset-top)) zaten bırakır.
export function TopBar({
  back = true,
  parent,
  search = true,
  settings = true,
}: {
  back?: boolean;
  parent?: Route;
  search?: boolean;
  settings?: boolean;
}) {
  return (
    <div className="relative flex min-h-touch items-center justify-between pt-2 print:hidden">
      {back ? <BackButton parent={parent} /> : <span aria-hidden="true" />}
      {search || settings ? (
        <div className="mr-3 flex items-center">
          {settings ? <SettingsButton /> : null}
          {search ? <SearchButton /> : null}
        </div>
      ) : null}
    </div>
  );
}

// Üst bölüm: üst satır, sağ üstte eş yükselti süsü ve altındaki başlık içeriği.
export function ScreenHeader({
  children,
  back = true,
  parent,
  search = true,
  settings = true,
}: {
  children: ReactNode;
  back?: boolean;
  // Geri düğmesinin üst ekranı, adresten bilinmiyorsa.
  parent?: Route;
  search?: boolean;
  settings?: boolean;
}) {
  return (
    <header className="relative overflow-hidden pb-5">
      <ContourLines />
      <TopBar back={back} parent={parent} search={search} settings={settings} />
      <div className="relative flex flex-col gap-2.5 px-margin pt-1">{children}</div>
    </header>
  );
}

// Üst etiket satırı: "23 · DOĞU ANADOLU". heading: aynı görünümde başlık; true ikinci, 3 üçüncü düzey.
export function LabelLine({ children, heading = false }: { children: ReactNode; heading?: boolean | 3 }) {
  const Tag = heading === 3 ? 'h3' : heading ? 'h2' : 'p';
  return <Tag className="font-sans text-label font-semibold tracking-label text-ink-muted">{children}</Tag>;
}
