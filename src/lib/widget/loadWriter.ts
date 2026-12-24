// Özet, çizim ve yazım kodu açılış parçasına girmez; ilk gerektiğinde yüklenir. Yazıcı yalnızca buradan alınır: açılıştaki
// silme, "Ana ekrana ekle"nin widget'tan önce yazdığı özeti silmesin.
import type { WidgetWriter } from './types';

// Bu açılışta yazıcı istendi; klasör artık silinmez.
let requested = false;
// Süren silme; yazıcı o bitince verilir.
let clearing: Promise<void> = Promise.resolve();

const load = async () => (await import('./platformWriter')).platformWidgetWriter();

export async function loadWidgetWriter(): Promise<WidgetWriter> {
  requested = true;
  const writer = await load();
  await clearing;
  return writer;
}

// Ana ekranda widget yokken, uygulamanın açılışında: önceki widget'tan kalan özet silinir.
export async function clearUnusedSummary(): Promise<void> {
  const writer = await load();
  if (requested) {
    return;
  }
  const work = writer.clear();
  clearing = work.catch(() => {});
  await work;
}
