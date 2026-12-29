import { defineConfig } from 'vitest/config';
import { runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { MIN_WEBVIEW_VERSION, UPDATE_PAGE } from './capacitor.config.ts';

// Eski WebView için iki iş, yalnızca derlemede: index.html'in başına sürüm denetimi betiğini koyar ve betiğin
// yönlendirdiği sayfayı dist köküne yazar. Sayfanın metni src/strings.ts'ten, renk ve ölçüleri src/theme.css'ten gelir;
// uygulama koduna ait dosyalar derleme anında Vite'ın yükleyicisiyle okunur. Geliştirme sunucusunda ikisi de yoktur:
// sayfa orada sunulmadığı için yönlendirme boşa giderdi.
function updateWebViewPage(): Plugin {
  const load = () =>
    runnerImport<{
      buildUpdatePage: (themeCss: string) => string;
      buildVersionGuard: (minVersion: number, page: string) => string;
    }>('/src/lib/updatePage.ts');
  return {
    name: 'update-webview-page',
    apply: 'build',
    async transformIndexHtml() {
      const { module } = await load();
      // Modül betiğinden önce çalışsın diye başın en başına.
      return [{ tag: 'script', children: module.buildVersionGuard(MIN_WEBVIEW_VERSION, UPDATE_PAGE), injectTo: 'head-prepend' }];
    },
    async generateBundle() {
      const { module } = await load();
      const theme = await runnerImport<{ default: string }>('/src/theme.css?raw');
      this.emitFile({ type: 'asset', fileName: UPDATE_PAGE, source: module.buildUpdatePage(theme.module.default) });
    },
  };
}

// Vite derleme ve Vitest test ayarı.
export default defineConfig({
  plugins: [react(), tailwindcss(), updateWebViewPage()],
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
    // aşıldığı ölçüldü. Bu yüzden genel sınır 30 saniye; bedeli, yanıtı hiç gelmeyen bir testin 5 değil 30 saniyede
    // kırılması.
    testTimeout: 30_000,
  },
});
