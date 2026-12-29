import { createHash } from 'node:crypto';
import { defineConfig } from 'vitest/config';
import { runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { MIN_WEBVIEW_VERSION, UPDATE_PAGE } from './capacitor.config.ts';

// Derlenen sayfalar, yalnızca derlemede. index.html'in başına içerik güvenlik politikasını (src/lib/csp.ts) ve sürüm
// denetimi betiğini koyar; eski WebView'de betiğin yönlendirdiği sayfayı, kendi politikasıyla, dist köküne yazar.
// Sayfanın metni src/strings.ts'ten, renk ve ölçüleri src/theme.css'ten gelir; uygulama koduna ait dosyalar derleme
// anında Vite'ın yükleyicisiyle okunur. Geliştirme sunucusunda hiçbiri yoktur: sayfa orada sunulmadığı için
// yönlendirme boşa giderdi; politika da sunucunun satır içi betiğini ve WebSocket bağlantısını keserdi.
function builtPages(): Plugin {
  const load = async () => {
    const page = await runnerImport<{
      buildUpdatePage: (themeCss: string, policy: string) => string;
      buildUpdatePageStyle: (themeCss: string) => string;
      buildVersionGuard: (minVersion: number, page: string) => string;
    }>('/src/lib/updatePage.ts');
    const csp = await runnerImport<{
      buildAppPolicy: (guardHash: string) => string;
      buildUpdatePagePolicy: (styleHash: string) => string;
    }>('/src/lib/csp.ts');
    return { ...page.module, ...csp.module };
  };
  const hash = (text: string) => createHash('sha256').update(text, 'utf8').digest('base64');
  return {
    name: 'built-pages',
    apply: 'build',
    async transformIndexHtml() {
      const { buildVersionGuard, buildAppPolicy } = await load();
      // Betiğin metni bir kez üretilir: sayfaya giren ile özeti alınan aynıdır.
      const guard = buildVersionGuard(MIN_WEBVIEW_VERSION, UPDATE_PAGE);
      // Başın en başına, bu sırayla: meta politika kendinden öncekine uygulanmaz; betik de modül betiğinden önce
      // çalışmalıdır.
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: buildAppPolicy(hash(guard)) },
          injectTo: 'head-prepend',
        },
        { tag: 'script', children: guard, injectTo: 'head-prepend' },
      ];
    },
    async generateBundle() {
      const { buildUpdatePage, buildUpdatePageStyle, buildUpdatePagePolicy } = await load();
      const theme = await runnerImport<{ default: string }>('/src/theme.css?raw');
      const css = theme.module.default;
      const policy = buildUpdatePagePolicy(hash(buildUpdatePageStyle(css)));
      this.emitFile({ type: 'asset', fileName: UPDATE_PAGE, source: buildUpdatePage(css, policy) });
    },
  };
}

// Vite derleme ve Vitest test ayarı.
export default defineConfig({
  plugins: [react(), tailwindcss(), builtPages()],
  // Capacitor, derlenmiş dosyaları uygulama içinden göreli yolla açar.
  base: './',
  build: {
    outDir: 'dist',
    // Kodun ve CSS'in (cssTarget bunu izler) indirildiği sürüm, uygulamanın açıldığı en eski WebView ile aynıdır.
    target: `chrome${MIN_WEBVIEW_VERSION}`,
    // Modulepreload çoklu dolgusu (polyfill) kapalı: bağlantıları fetch() ile önceden yükleyen bu parça Android
    // WebView'de (modulepreload'u kendisi destekler) zaten çalışmaz; derlemede ağ API'si kalmasın (F1-09,
    // npm run check:offline). Önceden yükleme bağlantıları yine eklenir; desteklemeyen eski WebView'de
    // modüller yalnızca gerektiğinde yüklenir.
    modulePreload: { polyfill: false },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.mjs'],
    // Testlerin çoğu işlemciye ya da diske bağlı: makine yüklüyken Vitest'in varsayılan 5 saniyelik sınırının
    // aşıldığı ölçüldü. Bu yüzden testlerin ve kancaların (beforeEach, afterAll…) genel sınırı 30 saniye; kancaların
    // varsayılanı 10 saniyedir. Bedeli, yanıtı hiç gelmeyen bir testin 5, bir kancanın 10 değil 30 saniyede kırılması.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
