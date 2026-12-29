// Telefonun WebView'i uygulama için eskiyse açılan sayfa ve ona yönlendiren denetim betiği. İkisini de vite.config.ts
// derlemede üretir. Sayfa eski WebView'de açılacağı için tek başına durur: betiksiz, dış dosyasız, stil satır içinde.
// Metni src/strings.ts'ten, renk ve ölçüleri src/theme.css'ten gelir.
import { strings } from '../strings';

export type UpdatePageTexts = typeof strings.webViewUpdate;

// index.html'e satır içi konan betik; eski WebView okuyabilsin diye ES5. Sürümü tarayıcı kimliğindeki "Chrome/NNN"
// sayısından okur. Emin değilse engellemez: sayı yoksa ya da herhangi bir hata olursa uygulama açılır.
// window.stop() yönlendirmeden önce gelmelidir: sayfanın geri kalanını ve uygulamanın betiğini durdurur.
export function buildVersionGuard(minVersion: number, page: string): string {
  return `(function () {
  try {
    var match = /Chrome\\/(\\d+)/.exec(navigator.userAgent);
    if (match && parseInt(match[1], 10) < ${minVersion}) {
      window.stop();
      location.replace(${JSON.stringify(page)});
    }
  } catch (error) {}
})();`;
}

// theme.css'in "start" ile başlayan ilk bloğunun metni ("end" görülene kadar).
function block(css: string, start: string, end: string): string {
  const from = css.indexOf(start);
  const to = from === -1 ? -1 : css.indexOf(end, from + start.length);
  if (to === -1) {
    throw new Error(`theme.css'te blok bulunamadı: ${start}`);
  }
  return css.slice(from + start.length, to);
}

function token(source: string, name: string): string {
  const match = new RegExp(`(?<![\\w-])${name}:\\s*([^;]+);`).exec(source);
  if (!match) {
    throw new Error(`theme.css'te ad bulunamadı: ${name}`);
  }
  // Yazı boyu seçimi uygulamanın ayarıdır; bu sayfada ölçek 1'dir (telefonun yazı boyunu WebView kendisi uygular).
  return match[1].trim().replaceAll('var(--text-scale)', '1');
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

// Sayfadaki <style> öğesinin içeriği; politikadaki özet bu metinden hesaplanır. Satır sonu LF'ye indirilir:
// tarayıcı özeti böyle okuduğu metinden alır, theme.css ise CRLF ile gelmiş olabilir.
export function buildUpdatePageStyle(themeCss: string): string {
  const light = block(themeCss, '@theme {', '@layer base');
  const dark = block(themeCss, ":root[data-theme='dark'] {", '}');
  // prefers-color-scheme'i tanımayan WebView açık takımda kalır.
  return `
html { background-color: ${token(light, '--color-paper')}; color: ${token(light, '--color-ink')}; }
body {
  margin: 0;
  padding: ${token(light, '--spacing-margin')};
  font-family: ${token(light, '--font-sans')};
  font-size: ${token(light, '--text-body')};
  line-height: ${token(light, '--text-body--line-height')};
  overflow-wrap: break-word;
  -webkit-text-size-adjust: 100%;
}
h1 {
  margin: 0 0 ${token(light, '--spacing-margin')};
  font-family: ${token(light, '--font-serif')};
  font-size: ${token(light, '--text-heading')};
  line-height: ${token(light, '--text-heading--line-height')};
}
p, ul { margin: 0 0 ${token(light, '--spacing-inline')}; }
ul { padding-left: ${token(light, '--spacing-margin')}; }
@media (prefers-color-scheme: dark) {
  html { background-color: ${token(dark, '--color-paper')}; color: ${token(dark, '--color-ink')}; }
}
`.replace(/\r\n?/g, '\n');
}

// policy: meta etiketine yazılacak içerik güvenlik politikası (src/lib/csp.ts); stilden önce durmalı.
export function buildUpdatePage(themeCss: string, policy: string, texts: UpdatePageTexts = strings.webViewUpdate): string {
  const style = buildUpdatePageStyle(themeCss);
  const t = {
    title: escapeHtml(texts.title),
    reason: escapeHtml(texts.reason),
    which: escapeHtml(texts.which),
    newerAndroid: escapeHtml(texts.newerAndroid),
    olderAndroid: escapeHtml(texts.olderAndroid),
    how: escapeHtml(texts.how),
    records: escapeHtml(texts.records),
    help: escapeHtml(texts.help),
  };

  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.title}</title>
<style>${style}</style>
</head>
<body>
<main>
<h1>${t.title}</h1>
<p>${t.reason}</p>
<p>${t.which}</p>
<ul>
<li>${t.newerAndroid}</li>
<li>${t.olderAndroid}</li>
</ul>
<p>${t.how}</p>
<p>${t.records}</p>
<p>${t.help}</p>
</main>
</body>
</html>
`;
}
