import { strings } from '../../strings';

// Kapağın üst etiketi ve başlığı; ekranın da başlığıdır. Kitabın kodu yüklenirken de görünür (App.tsx).
export function BookTitle({ title }: { title: string }) {
  return (
    <div className="flex flex-col gap-2.5 print:gap-1.5 print:pt-24">
      <p className="font-sans text-label font-semibold tracking-label text-ink-muted">{strings.book.label}</p>
      <h1 className="font-serif text-title font-semibold text-ink">{title}</h1>
    </div>
  );
}
