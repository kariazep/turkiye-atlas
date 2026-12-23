import { Screen, ScreenHeader } from '../components/Screen';

// Yılın özeti: şimdilik yalnızca başlığı.
export function YearScreen({ year }: { year: number }) {
  return (
    <Screen nav="journal">
      <ScreenHeader>
        <h1 className="font-serif text-title font-semibold text-ink">{year}</h1>
      </ScreenHeader>
    </Screen>
  );
}
