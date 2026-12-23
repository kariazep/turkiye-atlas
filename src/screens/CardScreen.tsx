import { useMemo, useRef } from 'react';
import { Chip, ChipGroup } from '../components/Chip';
import { JournalNotice } from '../components/JournalNotice';
import { Picker } from '../components/Picker';
import { Screen, ScreenHeader } from '../components/Screen';
import { useLostFocusRescue } from '../components/useLostFocusRescue';
import { atlasByPlate } from '../data/atlas/index.ts';
import { yearOf } from '../lib/journal/dates';
import type { Journal } from '../lib/journal/model';
import { useReadableJournal } from '../lib/journal/react';
import { newestTripFirst, tripBook, tripSummary, type TripSummary } from '../lib/journal/trips';
import { visitYears } from '../lib/journal/years';
import { useNavigation } from '../lib/navigation';
import { CARD_MAP_ROUTE, formatRoute, type CardRoute } from '../lib/route';
import { cardContent, cardSpoken, type CardContent, type CardRequest } from '../lib/share/cardContent';
import { renderCard } from '../lib/share/cardPainter';
import { useAtlas } from '../lib/useAtlas';
import { useToday } from '../lib/useToday';
import { strings } from '../strings';
import { CardTitle } from './card/CardTitle';
import { SharePanel } from './card/SharePanel';
import { useCardImage, type DrawCard } from './card/useCardImage';

const text = strings.card;

function requestOf(route: CardRoute): CardRequest {
  switch (route.name) {
    case 'cardMap':
      return { kind: 'map' };
    case 'cardYear':
      return { kind: 'year', year: route.year };
    case 'cardTrip':
      return { kind: 'trip', id: route.id };
  }
}

// Kartı olmayan adresin açıklaması. trip: adresteki gezi; defterde yoksa undefined.
function emptyText(route: CardRoute, trip: TripSummary | undefined, today: string): string {
  switch (route.name) {
    case 'cardMap':
      return strings.share.empty;
    case 'cardYear':
      return route.year === yearOf(today) ? strings.yearSummary.emptyThisYear : strings.yearSummary.emptyPastYear;
    case 'cardTrip':
      return trip ? strings.trips.noVisits : strings.trips.notFound;
  }
}

interface CardScreenProps {
  route: CardRoute;
  today?: () => Date;
  // Testler için: kartı çizen işlev.
  draw?: DrawCard;
}

// Paylaşım kartı: seçilen kartın görseli ve "Paylaş". Görsel, gidecek dosyanın kendisidir. Defter önceki kopyadan
// açıldıysa kart eksik olabilir: bildirim ekranda durur.
export function CardScreen({ route, today: readToday, draw = renderCard }: CardScreenProps) {
  const journal = useReadableJournal();
  const today = useToday(readToday);
  return (
    <Screen nav={null}>
      <ScreenHeader>
        <CardTitle />
      </ScreenHeader>
      <JournalNotice />
      {journal ? <Cards route={route} journal={journal} today={today} draw={draw} /> : null}
    </Screen>
  );
}

