// Widget'ın harita resimleri: paylaşım kartının il yolları ve çizicisiyle, saydam zeminde, açık ve koyu.
import { turkeyMap } from '../../data/turkeyMap.ts';
import { fnv1a } from '../prefs/prefs';
import { colorOf, paintScene, type ColorSet, type PainterDeps } from '../share/cardPainter';
import { provincePaths, type CardScene } from '../share/cardScene';

// Haritanın kenar payı çizimin kendisindedir.
const WIDTH = 600;
const SCALE = WIDTH / turkeyMap.width;
const HEIGHT = Math.round(turkeyMap.height * SCALE);
const LINE = 1;

export interface MapImage {
  readonly name: string;
  // PNG baytları.
  paint(): Promise<Uint8Array>;
}

// Ad, çizilecek her şeyin (iller, sınırlar, ölçü, renkler) özetini taşır: yeni sürümün değişen rengi ya da sınırı da yeni
// resim çizdirir.
function mapImage(prefix: string, scene: CardScene, sceneText: string, colors: ColorSet, deps: PainterDeps): MapImage {
  const values = (['accent', 'paper', 'paper-alt', 'outline'] as const).map((name) => colorOf(name, colors, deps));
  return {
    name: `${prefix}-${fnv1a(`${values.join()} ${sceneText}`)}.png`,
    paint: () => paintScene(scene, deps, colors),
  };
}

export function widgetMaps(plates: readonly number[], deps: PainterDeps): Readonly<Record<'light' | 'dark', MapImage>> {
  const scene: CardScene = {
    width: WIDTH,
    height: HEIGHT,
    shapes: provincePaths(turkeyMap.provinces, plates, { x: 0, y: 0, scale: SCALE }, LINE),
  };
  const sceneText = JSON.stringify(scene);
  return {
    light: mapImage('harita-acik', scene, sceneText, 'card', deps),
    dark: mapImage('harita-koyu', scene, sceneText, 'widget-dark', deps),
  };
}
