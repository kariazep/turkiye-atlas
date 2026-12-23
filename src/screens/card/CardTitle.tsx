import { strings } from '../../strings';

// Ekranın başlığı, üst etiket görünümünde: büyük başlık kartın kendi içindedir. Ekranın kodu yüklenirken de görünür
// (App.tsx).
export function CardTitle() {
  return <h1 className="font-sans text-label font-semibold tracking-label text-ink-muted">{strings.card.screenTitle}</h1>;
}
