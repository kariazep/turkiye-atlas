// Seçili satırın ve rengin onay işareti; seçili olduğunu düğmenin ya da radyonun kendisi bildirir.
export function CheckMark({ size, className }: { size: number; className: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M5 13l5 5L19 7" />
    </svg>
  );
}
