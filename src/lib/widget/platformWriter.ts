// Telefondaki özet yazıcısı: uygulamanın özel klasörü, canvas ve widget eklentisiyle. Tek örnektir.
import type { WidgetWriter } from './types';

export function platformWidgetWriter(): WidgetWriter {
  throw new Error('Özet yazıcısı bu dalda yok');
}
