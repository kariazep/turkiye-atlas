import { RATINGS, type Rating } from '../lib/journal/model';
import { strings } from '../strings';
import { toggledRating } from './markSheetLogic';

const dotClass = (filled: boolean) => `rounded-full border border-ink ${filled ? 'bg-ink' : ''}`;

// Yalnızca gösterilen puan: 10 piksellik beş daire.
export function RatingDots({ rating }: { rating: Rating }) {
  return (
    <span role="img" aria-label={strings.mark.ratingValue(rating)} className="inline-flex items-center gap-1">
      {RATINGS.map((value) => (
        <span key={value} className={`size-2.5 ${dotClass(value <= rating)}`} />
      ))}
    </span>
  );
}

interface RatingInputProps {
  rating: Rating | undefined;
  onRate: (rating: Rating | null) => void;
  // Grubun adını taşıyan etiketin kimliği.
  labelId: string;
}

// Puan seçimi: 48×48 dokunma hedefi içinde 20 piksellik daireler. Seçili puana yeniden dokunmak puanı siler.
export function RatingInput({ rating, onRate, labelId }: RatingInputProps) {
  return (
    // Solda ilk daire etiketle hizalanır: (48 − 20) / 2 = 14.
    <div role="group" aria-labelledby={labelId} className="-ml-3.5 flex">
      {RATINGS.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === rating}
          aria-label={strings.mark.ratingOption(value)}
          onClick={() => onRate(toggledRating(rating, value))}
          className="flex size-touch-min items-center justify-center rounded-full active:bg-paper"
        >
          <span aria-hidden="true" className={`size-5 ${dotClass(rating !== undefined && value <= rating)}`} />
        </button>
      ))}
    </div>
  );
}
