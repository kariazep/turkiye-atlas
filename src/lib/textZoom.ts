// Sistemin yazı boyu çarpanı. Android WebView telefonun yazı boyunu (textZoom) bütün yazılara uygular ve bunu sayfaya
// bildirmez; boyu belli bir gizli öğenin hesaplanan yazı boyundan ölçülür ve kök öğeye --text-zoom olarak yazılır
// (theme.css bu değerle başlığa, il başlığına ve alt gezinme etiketine tavan koyar). Yazı boyu değişince Android
// etkinliği yeniden kurar ve sayfa yeniden yüklenir; bu yüzden açılışta bir kez ölçmek yeter.

export const TEXT_ZOOM_PROPERTY = '--text-zoom';

const PROBE_FONT_SIZE = 100;
// Bu aralığın dışındaki bir ölçüm düzeni bozmasın.
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;

export interface TextZoomDeps {
  document: Pick<Document, 'createElement'> & { body: Pick<HTMLElement, 'appendChild'> };
  // Öğenin hesaplanan yazı boyu, örneğin "200px".
  computedFontSize: (element: HTMLElement) => string;
  root: { style: Pick<CSSStyleDeclaration, 'setProperty'> };
}

// Yalnızca tarayıcıda ve uygulamada çağrılır.
export function platformTextZoomDeps(): TextZoomDeps {
  return {
    document,
    computedFontSize: (element) => getComputedStyle(element).fontSize,
    root: document.documentElement,
  };
}

function measure({ document, computedFontSize }: TextZoomDeps): number {
  const probe = document.createElement('div');
  // Stil CSSOM ile verilir: içerik güvenlik politikası satır içi style özniteliğine izin vermez.
  probe.style.setProperty('position', 'absolute');
  probe.style.setProperty('visibility', 'hidden');
  probe.style.setProperty('font-size', `${PROBE_FONT_SIZE}px`);
  document.body.appendChild(probe);
  try {
    return Number.parseFloat(computedFontSize(probe)) / PROBE_FONT_SIZE;
  } finally {
    probe.remove();
  }
}

// Hata fırlatmaz: ölçülemeyen ya da geçersiz sonuçta değişken yazılmaz, temadaki varsayılan (1) kalır.
export function applyTextZoom(deps: TextZoomDeps): void {
  try {
    const zoom = measure(deps);
    if (!Number.isFinite(zoom) || zoom <= 0) {
      return;
    }
    const bounded = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    deps.root.style.setProperty(TEXT_ZOOM_PROPERTY, String(Math.round(bounded * 100) / 100));
  } catch {
    // Uygulama büyütme bilgisi olmadan açılır.
  }
}
