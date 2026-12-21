import { strings } from '../strings';

// Derlemeden gelen sürüm metnini temizler; boş ya da yoksa yerel derleme adını döndürür.
export function resolveVersion(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? '';
  return trimmed === '' ? strings.app.localVersion : trimmed;
}

// Ekranda gösterilen uygulama sürümü.
export const appVersion = resolveVersion(import.meta.env.VITE_APP_VERSION);