function Cards({ route, journal, today, draw }: { route: CardRoute; journal: Journal; today: string; draw: DrawCard }) {
  const { navigate } = useNavigation();
  const source = useAtlas();
  const years = useMemo(() => visitYears(journal, source), [journal, source]);
  // Ziyareti olan geziler, yeniden eskiye.
  const trips = useMemo(
    () => [...tripBook(journal, source).summaries.values()].filter(({ records }) => records > 0).sort(newestTripFirst),
    [journal, source],
  );
  const openTrip = route.name === 'cardTrip' ? tripSummary(journal, route.id, source) : undefined;
  const content = useMemo(() => cardContent(requestOf(route), journal, source, atlasByPlate), [route, journal, source]);
  useLostFocusRescue(journal);
  // Aynı girişte kalınır: geri tuşu kartları tek tek gezmez. Çerçevenin boyu değişmediği için ekran da kaymaz.
  const open = (next: CardRoute) => navigate(next, { replace: true, keepScroll: true });
  // Çiplerin açtıkları: bütün defter, en yeni yıl, en yeni gezi. Tarihli ziyaret ya da ziyaretli gezi yoksa çipi de yoktur.
  const newest: CardRoute[] = [
    CARD_MAP_ROUTE,
    ...years.slice(0, 1).map((year): CardRoute => ({ name: 'cardYear', year })),
    ...trips.slice(0, 1).map(({ id }): CardRoute => ({ name: 'cardTrip', id })),
  ];
  return (
    <>
      <div className="flex flex-col gap-4 px-margin pb-5">
        <ChipGroup label={text.kindsLabel}>
          {newest.map((item) => {
            const selected = item.name === route.name;
            return (
              // Seçili çip açık olan yılı ya da geziyi değiştirmez; yalnızca kartı olmayan adresten çıkarır.
              <Chip key={item.name} selected={selected} onClick={() => (selected && content ? undefined : open(item))}>
                {text.kinds[requestOf(item).kind]}
              </Chip>
            );
          })}
        </ChipGroup>
        {/* Alan hep açık olanı gösterir: kaydı olmayan yıl ya da gezi de, açıksa, listededir. */}
        {route.name === 'cardYear' && years.length > 0 ? (
          <Picker
            appearance="form"
            label={text.yearLabel}
            value={String(route.year)}
            options={[...new Set([...years, route.year])].sort((a, b) => b - a).map((year) => ({ value: String(year), text: String(year) }))}
            onChange={(year) => open({ name: 'cardYear', year: Number(year) })}
          />
        ) : null}
        {openTrip && trips.length > 0 ? (
          <Picker
            appearance="form"
            label={text.tripLabel}
            value={openTrip.id}
            options={[...new Set([...trips, openTrip])].sort(newestTripFirst).map(({ id, trip }) => ({ value: id, text: trip.name }))}
            onChange={(id) => open({ name: 'cardTrip', id })}
          />
        ) : null}
      </div>
      {content ? (
        <Card content={content} address={formatRoute(route)} today={today} draw={draw} />
      ) : (
        <p className="px-margin pb-margin font-sans text-body text-ink-muted">{emptyText(route, openTrip, today)}</p>
      )}
    </>
  );
}

// address: kartın adresi; başka karta geçince öncekinin paylaşma sonucu silinir.
function Card({ content, address, today, draw }: { content: CardContent; address: string; today: string; draw: DrawCard }) {
  const { image, failed, retry } = useCardImage(content, draw);
  const frameRef = useRef<HTMLDivElement>(null);
  return (
    <div className="flex flex-col gap-4 px-margin pb-margin">
      {/* Canlı bölge: ekranla birlikte gelir, içi değişince okunur. Görsel de yerine yazılanlar da kartın oranındadır. */}
      <div ref={frameRef} tabIndex={-1} aria-live="polite" className="border border-divider outline-none">
        {image ? (
          <img src={image.url} alt={cardSpoken(content)} className="block aspect-4/5 w-full" />
        ) : (
          <div className="flex aspect-4/5 flex-col items-center justify-center gap-2 p-margin text-center font-sans text-body">
            {failed ? (
              <>
                <p className="text-accent">{text.failed}</p>
                <button
                  type="button"
                  onClick={() => {
                    // Düğme kaybolur; odak yerinde, çerçevede kalır.
                    frameRef.current?.focus({ preventScroll: true });
                    retry();
                  }}
                  className="min-h-touch px-margin font-semibold text-accent"
                >
                  {text.retry}
                </button>
              </>
            ) : (
              <p className="text-ink-muted">{text.drawing}</p>
            )}
          </div>
        )}
      </div>
      {failed ? null : (
        <>
          <p className="font-sans text-body text-ink-muted">{text.carries[content.kind]}</p>
          <SharePanel key={address} content={content} bytes={image?.bytes ?? null} today={today} />
        </>
      )}
    </div>
  );
}
