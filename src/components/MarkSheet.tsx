// İşaret sayfası: ekranın altından açılan tek <dialog>. Sağlayıcı sayfayı uygulamada tek yerde çizer; ekranlar
// useMarkSheet() (markSheetContext.ts) ile açar. "Gittim" ve "Gitmek istiyorum" dokunulduğu an kaydedilir; form
// alanları isteğe bağlıdır ve yazıldıkça kaydedilir. "Bitti" yalnızca sayfayı kapatır. Tek istisna mekânın
// işaretlenmesidir: kutu açıksa sayfa kapanırken yapılır (markVenueOnClose).
// Sayfa kapanınca, orada yapılan işaretle ilin damgası tamamlandıysa kutlama açılır (CelebrationSheet.tsx).
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { locateRecord, venuesForFood } from '../data/atlas/lookup';
import type { Venue } from '../data/atlas/types';
import { withSuggestions } from '../lib/journal/derived';
import {
  MAX_NOTE_LENGTH,
  MAX_WHERE_TEXT_LENGTH,
  MAX_WITH_LENGTH,
  entryKey,
  todayIso,
  type Journal,
  type Visit,
  type VisitPatch,
} from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { tripChoice, tripPatch, type TripOption } from '../lib/journal/trips';
import { useNavigation } from '../lib/navigation';
import { closeDialog, openDialog, registerOverlay, rescueFocus } from '../lib/overlay';
import { sameRoute, type RecordType, type Route } from '../lib/route';
import { formatDateTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { CelebrationSheet } from './CelebrationSheet';
import { celebrationOf, type Celebration } from './celebrationLogic';
import { CHIP_WRAP, Chip } from './Chip';
import {
  MarkSheetActionsContext,
  MarkSheetStatusContext,
  PressedMarkContext,
  useMarkSheet,
  type MarkSheetActions,
  type MarkSheetStatus,
  type PressedMark,
} from './markSheetContext';
import {
  dateToRestore,
  isFirstVisit,
  markVenueOnClose,
  sheetView,
  showsVenueBox,
  startVisit,
  withVenueMark,
  type SheetTarget,
  type SheetView,
} from './markSheetLogic';
import { FIELD_LABEL as LABEL, LINE_INPUT, NOTE_INPUT } from './fieldClasses';
import { Picker } from './Picker';
import { RatingInput } from './Rating';
import { AppCloseGuardContext, useCloseGuard } from './useCloseGuard';
import { useTapGuard } from './useTapGuard';

const BUTTON_BASE =
  'flex min-h-touch w-full items-center justify-center rounded-full px-margin py-2 font-sans text-body font-semibold';
const PRIMARY_BUTTON = `${BUTTON_BASE} bg-accent text-on-accent disabled:opacity-50`;
const OUTLINE_BUTTON = `${BUTTON_BASE} border border-accent bg-transparent text-accent active:bg-paper`;
const TEXT_BUTTON = 'min-h-touch min-w-touch-min font-sans text-body';

// Basılan dairenin işareti hareket bitince düşer (Mark.tsx); bitiş olayı gelmezse (ör. daire listede çizili değil) bu
// süre sonunda. Hareketin kendisi çeyrek saniyedir (theme.css).
const PRESS_MARK_MS = 1000;

interface MarkSheetProviderProps {
  children: ReactNode;
  // Testler ve sunucu tarafı çizim için: bu kaydın sayfası açık başlar.
  initialTarget?: SheetTarget;
  // Testler için saat (ms).
  now?: () => number;
}

export function MarkSheetProvider({ children, initialTarget, now = Date.now }: MarkSheetProviderProps) {
  const { journal, notice, addVisit, setVisitVenue, flush } = useJournal();
  // İşaret dokunuşuyla değişmez; yalnızca kendi yerlerin değişince yenidir.
  const source = useAtlas();
  const { route } = useNavigation();
  const [target, setTarget] = useState<SheetTarget | null>(initialTarget ?? null);
  // Kapanış işleyicisi en son hedefi okur: aynı dokunuşta önce kutu değişip sonra sayfa kapanabilir (silme).
  const latestTarget = useRef(target);
  // Sayfa açıkken iptal edilir: o sırada yalnızca açılış koruması işler.
  const { start: onClosing, cancel: cancelCloseGuard } = useCloseGuard(now);
  const show = useCallback((next: SheetTarget | null) => {
    latestTarget.current = next;
    if (next) {
      cancelCloseGuard();
    }
    setTarget(next);
  }, [cancelCloseGuard]);

  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [pressed, setPressed] = useState<{ key: string; route: Route } | null>(null);
  // Ekran değişince işaret hemen düşer: aynı kaydın dairesi yeni ekranda da, geri dönülen ekranda da oynamaz.
  if (pressed && !sameRoute(pressed.route, route)) {
    setPressed(null);
  }
  useEffect(() => {
    if (!pressed) {
      return undefined;
    }
    const timer = setTimeout(() => setPressed(null), PRESS_MARK_MS);
    return () => clearTimeout(timer);
  }, [pressed]);

  const pressedMark = useMemo<PressedMark | null>(
    () => pressed && { key: pressed.key, onEnd: () => setPressed(null) },
    [pressed],
  );

  // Son çizilen defter ve açık sayfanın açılmasından önceki defter (sayfa kapalıyken null). Ref'tedirler: açma işlevleri defter değişince yeniden
  // üretilmez (yoksa her tuşta bütün liste satırları yeniden çizilirdi).
  const latestJournal = useRef(journal);
  useLayoutEffect(() => {
    latestJournal.current = journal;
  }, [journal]);
  const journalBefore = useRef<Journal | null>(null);

  const actions = useMemo<MarkSheetActions>(() => {
    // Açılış anı hedef hesaplanmadan alınır: sayfayı ya da formu açan "Gittim" de sayfa açıkken yapılmış sayılır.
    const open = (makeTarget: () => SheetTarget | undefined) => {
      const at = Date.now();
      // Açık sayfadaki "Gittim" de buradan geçer; önceki defter sayfanın ilk açıldığı andakidir.
      const before = journalBefore.current ?? latestJournal.current;
      const next = makeTarget();
      if (next) {
        journalBefore.current = before;
        show(next);
        setOpenedAt(at);
        setPressed(null);
      }
    };
    const isKnown = (type: RecordType, id: string) => locateRecord(type, id, source) !== undefined;
    return {
      openRecord: (type, id) => open(() => (isKnown(type, id) ? { type, id } : undefined)),
      openNewVisit: (type, id) => open(() => (isKnown(type, id) ? startVisit({ addVisit }, type, id) : undefined)),
      openVisit: (type, id, index) =>
        open(() => (isKnown(type, id) ? { type, id, form: { index, isNew: false } } : undefined)),
    };
  }, [addVisit, show, source]);

  const onMarkVenue = useCallback(
    (on: boolean) => {
      if (latestTarget.current) {
        show(withVenueMark(latestTarget.current, on));
      }
    },
    [show],
  );

  // Sayfa nasıl kapanırsa kapansın buraya gelir: istenmişse mekân işaretlenir, bekleyen metin yazılır; sonra ya kutlama
  // açılır ya da geri al süresi başlar ve yeni gidilen kaydın dairesi basılır. Ekran değiştiği için kapanan sayfada
  // ikisi de olmaz. Kapanışta işaretlenen mekân damgaya sayılmaz; hesap çizilmiş defterle yapılır.
  const onClosed = useCallback((screenChanged: boolean) => {
    const closed = latestTarget.current;
    if (closed) {
      markVenueOnClose({ journal, setVisitVenue }, closed, source);
    }
    show(null);
    onClosing();
    void flush();
    const before = journalBefore.current;
    journalBefore.current = null;
    const isFirst = closed !== null && before !== null && !screenChanged && isFirstVisit(before, journal, closed.type, closed.id);
    // Okunamayan dosyanın yerindeki defter eksiktir; damga sayısı yanlış olurdu.
    const completed = isFirst && notice !== 'load-failed' ? celebrationOf(before, journal, closed.type, closed.id) : null;
    if (completed) {
      setCelebration(completed);
      return;
    }
    if (isFirst) {
      setPressed({ key: entryKey(closed.type, closed.id), route });
    }
    setClosedAt(Date.now());
  }, [journal, notice, route, setVisitVenue, show, onClosing, flush, source]);

  const onCelebrationClosed = useCallback(() => {
    setCelebration(null);
    onClosing();
    setClosedAt(Date.now());
  }, [onClosing]);

  // Kutlama, işaret sayfası oturumunun devamıdır: geri al çubuğu o da kapanınca görünür.
  const open = target !== null || celebration !== null;
  const status = useMemo<MarkSheetStatus>(() => ({ open, openedAt, closedAt }), [open, openedAt, closedAt]);

  return (
    <MarkSheetActionsContext.Provider value={actions}>
      <MarkSheetStatusContext.Provider value={status}>
        <PressedMarkContext.Provider value={pressedMark}>
          <AppCloseGuardContext.Provider value={onClosing}>{children}</AppCloseGuardContext.Provider>
        </PressedMarkContext.Provider>
        {target ? (
          <MarkSheet target={target} now={now} onMarkVenue={onMarkVenue} onClosing={onClosing} onClosed={onClosed} />
        ) : celebration ? (
          <CelebrationSheet celebration={celebration} now={now} onClosing={onClosing} onClosed={onCelebrationClosed} />
        ) : null}
      </MarkSheetStatusContext.Provider>
    </MarkSheetActionsContext.Provider>
  );
}

interface MarkSheetProps {
  target: SheetTarget;
  now: () => number;
  onMarkVenue: (on: boolean) => void;
  // Kapatma istendi; "close" olayı ve onClosed bundan hemen sonra gelir.
  onClosing: () => void;
  // screenChanged: arkadaki ekran değiştiği için kapandı.
  onClosed: (screenChanged: boolean) => void;
}

function MarkSheet({ target, now, onMarkVenue, onClosing, onClosed }: MarkSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Sayfa açılmadan önce odakta olan, yani sayfayı açan öğe.
  const openerRef = useRef<Element | null>(null);
  // Süre sayfa açılınca ve açık sayfada forma geçilince başlar.
  const isArmed = useTapGuard(`${target.type}:${target.id}:${target.form?.index ?? ''}`, now, true);
  const titleId = useId();
  const { route } = useNavigation();
  const [openedRoute] = useState(route);

  const screenChanged = !sameRoute(route, openedRoute);

  const finish = useCallback(() => {
    rescueFocus(openerRef.current);
    onClosed(screenChanged);
  }, [onClosed, screenChanged]);

  const close = useCallback(() => {
    if (dialogRef.current) {
      onClosing();
      closeDialog(dialogRef.current, finish);
    }
  }, [finish, onClosing]);

  // Yalnızca bir kez açılır: close defterle birlikte değişir, kapanmakta olan sayfa yeniden açılmasın.
  // Odak açıldıktan sonra başlığa verilir: kapalı <dialog>'un içi odaklanamaz, showModal() da ilk düğmeyi ya da alanı
  // seçer (tarih alanı, ekran klavyesi).
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog) {
      if (!dialog.open) {
        openerRef.current = document.activeElement;
      }
      openDialog(dialog);
      titleRef.current?.focus();
    }
  }, []);

  useLayoutEffect(() => registerOverlay(close), [close]);

  // Arkadaki ekran değişirse (tarayıcının geri düğmesi) sayfa eski kayıtla açık kalmaz.
  useEffect(() => {
    if (screenChanged) {
      close();
    }
  }, [screenChanged, close]);

  return (
    // Dolgu içteki kaptadır: dialog öğesinin kendisine düşen tıklama yalnızca sayfanın dışından (arka plandan) gelir.
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={finish}
      onClick={(event) => {
        if (event.target === event.currentTarget && isArmed()) {
          close();
        }
      }}
      className="mt-auto max-h-[85vh] w-full max-w-full flex-col overflow-hidden border-t border-divider bg-paper-alt text-ink wrap-break-word open:flex supports-[height:1dvh]:max-h-[85dvh]"
    >
      <MarkSheetContent
        target={target}
        titleId={titleId}
        titleRef={titleRef}
        isArmed={isArmed}
        now={now}
        onMarkVenue={onMarkVenue}
        onDone={close}
      />
    </dialog>
  );
}

