// Alttan açılan sayfaların ortak görünümü: seçim sayfaları (BottomSheet) ve formlar (FormSheet). Yalnızca bölüm kayar;
// alt satır, ekran klavyesi sayfayı kısalttığında da görünür kalır.
const GUTTERS =
  'pr-[calc(var(--spacing-margin)+env(safe-area-inset-right))] pl-[calc(var(--spacing-margin)+env(safe-area-inset-left))]';

export const SHEET_DIALOG =
  'mt-auto max-h-[85vh] w-full max-w-full flex-col overflow-hidden border-t border-divider bg-paper-alt text-ink wrap-break-word open:flex supports-[height:1dvh]:max-h-[85dvh]';
export const SHEET_BODY = `flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain pt-5 pb-5 ${GUTTERS}`;
export const SHEET_TITLE = 'font-serif text-item font-semibold text-ink outline-none';
export const SHEET_FOOTER = `flex shrink-0 flex-wrap items-center justify-between gap-x-inline gap-y-1 border-t border-divider pt-3 pb-[calc(var(--spacing-inline)+env(safe-area-inset-bottom))] ${GUTTERS}`;
export const SHEET_BUTTON =
  'flex min-h-touch items-center justify-center rounded-full bg-accent px-margin py-2 font-sans text-body font-semibold text-on-accent';

// Çerçevesiz düğme (vazgeçme, silme); ağırlığı ve rengi kullanan verir.
export const TEXT_BUTTON = 'min-h-touch min-w-touch-min font-sans text-body';
