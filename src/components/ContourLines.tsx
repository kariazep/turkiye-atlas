// Başlığın sağ üstündeki süs: eş yükselti çizgileri. Rengi ayırıcı çizgi renginden gelir; kâğıda basılmaz.
export function ContourLines() {
  return (
    <svg
      aria-hidden="true"
      width="260"
      height="220"
      viewBox="0 0 260 220"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      className="pointer-events-none absolute -top-[30px] -right-[70px] text-divider print:hidden"
    >
      <path d="M130 20c50 0 100 30 100 80s-40 100-100 100S20 160 20 100 80 20 130 20z" />
      <path d="M132 44c38 0 76 22 76 58s-30 74-76 74-80-28-80-74 42-58 80-58z" />
      <path d="M134 68c26 0 50 14 50 36s-20 48-50 48-54-18-54-48 28-36 54-36z" />
      <path d="M136 90c14 0 26 6 26 16s-10 22-26 22-28-8-28-22 14-16 28-16z" />
    </svg>
  );
}