interface MarkSheetContentProps {
  target: SheetTarget;
  titleId: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  // Düğmeye dokunuş geçerli mi (çift dokunuş koruması).
  isArmed: () => boolean;
  now: () => number;
  onMarkVenue: (on: boolean) => void;
  onDone: () => void;
}

// Sayfanın içi; <dialog> olmadan da çizilir (testler).
export function MarkSheetContent({
  target,
  titleId,
  titleRef,
  isArmed,
  now,
  onMarkVenue,
  onDone,
}: MarkSheetContentProps) {
  const { journal, setWish } = useJournal();
  const { openNewVisit } = useMarkSheet();
  const { navigate } = useNavigation();
  const { type, id } = target;
  const located = locateRecord(type, id, useAtlas());
  const view = sheetView(journal, target);
  const formIndex = view.kind === 'form' ? view.index : null;

  // Düğmelerden forma geçince odak başlıktadır: dokunulan düğme kaybolunca odak boşa düşmez, ekran klavyesi de
  // kendiliğinden açılmaz. Açılıştaki odağı MarkSheet verir (sayfa bu etkiden sonra açılır).
  useLayoutEffect(() => {
    titleRef.current?.focus();
  }, [formIndex, titleRef]);

  if (!located) {
    return null;
  }
  const { atlas, record } = located;
  return (
    <div className="min-h-0 overflow-y-auto overscroll-contain pt-5 pr-[calc(var(--spacing-margin)+env(safe-area-inset-right))] pb-[calc(var(--spacing-margin)+env(safe-area-inset-bottom))] pl-[calc(var(--spacing-margin)+env(safe-area-inset-left))]">
      <h2
        ref={titleRef}
        id={titleId}
        tabIndex={-1}
        className="font-serif text-item font-semibold text-ink wrap-anywhere outline-none"
      >
        {record.name}
      </h2>
      {view.kind === 'form' ? (
        <VisitForm
          key={`${type}:${id}:${view.index}`}
          type={type}
          id={id}
          index={view.index}
          visit={view.visit}
          isNew={view.isNew}
          venues={type === 'lezzet' ? venuesForFood(atlas, id) : []}
          markVenue={view.markVenue ?? false}
          isArmed={isArmed}
          now={now}
          onMarkVenue={onMarkVenue}
          onDone={onDone}
        />
      ) : (
        <RecordActions
          type={type}
          view={view}
          onVisit={() => {
            if (isArmed()) {
              openNewVisit(type, id);
            }
          }}
          onWish={(on) => {
            if (isArmed()) {
              setWish(type, id, on);
              onDone();
            }
          }}
          onOpenRecord={() => {
            if (isArmed()) {
              onDone();
              navigate({ name: 'record', plate: atlas.province, type, id });
            }
          }}
        />
      )}
    </div>
  );
}

