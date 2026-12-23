// Rota ekranının tam genişlikteki düğmeleri; gezi sayfasındaki rota bağlantısı, “PAYLAŞ” bölümü ve kitap ekranı da
// bunları kullanır.
const BUTTON = 'flex min-h-touch w-full items-center justify-center rounded-full px-margin py-2 text-center font-sans text-body font-semibold';
export const PRIMARY_BUTTON = `${BUTTON} bg-accent text-on-accent`;
export const OUTLINE_BUTTON = `${BUTTON} border border-accent bg-transparent text-accent active:bg-paper-alt`;
export const PLAIN_BUTTON = `${BUTTON} text-accent active:bg-paper-alt`;
