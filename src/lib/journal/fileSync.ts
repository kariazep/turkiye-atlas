// Diske zorlama eklentisinin JavaScript yüzü (android/…/AtlasFilePlugin.java). Eklenti yalnızca telefonda vardır; başka
// yerde hiçbir çağrı yapılmaz.
import { Capacitor, registerPlugin } from '@capacitor/core';

export interface FileSyncApi {
  // Özel klasördeki dosyanın içeriğini diske zorlar; "invalid-name", "missing" ya da "sync-failed" koduyla reddeder.
  sync(name: string): Promise<unknown>;
}

const registered = registerPlugin<{ sync(options: { name: string }): Promise<unknown> }>('AtlasFile');

// TUZAK: eklenti nesnesi (Proxy) hiçbir promise'in çözüm değeri olmamalı (src/lib/backup/exporter.ts'teki not); dışarıya
// yalnızca yöntemini saran bu düz nesne verilir.
const atlasFile: FileSyncApi = {
  sync: (name) => registered.sync({ name }),
};

export function platformFileSync(): FileSyncApi | null {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform() ? atlasFile : null;
}