interface RecordActionsProps {
  type: RecordType;
  view: Exclude<SheetView, { kind: 'form' }>;
  onVisit: () => void;
  onWish: (on: boolean) => void;
  onOpenRecord: () => void;
}

// Kaydın durumuna göre özet satırı ve iki düğme.
export function RecordActions({ type, view, onVisit, onWish, onOpenRecord }: RecordActionsProps) {
  if (view.kind === 'visited') {
    return (
      <>
        <p className="mt-1 font-sans text-meta text-ink-muted">
          {strings.mark.lastVisit(view.date && formatDateTr(view.date), view.rating, view.count)}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <button type="button" disabled={!view.canAdd} onClick={onVisit} className={PRIMARY_BUTTON}>
            {strings.mark.addAnotherVisit}
          </button>
          <button type="button" onClick={onOpenRecord} className={OUTLINE_BUTTON}>
            {strings.mark.openRecord}
          </button>
        </div>
      </>
    );
  }
  const wished = view.kind === 'wished';
  return (
    <>
      {wished ? (
        <p className="mt-1 font-sans text-meta text-ink-muted">{strings.mark.wishedOn(formatDateTr(view.wish))}</p>
      ) : null}
      <div className="mt-4 flex flex-col gap-2">
        <button type="button" onClick={onVisit} className={PRIMARY_BUTTON}>
          {strings.mark.word[type]}
        </button>
        <button type="button" onClick={() => onWish(!wished)} className={OUTLINE_BUTTON}>
          {wished ? strings.mark.unwish : strings.mark.wish[type]}
        </button>
      </div>
    </>
  );
}

