import { useEffect, useState } from 'react';
import type { CardContent } from '../../lib/share/cardContent';

export type DrawCard = (content: CardContent) => Promise<Uint8Array>;

export interface CardImage {
  // PNG'nin kendisi; önizlenen de gönderilen de budur.
  readonly bytes: Uint8Array;
  // Aynı baytların bellekteki adresi.
  readonly url: string;
}

// image null: çizilemedi.
interface Drawing {
  readonly content: CardContent;
  readonly image: CardImage | null;
}

// Kartı çizer. İçerik değişince önceki görsel hemen kalkar; geç biten eski çizimin sonucu yok sayılır. Görselin adresi
// içerik değişince ve ekrandan çıkınca bırakılır.
export function useCardImage(content: CardContent, draw: DrawCard) {
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let wanted = true;
    let url: string | undefined;
    const run = async () => {
      try {
        const bytes = await draw(content);
        if (wanted) {
          // Kopya: Blob yalnızca kendi belleğindeki baytları kabul eder.
          url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
          setDrawing({ content, image: { bytes, url } });
        }
      } catch {
        if (wanted) {
          setDrawing({ content, image: null });
        }
      }
    };
    void run();
    return () => {
      wanted = false;
      if (url !== undefined) {
        URL.revokeObjectURL(url);
      }
    };
  }, [content, draw, attempt]);

  const current = drawing?.content === content ? drawing : null;
  return {
    // null: hazırlanıyor ya da çizilemedi (failed).
    image: current?.image ?? null,
    failed: current !== null && current.image === null,
    retry: () => {
      setDrawing(null);
      setAttempt((count) => count + 1);
    },
  };
}
