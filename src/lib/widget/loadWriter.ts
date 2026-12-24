// Özet, çizim ve yazım kodu açılış parçasına girmez; ilk gerektiğinde yüklenir.
import type { WidgetWriter } from './types';

export async function loadWidgetWriter(): Promise<WidgetWriter> {
  const { platformWidgetWriter } = await import('./platformWriter');
  return platformWidgetWriter();
}