interface VisitFormProps {
  type: RecordType;
  id: string;
  index: number;
  visit: Visit;
  isNew: boolean;
  // Lezzete bağlı mekânlar; öteki türlerde boş.
  venues: Venue[];
  // "Mekânı da Gittim olarak işaretle" kutusunun değeri; deftere kapanışta işlenir.
  markVenue: boolean;
  isArmed: () => boolean;
  now: () => number;
  onMarkVenue: (on: boolean) => void;
  onDone: () => void;
}

function tripOptionText(option: TripOption): string {
  switch (option.kind) {
    case 'date':
      return strings.mark.tripByDate(option.name);
    case 'none':
      return strings.mark.noTrip;
    case 'trip':
      return option.name;
  }
}

// Ziyaret formu. Yeni açılan formda düğmeler çift dokunuşun ikincisini yok sayar; metin ve tarih alanları beklemez.
// Tarih ve puan defterdeki değeri gösterir; metin alanları kendi taslağını tutar (kaydedilen metin sondaki boşluktan
// arınır, yazarken boşluk kaybolmasın) ama her tuşta deftere de gider.
function VisitForm({
  type,
  id,
  index,
  visit,
  isNew,
  venues,
  markVenue,
  isArmed,
  now,
  onMarkVenue,
  onDone,
}: VisitFormProps) {
  const api = useJournal();
  const baseId = useId();
  const [withDraft, setWithDraft] = useState(visit.with ?? '');
  const [noteDraft, setNoteDraft] = useState(visit.note ?? '');
  // Öneriler form açılırken bir kez hesaplanır: yazılmakta olan metin kendi önerisi olmasın.
  const [suggestions] = useState(() => withSuggestions(api.journal));
  // Çip tarihi silerken alandaki tarih; form açık kaldıkça hatırlanır, deftere yazılmaz.
  const [lastDate, setLastDate] = useState<string>();
  const today = todayIso(new Date());
  const undated = visit.date === undefined;
  // Hiç gezi yoksa undefined; alan çizilmez.
  const trips = tripChoice(api.journal, visit);
  const update = (patch: VisitPatch) => api.updateVisit(type, id, index, patch);
  const changeWith = (value: string) => {
    setWithDraft(value);
    update({ with: value });
  };
  const toggleDate = () => {
    if (undated) {
      update({ date: dateToRestore(lastDate, todayIso(new Date())) });
    } else {
      setLastDate(visit.date);
      update({ date: null });
    }
  };
  return (
    <div className="mt-1 flex flex-col gap-5">
      {/* Tarih değiştirilince cümle doğru olmaktan çıkar. */}
      {isNew && visit.date === today ? (
        <p className="font-sans text-meta text-ink-muted">{strings.mark.savedToday}</p>
      ) : null}
      <div className="flex flex-col gap-1">
        <label htmlFor={`${baseId}-date`} className={LABEL}>
          {strings.mark.dateLabel}
        </label>
        {/* Tarihsizken değer boş metindir: tanımsız olsaydı React alanı bırakır, eski tarih ekranda kalırdı. Seçicinin
            boş değeri defterde yok sayılır; alan eski hâline döner. */}
        <input
          id={`${baseId}-date`}
          type="date"
          max={today}
          value={visit.date ?? ''}
          onChange={(event) => update({ date: event.target.value })}
          className={LINE_INPUT}
        />
        <Chip
          surface="paper-alt"
          selected={undated}
          onClick={() => {
            if (isArmed()) {
              toggleDate();
            }
          }}
          className={`${CHIP_WRAP} mt-1 self-start`}
        >
          {strings.mark.noDate}
        </Chip>
      </div>
      {trips ? (
        <Picker
          appearance="form"
          label={strings.mark.tripLabel}
          value={trips.value}
          options={trips.options.map((option) => ({ value: option.value, text: tripOptionText(option) }))}
          onChange={(value) => update({ trip: tripPatch(value) })}
        />
      ) : null}
      <div className="flex flex-col gap-1">
        <p id={`${baseId}-rating`} className={LABEL}>
          {strings.mark.ratingLabel}
        </p>
        <RatingInput
          rating={visit.rating}
          labelId={`${baseId}-rating`}
          onRate={(rating) => {
            if (isArmed()) {
              update({ rating });
            }
          }}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label id={`${baseId}-with-label`} htmlFor={`${baseId}-with`} className={LABEL}>
          {strings.mark.withLabel}
        </label>
        {suggestions.length > 0 ? (
          <div role="group" aria-labelledby={`${baseId}-with-label`} className="mt-1 flex flex-wrap gap-2">
            {suggestions.map((value) => (
              <Chip
                key={value}
                surface="paper-alt"
                onClick={() => {
                  if (isArmed()) {
                    changeWith(value);
                  }
                }}
                className={CHIP_WRAP}
              >
                {value}
              </Chip>
            ))}
          </div>
        ) : null}
        <input
          id={`${baseId}-with`}
          type="text"
          autoComplete="off"
          maxLength={MAX_WITH_LENGTH}
          value={withDraft}
          onChange={(event) => changeWith(event.target.value)}
          className={LINE_INPUT}
        />
      </div>
      {type === 'lezzet' ? (
        <WhereField
          id={id}
          index={index}
          visit={visit}
          venues={venues}
          markVenue={markVenue}
          isArmed={isArmed}
          onMarkVenue={onMarkVenue}
        />
      ) : null}
      <div className="flex flex-col gap-1">
        <label htmlFor={`${baseId}-note`} className={LABEL}>
          {strings.mark.noteLabel}
        </label>
        <textarea
          id={`${baseId}-note`}
          rows={3}
          maxLength={MAX_NOTE_LENGTH}
          placeholder={strings.mark.notePlaceholder}
          value={noteDraft}
          onChange={(event) => {
            setNoteDraft(event.target.value);
            update({ note: event.target.value });
          }}
          className={NOTE_INPUT}
        />
      </div>
      <button
        type="button"
        onClick={() => {
          if (isArmed()) {
            onDone();
          }
        }}
        className={PRIMARY_BUTTON}
      >
        {strings.mark.done}
      </button>
      {isNew ? null : (
        <DeleteVisit
          isArmed={isArmed}
          now={now}
          onDelete={() => {
            // Silinen ziyaretin mekânı kapanışta işaretlenmesin.
            onMarkVenue(false);
            onDone();
            api.removeVisit(type, id, index);
          }}
        />
      )}
    </div>
  );
}

