/// <reference types="vite/client" />

// Derleme sırasında verilen ortam değişkenleri.
interface ImportMetaEnv {
  // Uygulama sürümü (ör. 1.0.0); GitHub Actions derlemesinde verilir, yerel derlemede yoktur.
  readonly VITE_APP_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
