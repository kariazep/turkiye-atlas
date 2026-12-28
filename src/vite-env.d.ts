/// <reference types="vite/client" />

// Derleme sırasında verilen ortam değişkenleri.
interface ImportMetaEnv {
  // Uygulama sürümü (ör. 1.0.0); GitHub Actions derlemesinde verilir, yerel derlemede yoktur.
  readonly VITE_APP_VERSION?: string;
  // Derlenen commit'in tarihi (YYYY-AA-GG, UTC); yalnızca "APK derle" verir.
  readonly VITE_APP_BUILD_DATE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