// Lezzetin tadıldığı yer: atlastaki mekân ya da serbest metin; biri ötekinin yerini alır.
function WhereField({
  id,
  index,
  visit,
  venues,
  markVenue,
  isArmed,
  onMarkVenue,
}: Pick<VisitFormProps, 'id' | 'index' | 'visit' | 'venues' | 'markVenue' | 'isArmed' | 'onMarkVenue'>) {
  const api = useJournal();
  const baseId = useId();
  const { where } = visit;
  const [draft, setDraft] = useState(where && 'text' in where ? where.text : '');
  // Atlasta bulunmayan mekân kimliği gösterilmez; dosyada kalır.
  const selected = where && 'venue' in where ? venues.find((venue) => venue.id === where.venue) : undefined;
  return (
    <div className="flex flex-col gap-1">
      <label id={`${baseId}-label`} htmlFor={`${baseId}-text`} className={LABEL}>
        {strings.mark.whereLabel}
      </label>
      {venues.length > 0 ? (
        <div role="group" aria-labelledby={`${baseId}-label`} className="mt-1 flex flex-wrap gap-2">
          {venues.map((venue) => (
            <Chip
              key={venue.id}
              surface="paper-alt"
              selected={venue === selected}
              onClick={() => {
                if (!isArmed()) {
                  return;
                }
                if (venue === selected) {
                  api.updateVisit('lezzet', id, index, { where: null });
                } else {
                  api.setVisitVenue('lezzet', id, index, venue.id, false);
                  onMarkVenue(true);
                  setDraft('');
                }
              }}
              className={CHIP_WRAP}
            >
              {venue.name}
            </Chip>
          ))}
        </div>
      ) : null}
      <input
        id={`${baseId}-text`}
        type="text"
        autoComplete="off"
        maxLength={MAX_WHERE_TEXT_LENGTH}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          api.updateVisit('lezzet', id, index, { where: { text: event.target.value } });
        }}
        className={LINE_INPUT}
      />
      {selected && showsVenueBox(api.journal, selected.id, visit.date) ? (
        <label className="flex min-h-touch-min items-center gap-inline font-sans text-body text-ink">
          <input
            type="checkbox"
            checked={markVenue}
            onChange={(event) => {
              if (isArmed()) {
                onMarkVenue(event.target.checked);
              }
            }}
            className="size-5 shrink-0 accent-accent"
          />
          {strings.mark.markVenueToo}
        </label>
      ) : null}
    </div>
  );
}

