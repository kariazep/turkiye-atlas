// Telefondaki özet yazıcısı: uygulamanın özel klasörü, canvas ve widget eklentisiyle. Tek örnektir.
import { platformPainterDeps } from '../share/cardPainter';
import { phoneWidgetFiles } from './files';
import { platformWidgetApi } from './plugin';
import type { WidgetWriter } from './types';
import { createWidgetWriter } from './writer';

let writer: WidgetWriter | undefined;

export function platformWidgetWriter(): WidgetWriter {
  const api = platformWidgetApi();
  if (!api) {
    // Tarayıcıda dosya eklentisi tarayıcı deposuna yazardı.
    throw new Error('Widget yalnızca telefonda vardır');
  }
  writer ??= createWidgetWriter({ files: phoneWidgetFiles, painter: platformPainterDeps, refresh: api.refresh });
  return writer;
}
