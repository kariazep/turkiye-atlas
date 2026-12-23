// Durak seçimi sayfası: Rotam'ın ve gezi rotasının altından açılır. Başta rotadaki duraklar, altında il başlıklarıyla istek listesindeki
// konumlu yerler ve mekânlar. Hesabı bilmez; ekleme ve çıkarmayı ekran yapar.
import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { chipClass } from '../../components/Chip';
import { LabelLine } from '../../components/Screen';
import { useTapGuard } from '../../components/useTapGuard';
import { wishedStops, type Stop } from '../../data/atlas/stops';
import { useJournal } from '../../lib/journal/react';
import { MAX_ROUTE_STOPS } from '../../lib/prefs/savedRoute';
import { toUpperTr } from '../../lib/turkish';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { stopMeta } from './routeText';

const text = strings.itinerary;
const NOTE = 'font-sans text-meta text-ink-muted';
const now = () => Date.now();

interface StopSheetProps {
  // Rotadaki duraklar, sırasıyla.
  stops: readonly Stop[];
  onAdd: (key: string) => void;
  onRemove: (key: string) => void;
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function StopSheet({ stops, onAdd, onRemove, onClosing, onClosed }: StopSheetProps) {
  const { journal } = useJournal();
  const { groups, hasUnlocated } = wishedStops(journal, useAtlas());
  const inRoute = new Set(stops.map(({ key }) => key));
  const isFull = stops.length >= MAX_ROUTE_STOPS;
  // Rota değişince satırlar kayar: çift dokunuşun ikincisi, parmağın altına gelen başka durağa işlemesin.
  const isArmed = useTapGuard([...inRoute].join(' '), now, false);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // Rotadaki satırların düğmeleri, durak sırasıyla.
  const routeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const removedAt = useRef<number | null>(null);
  const tapped = useRef<{ button: HTMLButtonElement; top: number } | null>(null);
  useLayoutEffect(() => {
    // Rotadaki satır kalkınca odak yerine gelene geçer; o da yoksa öncekine, hiçbiri yoksa başlığa.
    if (removedAt.current !== null) {
      const next = routeButtons.current[Math.min(removedAt.current, stops.length - 1)];
      (next ?? titleRef.current)?.focus({ preventScroll: true });
      removedAt.current = null;
    }
    // İsteklerden eklenen durak yukarıdaki listeyi uzatır; dokunulan satır parmağın altında kalsın.
    if (tapped.current && bodyRef.current) {
      const { button, top } = tapped.current;
      bodyRef.current.scrollTop += button.getBoundingClientRect().top - top;
      tapped.current = null;
    }
  });

  return (
    <BottomSheet
      title={text.sheetTitle}
      titleRef={titleRef}
      bodyRef={bodyRef}
      onClosing={onClosing}
      onClosed={onClosed}
      closeText={text.close}
    >
      {/* Kaydırmayı yukarıdaki etki düzeltir; tarayıcı ayrıca düzeltmesin. */}
      <div
        onClickCapture={(event) => {
          if (event.detail !== 0 && !isArmed()) {
            event.stopPropagation();
          }
        }}
        className="flex flex-col gap-5 [overflow-anchor:none]"
      >
        {stops.length > 0 ? (
          <Group label={text.inRoute}>
            {stops.map((stop, index) => (
              <StopChoice
                key={stop.key}
                stop={stop}
                withProvince
                added
                ref={(node) => {
                  routeButtons.current[index] = node;
                }}
                onToggle={() => {
                  removedAt.current = index;
                  onRemove(stop.key);
                }}
              />
            ))}
          </Group>
        ) : null}
        {groups.map(({ plate, name, stops: wished }) => (
          <Group key={plate} label={name}>
            {wished.map((stop) => {
              const added = inRoute.has(stop.key);
              return (
                <StopChoice
                  key={stop.key}
                  stop={stop}
                  added={added}
                  disabled={isFull && !added}
                  onToggle={(button) => {
                    tapped.current = { button, top: button.getBoundingClientRect().top };
                    (added ? onRemove : onAdd)(stop.key);
                  }}
                />
              );
            })}
          </Group>
        ))}
        {groups.length === 0 ? <p className="font-sans text-body text-ink">{text.noWishes}</p> : null}
        {isFull ? <p className={NOTE}>{text.full(MAX_ROUTE_STOPS)}</p> : null}
        {hasUnlocated ? <p className={NOTE}>{text.unlocated}</p> : null}
      </div>
    </BottomSheet>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <LabelLine>{toUpperTr(label)}</LabelLine>
      <ul aria-label={label}>{children}</ul>
    </div>
  );
}

interface StopChoiceProps {
  stop: Stop;
  // Rotada: düğme "Çıkar"dır.
  added: boolean;
  disabled?: boolean;
  withProvince?: boolean;
  onToggle: (button: HTMLButtonElement) => void;
  ref?: Ref<HTMLButtonElement>;
}

function StopChoice({ stop, added, disabled = false, withProvince = false, onToggle, ref }: StopChoiceProps) {
  return (
    <li className="flex items-center gap-inline border-b border-divider py-2 last:border-b-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-serif text-item font-semibold text-ink wrap-anywhere">{stop.name}</span>
        <span className={NOTE}>{stopMeta(stop, withProvince)}</span>
      </span>
      <button
        ref={ref}
        type="button"
        aria-label={added ? text.removeLabel(stop.name) : text.addLabel(stop.name)}
        disabled={disabled}
        onClick={(event) => onToggle(event.currentTarget)}
        className={`${chipClass(false, 'paper-alt')} shrink-0 disabled:opacity-50`}
      >
        {added ? text.remove : text.add}
      </button>
    </li>
  );
}
