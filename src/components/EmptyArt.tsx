// Boş durumların ve tanıtımın küçük çizimleri: kendi çizimimiz, tek çizgi, 96×64 alan. Çizginin alanın kenarına
// uzaklığı en az 5'tir. Kesik çizgi, yuvarlak uçlu kısa parçalardır.
const ART_PATHS = {
  // Boş durumlar
  // Açık defter; sol sayfada satırlar, sağ sayfada boş işaret dairesi.
  journal:
    'M48 17C39 11 24 9 11 12V50C24 47 39 49 48 55C57 49 72 47 85 50V12C72 9 57 11 48 17zM48 17V55M20 22C27 21 34 22 39 24M20 30C27 29 34 30 39 32M20 38C27 37 34 38 39 40M58 30a8 8 0 1 0 16 0a8 8 0 1 0-16 0',
  // Noktalı daire (atlasın istek işareti) ve liste çizgileri.
  wishes: 'M11 32a14 14 0 1 0 28 0a14 14 0 1 0-28 0M23.5 32a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M25 32h0M52 20H86M52 32H86M52 44H74',
  // Konumun çevresinde iç içe halkalar, onları yamaç gibi saran eş yükselti çizgisi.
  nearby:
    'M38 26a2 2 0 1 0 4 0a2 2 0 1 0-4 0M31 26a9 9 0 1 0 18 0a9 9 0 1 0-18 0M23 26a17 17 0 1 0 34 0a17 17 0 1 0-34 0M8 40C14 55 32 59 48 55C64 51 61 38 71 32C80 27 88 23 87 9',
  // Büyüteç ve kesik çizgi.
  search: 'M16 27a16 16 0 1 0 32 0a16 16 0 1 0-32 0M43.5 38.5L59 54M58 27h6M70 27h6M82 27h6',
  // Tanıtım
  // Katlanmış harita ve ortasında iğne.
  map: 'M10 14L35 8L61 14L86 8V50L61 56L35 50L10 56zM35 8V50M61 14V56M48 43C44 37 41 32 41 27a7 7 0 1 1 14 0C55 32 52 37 48 43zM46 27a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  // Boş daire ile onay işaretli daire.
  mark: 'M11 32a16 16 0 1 0 32 0a16 16 0 1 0-32 0M53 32a16 16 0 1 0 32 0a16 16 0 1 0-32 0M61.5 32.5L67 38L77 26.5',
  // Defter ve sağ kenarından dışarı çıkan ok.
  backup:
    'M52 22V12a4 4 0 0 0-4-4H20a4 4 0 0 0-4 4V52a4 4 0 0 0 4 4H48a4 4 0 0 0 4-4V42M25 8V56M38 32H82M72 22L82 32L72 42',
} as const;

export type ArtName = keyof typeof ART_PATHS;

export function EmptyArt({ name }: { name: ArtName }) {
  return (
    <svg
      aria-hidden="true"
      width="96"
      height="64"
      viewBox="0 0 96 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-ink-muted"
    >
      <path d={ART_PATHS[name]} />
    </svg>
  );
}
