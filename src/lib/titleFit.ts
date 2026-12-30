// İl adı başlığının sığma ölçüsü (theme.css, title-word-fit): adın en geniş sözcüğünün em cinsinden genişliği. Bir tasarım
// değeri değil, metnin ölçüsüdür; yazı ekranda ölçülmez, başlığın yazı tipinin (Source Serif 4, yarı kalın) genişlik
// tablosundan hesaplanır ve gerçeğin altına inmez.
import type { CSSProperties } from 'react';
import { serifTextWidth } from './stampGeometry.ts';

export function widestWordEm(title: string): number {
  const widest = Math.max(...title.split(/\s+/).map((word) => serifTextWidth(word, 1)));
  // Yuvarlama yukarı: aşağı yuvarlanan genişlik sözcüğü kutudan bir parça taşırabilirdi.
  return Math.ceil(widest * 100) / 100;
}

// Başlığın style özelliği. React istemcide CSSOM ile yazar; içerik güvenlik politikasına takılmaz.
export function titleWordStyle(title: string): CSSProperties {
  return { '--title-word-em': widestWordEm(title) } as CSSProperties;
}
