// Kısa durum metni; tone 'error' vurgu renginde yazılır.
export type StatusLine = { text: string; tone: 'info' | 'error' } | null;

// Durum metni için her zaman yerinde duran canlı bölge: ekran okuyucu değişikliği duyurur.
export function Status({ line }: { line: StatusLine }) {
  return (
    <p role="status" aria-live="polite" className={`font-sans text-body ${line?.tone === 'error' ? 'text-accent' : 'text-ink'}`}>
      {line?.text ?? ''}
    </p>
  );
}
