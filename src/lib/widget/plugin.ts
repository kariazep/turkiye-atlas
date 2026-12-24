// Widget eklentisinin JavaScript yüzü (android/…/AtlasWidgetPlugin.java). Eklenti yalnızca telefonda vardır; başka yerde
// widget yok sayılır ve hiçbir çağrı yapılmaz.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { WidgetApi, WidgetStatus } from './types';

const registered = registerPlugin<WidgetApi>('AtlasWidget');

export const NO_WIDGET: WidgetStatus = Object.freeze({ count: 0, canPin: false });

// TUZAK: eklenti nesnesi (Proxy) hiçbir promise'in çözüm değeri olmamalı (src/lib/backup/exporter.ts'teki not); dışarıya
// yalnızca yöntemlerini saran bu düz nesne verilir.
const atlasWidget: WidgetApi = {
  status: () => registered.status(),
  refresh: () => registered.refresh(),
  pin: () => registered.pin(),
};

// Widget'ın olabileceği yer mi: yalnızca telefondaki uygulama.
export function widgetsAvailable(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform();
}

export function platformWidgetApi(): WidgetApi | null {
  return widgetsAvailable() ? atlasWidget : null;
}
