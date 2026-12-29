// İçerik güvenlik politikası (CSP): derlenen iki sayfanın meta etiketindeki metin burada, tek yerde durur.
// vite.config.ts yalnızca derlemede ekler; geliştirme sunucusunda politika yoktur. Özetler (sha256) derlemede
// sayfaya giren metinden hesaplanıp verilir.
// Kural: 'unsafe-inline' ve 'unsafe-eval' eklenmez; bir kaynak takılırsa önce neyin neden takıldığına bakılır.

type Policy = Readonly<Record<string, readonly string[]>>;

// Listede olmayan her tür 'none' (default-src). base-uri ve form-action default-src'tan devralmaz, ayrıca yazılır.
const CLOSED: Policy = {
  'default-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
};

function serialize(policy: Policy): string {
  return Object.entries(policy)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}

// Uygulama sayfası. guardHash: index.html'e satır içi konan sürüm denetimi betiğinin base64 sha256 özeti.
export function buildAppPolicy(guardHash: string): string {
  return serialize({
    ...CLOSED,
    'script-src': ["'self'", `'sha256-${guardHash}'`],
    // Bilinen ve beklenen tek ihlal: Android'de @capacitor/geolocation 9.0.0 (dist/esm/location-button.js) yüklenirken
    // <head>'e <style data-os-location-button> eklemeye çalışır. Bu satır onu bilerek engeller; logcat'te her açılışta
    // bir style-src-elem satırı görülür. Stil yalnız os-location-button öğesi içindir, uygulama o öğeyi kullanmaz ve
    // konum bundan etkilenmez. Stilin özeti eklenmez. Eklenti güncellendiğinde yeniden bakılır.
    'style-src': ["'self'"],
    // blob: paylaşım kartının görseli (src/screens/card/useCardImage.ts).
    'img-src': ["'self'", 'blob:'],
    'font-src': ["'self'"],
    'connect-src': ["'none'"],
    'object-src': ["'none'"],
  });
}

// Eski WebView'de açılan sayfa. styleHash: sayfadaki <style> içeriğinin base64 sha256 özeti; betik yoktur.
export function buildUpdatePagePolicy(styleHash: string): string {
  return serialize({ ...CLOSED, 'style-src': [`'sha256-${styleHash}'`] });
}