interface DeleteVisitProps {
  isArmed: () => boolean;
  now: () => number;
  onDelete: () => void;
  // Yalnızca testlerde: onay açık başlar.
  initialConfirming?: boolean;
}

// "Ziyareti sil": iki adımlı. "Sil", "Ziyareti sil"in yerine gelir; çift dokunuş onayı atlamasın diye kısa süre bekler.
export function DeleteVisit({ isArmed, now, onDelete, initialConfirming = false }: DeleteVisitProps) {
  const [confirming, setConfirming] = useState(initialConfirming);
  const isConfirmArmed = useTapGuard(confirming, now, true);
  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => {
          if (isArmed()) {
            setConfirming(true);
          }
        }}
        className={`${TEXT_BUTTON} self-start font-semibold text-ink-muted`}
      >
        {strings.mark.deleteVisit}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <p className="font-sans text-body text-ink">{strings.mark.deleteWarning}</p>
      <div className="flex flex-wrap gap-6">
        <button
          type="button"
          onClick={() => {
            if (isConfirmArmed()) {
              onDelete();
            }
          }}
          className={`${TEXT_BUTTON} font-semibold text-accent`}
        >
          {strings.mark.deleteConfirm}
        </button>
        {/* Dokunulan "Ziyareti sil" kaybolunca odak boşa düşmesin. */}
        <button
          type="button"
          autoFocus
          onClick={() => setConfirming(false)}
          className={`${TEXT_BUTTON} font-medium text-ink-muted`}
        >
          {strings.mark.deleteCancel}
        </button>
      </div>
    </div>
  );
}
