// Açık sayfanın (işaret sayfası, tanıtım) kaydı ve tarayıcının <dialog> öğesini açıp kapatma.
// Android geri tuşu önce buraya kayıtlı sayfayı kapatır (backButton.ts).

let closeCurrent: (() => void) | null = null;

// Açılan sayfayı kapatma işleviyle kaydeder; dönen işlev kaydı siler. Aynı anda en çok bir sayfa açıktır.
export function registerOverlay(close: () => void): () => void {
  closeCurrent = close;
  return () => {
    if (closeCurrent === close) {
      closeCurrent = null;
    }
  };
}

// Kayıtlı bir açık sayfa var mı.
export function isOverlayOpen(): boolean {
  return closeCurrent !== null;
}

// Açık sayfa varsa kapatır ve true döndürür.
export function closeOpenOverlay(): boolean {
  if (closeCurrent === null) {
    return false;
  }
  closeCurrent();
  return true;
}

// Sayfayı ekranın geri kalanını kapatarak açar. showModal'ı olmayan çok eski WebView'de "open" özniteliğiyle açılır.
export function openDialog(dialog: HTMLDialogElement): void {
  if (dialog.open) {
    return;
  }
  if (typeof dialog.showModal === 'function') {
    dialog.showModal();
  } else {
    (dialog as HTMLElement).setAttribute('open', '');
  }
}

// Odağı ekranın ana bölgesine verir; ekran kaymaz.
export function focusMain(): void {
  document.querySelector('main')?.focus({ preventScroll: true });
}

// Sayfa kapanınca: açan öğe artık belgede değilse (satırı listeden kalktı, düğmesi söküldü) tarayıcının odağı boşa
// düşer; ekranın ana bölgesine verilir.
export function rescueFocus(opener: Element | null): void {
  if (opener && !opener.isConnected) {
    focusMain();
  }
}

// Sayfayı kapatır. Odağı açan öğeye tarayıcı döndürür ve "close" olayını gönderir; olayı göndermeyen çok eski
// WebView'de onClosed doğrudan çağrılır.
export function closeDialog(dialog: HTMLDialogElement, onClosed: () => void): void {
  if (typeof dialog.close === 'function') {
    dialog.close();
  } else {
    onClosed();
  }
}
