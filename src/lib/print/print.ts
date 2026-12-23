// Yazdırma: telefonda Android'in yazdırma ekranı, tarayıcıda (geliştirme) window.print(). Basılan, o an açık olan ekrandır;
// kâğıtta neyin gizleneceği ve ölçüler theme.css'teki baskı kurallarındadır. Sayfadaki kod Android'de yazdırmayı
// başlatamaz; bunu uygulamanın kendi eklentisi yapar (android/…/AtlasPrintPlugin.java).
import { Capacitor, registerPlugin } from '@capacitor/core';

// Eklentinin yüzü. Yazdırma ekranı açılınca çözülür; açılamazsa "print-unavailable" koduyla reddeder.
export interface PrintApi {
  print(options: { jobName: string }): Promise<unknown>;
}

export interface PrintDeps {
  native: boolean;
  plugin: PrintApi;
  printInBrowser: () => void;
}

const registered = registerPlugin<PrintApi>('AtlasPrint');

// TUZAK: eklenti nesnesi (Proxy) hiçbir promise'in çözüm değeri olmamalı (src/lib/backup/exporter.ts'teki not); dışarıya
// yalnızca yöntemini saran bu düz nesne verilir.
export const atlasPrint: PrintApi = { print: (options) => registered.print(options) };

export function platformPrintDeps(): PrintDeps {
  return {
    native: typeof window !== 'undefined' && Capacitor.isNativePlatform(),
    plugin: atlasPrint,
    printInBrowser: () => window.print(),
  };
}

// Açık ekranı yazdırır. Yazdırma ekranı açılınca çözülür, açılamazsa hata fırlatır; kullanıcının orada ne yaptığı
// bilinmez. jobName: yazdırma işinin adı (kaydedilen PDF'in adı olması beklenir).
export async function printPage(jobName: string, deps: PrintDeps = platformPrintDeps()): Promise<void> {
  if (deps.native) {
    await deps.plugin.print({ jobName });
  } else {
    deps.printInBrowser();
  }
}
