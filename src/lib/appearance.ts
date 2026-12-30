// Görünüm: seçilen temanın çözülmesi ve <html> öznitelikleriyle, tarayıcı zemin rengiyle ve Android çubuklarıyla
// uygulanması. Renk değerleri yalnızca src/theme.css'tedir; burada yalnızca okunur.
// Eski WebView'de sayfa sistem çubuklarının altına uzanmaz; orada çubuk simgelerinin rengi uygulamanın temasına göre
// değil, telefonun kipine göre seçilir (aşağıda styleSystemBars).
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import type { PrefsController } from './prefs/controller';
import { appearanceOf, type Appearance, type Contrast, type Motion, type TextSize } from './prefs/prefs';

export interface ResolvedAppearance {
  theme: 'light' | 'dark';
  contrast: Contrast;
  textSize: TextSize;
  motion: Motion;
}

// systemDark: telefonun tercihi; yalnızca tema "system" iken etkilidir.
export function resolveAppearance(appearance: Appearance, systemDark: boolean): ResolvedAppearance {
  const { theme, contrast, textSize, motion } = appearance;
  return { theme: theme === 'system' ? (systemDark ? 'dark' : 'light') : theme, contrast, textSize, motion };
}

// <html> öğesinin kullanılan yüzü; testler küçük bir taklit verir.
export type AppearanceRoot = Pick<HTMLElement, 'setAttribute' | 'removeAttribute' | 'querySelector'>;

// Öznitelikleri yazar (varsayılanda kaldırır), sonra theme-color etiketini o anki zemin rengine eşitler.
// readPaper öznitelikler yazıldıktan sonra çağrılır: yeni takımın rengini okur.
export function applyAppearance(resolved: ResolvedAppearance, root: AppearanceRoot, readPaper: () => string): void {
  const attributes = [
    ['data-theme', resolved.theme, 'light'],
    ['data-contrast', resolved.contrast, 'normal'],
    ['data-text', resolved.textSize, 'normal'],
    ['data-motion', resolved.motion, 'normal'],
  ];
  for (const [name, value, initial] of attributes) {
    if (value === initial) {
      root.removeAttribute(name);
    } else {
      root.setAttribute(name, value);
    }
  }
  const paper = readPaper().trim();
  if (paper) {
    root.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper);
  }
}

export interface AppearanceDeps {
  root: AppearanceRoot;
  readPaper: () => string;
  // Telefonun koyu tema tercihi ve değişikliği.
  systemDark: Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>;
  native: boolean;
  // WebView sayfayı sistem çubuklarının altına uzatıyor mu: çubuğun altında ne göründüğünü bu belirler.
  pageUnderBars: boolean;
  systemBars: Pick<typeof SystemBars, 'setStyle'>;
}

// Capacitor'ın SystemBars eklentisi bu sürümden önce sayfayı çubukların altına uzatmaz. Eklentideki
// WEBVIEW_VERSION_WITH_SAFE_AREA_FIX ile aynı olmalıdır.
// Sınır: Capacitor sürümü WebView paketinin sürüm adından, biz tarayıcı kimliğinden okuruz. Bazı telefonlarda paket
// adı Chromium sürümü değildir (capacitor.config.ts'teki nota bakın); ikisi eşiğin farklı yanına düşerse o telefonda
// simge rengi yanlış seçilebilir.
export const WEBVIEW_VERSION_WITH_SAFE_AREA_FIX = 140;

// Tarayıcı kimliğindeki "Chrome/NNN" ana sürümü (desen updatePage.ts'teki denetimle aynı). Okunamazsa 0'dır:
// Capacitor da okuyamadığı sürümü 0, yani eski sayar.
export function webViewMajorVersion(userAgent: string): number {
  const match = /Chrome\/(\d+)/.exec(userAgent);
  return match ? Number(match[1]) : 0;
}

// Yalnızca tarayıcıda ve uygulamada çağrılır.
export function platformAppearanceDeps(): AppearanceDeps {
  const root = document.documentElement;
  return {
    root,
    readPaper: () => getComputedStyle(root).getPropertyValue('--color-paper'),
    systemDark: window.matchMedia('(prefers-color-scheme: dark)'),
    native: Capacitor.isNativePlatform(),
    pageUnderBars: webViewMajorVersion(navigator.userAgent) >= WEBVIEW_VERSION_WITH_SAFE_AREA_FIX,
    systemBars: SystemBars,
  };
}

// Durum ve gezinme çubuğunun simgeleri. Style.Dark koyu zeminde açık simge, Style.Light açık zeminde koyu simgedir.
// Sayfa çubukların altına uzanıyorsa zemin uygulamanın temasındadır. Uzanmıyorsa (eski WebView) çubuğun altında
// pencere zemini görünür ve o zemin telefonun kipini izler; simge de ona uymalıdır. Style.Default rengi telefonun
// kipine göre seçer, kip değişince Capacitor kendisi yeniler.
async function styleSystemBars(
  theme: ResolvedAppearance['theme'],
  { pageUnderBars, systemBars }: Pick<AppearanceDeps, 'pageUnderBars' | 'systemBars'>,
): Promise<void> {
  const themeStyle = theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
  try {
    await systemBars.setStyle({ style: pageUnderBars ? themeStyle : SystemBarsStyle.Default });
  } catch {
    // Çubuk biçimi değişmezse uygulama sürer.
  }
}

// Görünümü hemen uygular; ayar ya da telefonun tercihi değiştikçe yeniler. Dönen işlev bağı koparır.
export function bindAppearance(controller: Pick<PrefsController, 'getState' | 'subscribe'>, deps: AppearanceDeps): () => void {
  let applied: ResolvedAppearance | undefined;

  function update() {
    const next = resolveAppearance(appearanceOf(controller.getState()), deps.systemDark.matches);
    // Ayarların başka alanı (ör. son yedek) değişince yapılacak iş yoktur.
    if (
      applied &&
      next.theme === applied.theme &&
      next.contrast === applied.contrast &&
      next.textSize === applied.textSize &&
      next.motion === applied.motion
    ) {
      return;
    }
    const themeChanged = next.theme !== applied?.theme;
    applied = next;
    applyAppearance(next, deps.root, deps.readPaper);
    if (deps.native && themeChanged) {
      void styleSystemBars(next.theme, deps);
    }
  }

  update();
  const unsubscribe = controller.subscribe(update);
  deps.systemDark.addEventListener('change', update);
  return () => {
    unsubscribe();
    deps.systemDark.removeEventListener('change', update);
  };
}
