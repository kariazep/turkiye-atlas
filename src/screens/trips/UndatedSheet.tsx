// Tarihsiz ziyaretleri geziye bağlama sayfası: başta gezidekiler, altında il başlıklarıyla bağlanabilecekler. Dokunuş
// hemen uygulanır. Ziyaret, kaydındaki sırasıyla tanınır; sıra bir silmeyle kayabildiği için liste her çizimde defterden
// okunur.
import { useId, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { chipClass } from '../../components/Chip';
import { recordKindName } from '../../components/RecordIcon';
import { LabelLine } from '../../components/Screen';
import { useTapGuard } from '../../components/useTapGuard';
import { provinces } from '../../data/provinces';
import { useJournal } from '../../lib/journal/react';
import { undatedLinks, type UndatedVisit } from '../../lib/journal/trips';
import { toUpperTr } from '../../lib/turkish';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { withOwnMeta } from '../recordText';

const text = strings.trips;
const NOTE = 'font-sans text-meta text-ink-muted';
const now = () => Date.now();

const visitId = ({ key, index }: UndatedVisit) => `${key}:${index}`;

interface UndatedSheetProps {
  // Gezinin kimliği.
  id: string;
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function UndatedSheet({ id, onClosing, onClosed }: UndatedSheetProps) {
  const { journal, updateVisit } = useJournal();
  const { linked, available } = undatedLinks(journal, id, useAtlas());
  // Dokunulan satır yer değiştirir: çift dokunuşun ikincisi, parmağın altına gelen başka ziyarete işlemesin.
  const isArmed = useTapGuard(linked.map(visitId).join(' '), now, false);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const availableRef = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  // Dokunuştan sonra odağı alacak satır (yoksa başlık) ve eklemede alt bölümün o anki yeri.
  const tapped = useRef<{ next: string | undefined; top: number | undefined } | null>(null);
  useLayoutEffect(() => {
    if (tapped.current) {
      const { next, top } = tapped.current;
      tapped.current = null;
      // Eklenen ziyaret yukarıdaki listeyi uzatır; alttaki satırlar parmağın altından kaymasın.
      if (top !== undefined && bodyRef.current && availableRef.current) {
        bodyRef.current.scrollTop += availableRef.current.getBoundingClientRect().top - top;
      }
      ((next === undefined ? undefined : buttons.current.get(next)) ?? titleRef.current)?.focus({ preventScroll: true });
    }
  });

  // Dokunulan satır listesinden kalkar; odak yerine gelene, o da yoksa öncekine geçer.
  const toggle = (visit: UndatedVisit, list: readonly UndatedVisit[], link: boolean) => {
    const at = list.indexOf(visit);
    const neighbour = list.at(at + 1) ?? (at > 0 ? list[at - 1] : undefined);
    tapped.current = {
      next: neighbour && visitId(neighbour),
      top: link ? availableRef.current?.getBoundingClientRect().top : undefined,
    };
    updateVisit(visit.type, visit.record.id, visit.index, { trip: link ? id : null });
  };
  const choice = (visit: UndatedVisit, list: readonly UndatedVisit[], link: boolean) => {
    const key = visitId(visit);
    return (
      <VisitChoice
        key={key}
        visit={visit}
        linked={!link}
        onToggle={() => toggle(visit, list, link)}
        ref={(node) => {
          if (node) {
            buttons.current.set(key, node);
          } else {
            buttons.current.delete(key);
          }
        }}
      />
    );
  };
  const free = available.flatMap(({ visits }) => visits);

  return (
    <BottomSheet
      title={text.undatedTitle}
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
        {linked.length > 0 ? <Group label={text.linked}>{linked.map((visit) => choice(visit, linked, false))}</Group> : null}
        <div ref={availableRef} className="flex flex-col gap-5">
          {available.map(({ plate, visits }) => (
            <Group key={plate} label={provinces[plate - 1].name}>
              {visits.map((visit) => choice(visit, free, true))}
            </Group>
          ))}
          {free.length === 0 ? <p className="font-sans text-body text-ink">{text.noneToLink}</p> : null}
        </div>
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

interface VisitChoiceProps {
  visit: UndatedVisit;
  // Bu gezide: düğme "Çıkar"dır, ilin adı da yazar (gezidekiler ile göre gruplu değildir).
  linked: boolean;
  onToggle: () => void;
  ref: Ref<HTMLButtonElement>;
}

// Kaydın birden çok tarihsiz ziyareti varsa satır, notunun başıyla ya da sırasıyla ayrılır.
function VisitChoice({ visit, linked, onToggle, ref }: VisitChoiceProps) {
  const { plate, record, note, number, total } = visit;
  const detailId = useId();
  const isOneOfMany = total > 1;
  const meta = withOwnMeta(
    record,
    [
      recordKindName(visit),
      ...(linked ? [provinces[plate - 1].name] : []),
      ...(isOneOfMany && note === undefined ? [text.visitNumber(number)] : []),
    ].join(strings.separator),
  );
  return (
    <li className="flex items-center gap-inline border-b border-divider py-2 last:border-b-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-serif text-item font-semibold text-ink wrap-anywhere">{record.name}</span>
        <span id={detailId} className="flex flex-col">
          <span className={NOTE}>{meta}</span>
          {isOneOfMany && note !== undefined ? (
            <span className="line-clamp-1 font-sans text-body text-ink wrap-anywhere">{note}</span>
          ) : null}
        </span>
      </span>
      <button
        ref={ref}
        type="button"
        aria-label={linked ? text.unlinkLabel(record.name) : text.linkLabel(record.name)}
        // Aynı adlı düğmeler okunuşta da ayrılsın.
        aria-describedby={isOneOfMany ? detailId : undefined}
        onClick={onToggle}
        className={`${chipClass(false, 'paper-alt')} shrink-0`}
      >
        {linked ? text.unlink : text.link}
      </button>
    </li>
  );
}
