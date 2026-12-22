// İşaret sayfası: ekranın altından açılan tek <dialog>. Sağlayıcı sayfayı uygulamada tek yerde çizer; ekranlar
// useMarkSheet() (markSheetContext.ts) ile açar. "Gittim" ve "Gitmek istiyorum" dokunulduğu an kaydedilir; form
// alanları isteğe bağlıdır ve yazıldıkça kaydedilir. "Bitti" yalnızca sayfayı kapatır. Tek istisna mekânın
// işaretlenmesidir: kutu açıksa sayfa kapanırken yapılır (markVenueOnClose).
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { locateRecord, venuesForFood } from '../data/atlas/lookup';
import type { AtlasVenue } from '../data/atlas/types';
import { withSuggestions } from '../lib/journal/derived';
import {
  MAX_NOTE_LENGTH,
  MAX_WHERE_TEXT_LENGTH,
  MAX_WITH_LENGTH,
  todayIso,
  type Visit,
  type VisitPatch,
} from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { useNavigation } from '../lib/navigation';
import { closeDialog, openDialog, registerOverlay } from '../lib/overlay';
import type { RecordType } from '../lib/route';
import { formatDateTr } from '../lib/turkish';
import { strings } from '../strings';
import {
  MarkSheetActionsContext,
  MarkSheetStatusContext,
  useMarkSheet,
  type MarkSheetActions,
  type MarkSheetStatus,
} from './markSheetContext';
import {
  isSheetArmed,
  markVenueOnClose,
  sheetView,
  showsVenueBox,
  startVisit,
  withVenueMark,
  type SheetTarget,
  type SheetView,
} from './markSheetLogic';
import { RatingInput } from './Rating';

const BUTTON_BASE =
  'flex min-h-touch w-full items-center justify-center rounded-full px-margin py-2 font-sans text-body font-semibold';
const PRIMARY_BUTTON = `${BUTTON_BASE} bg-accent text-on-accent disabled:opacity-50`;
const OUTLINE_BUTTON = `${BUTTON_BASE} border border-accent bg-transparent text-accent active:bg-paper`;
const TEXT_BUTTON = 'min-h-touch min-w-touch-min font-sans text-body';
const CHIP_BASE =
  'flex min-h-touch-min max-w-full items-center rounded-full border px-3.5 py-1.5 text-left font-sans text-body font-medium wrap-anywhere';
const CHIP_SELECTED = `${CHIP_BASE} border-accent bg-accent text-on-accent`;
const CHIP_IDLE = `${CHIP_BASE} border-ink text-ink active:bg-paper`;
const LABEL = 'font-sans text-label font-semibold tracking-label text-ink-muted';
const LINE_INPUT = 'min-h-touch w-full border-0 border-b border-divider bg-transparent font-sans text-body text-ink';

interface MarkSheetProviderProps {
  children: ReactNode;
  // Testler ve sunucu tarafı çizim için: bu kaydın sayfası açık başlar.
  initialTarget?: SheetTarget;
  // Testler için saat (ms).
  now?: () => number;
}

export function MarkSheetProvider({ children, initialTarget, now = Date.now }: MarkSheetProviderProps) {
  const { journal, addVisit, setVisitVenue, flush } = useJournal();
  const [target, setTarget] = useState<SheetTarget | null>(initialTarget ?? null);
  // Kapanış işleyicisi en son hedefi okur: aynı dokunuşta önce kutu değişip sonra sayfa kapanabilir (silme).
  const latestTarget = useRef(target);
  const show = useCallback((next: SheetTarget | null) => {
    latestTarget.current = next;
    setTarget(next);
  }, []);
  const [closedAt, setClosedAt] = useState<number | null>(null);

  const actions = useMemo<MarkSheetActions>(() => {
    const open = (next: SheetTarget | undefined) => {
      if (next) {
        show(next);
      }
    };
    const inAtlas = (type: RecordType, id: string) => locateRecord(type, id) !== undefined;
    return {
      openRecord: (type, id) => open(inAtlas(type, id) ? { type, id } : undefined),
      openNewVisit: (type, id) => open(inAtlas(type, id) ? startVisit({ addVisit }, type, id) : undefined),
      openVisit: (type, id, index) =>
        open(inAtlas(type, id) ? { type, id, form: { index, isNew: false } } : undefined),
    };
  }, [addVisit, show]);

  const onMarkVenue = useCallback(
    (on: boolean) => {
      if (latestTarget.current) {
        show(withVenueMark(latestTarget.current, on));
      }
    },
    [show],
  );

  // Sayfa nasıl kapanırsa kapansın buraya gelir: istenmişse mekân işaretlenir, bekleyen metin yazılır, geri al
  // süresi başlar.
  const onClosed = useCallback(() => {
    if (latestTarget.current) {
      markVenueOnClose({ journal, setVisitVenue }, latestTarget.current);
    }
    show(null);
    setClosedAt(Date.now());
    void flush();
  }, [journal, setVisitVenue, show, flush]);

  const open = target !== null;
  const status = useMemo<MarkSheetStatus>(() => ({ open, closedAt }), [open, closedAt]);

  return (
    <MarkSheetActionsContext.Provider value={actions}>
      <MarkSheetStatusContext.Provider value={status}>
        {children}
        {target ? <MarkSheet target={target} now={now} onMarkVenue={onMarkVenue} onClosed={onClosed} /> : null}
      </MarkSheetStatusContext.Provider>
    </MarkSheetActionsContext.Provider>
  );
}

interface MarkSheetProps {
  target: SheetTarget;
  now: () => number;
  onMarkVenue: (on: boolean) => void;
  onClosed: () => void;
}

function MarkSheet({ target, now, onMarkVenue, onClosed }: MarkSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [openedAt] = useState(now);
  const isArmed = () => isSheetArmed(openedAt, now());
  const titleId = useId();

  const close = useCallback(() => {
    if (dialogRef.current) {
      closeDialog(dialogRef.current, onClosed);
    }
  }, [onClosed]);

  // Yalnızca bir kez açılır: close defterle birlikte değişir, kapanmakta olan sayfa yeniden açılmasın.
  useLayoutEffect(() => {
    if (dialogRef.current) {
      openDialog(dialogRef.current);
    }
  }, []);

  useLayoutEffect(() => registerOverlay(close), [close]);

  return (
    // Dolgu içteki kaptadır: dialog öğesinin kendisine düşen tıklama yalnızca sayfanın dışından (arka plandan) gelir.
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClosed}
      onClick={(event) => {
        if (event.target === event.currentTarget && isArmed()) {
          close();
        }
      }}
      className="mt-auto max-h-[85vh] w-full max-w-full flex-col overflow-hidden border-t border-divider bg-paper-alt text-ink wrap-break-word backdrop:bg-ink/35 open:flex supports-[height:1dvh]:max-h-[85dvh]"
    >
      <MarkSheetContent
        target={target}
        titleId={titleId}
        isArmed={isArmed}
        onMarkVenue={onMarkVenue}
        onDone={close}
      />
    </dialog>
  );
}

interface MarkSheetContentProps {
  target: SheetTarget;
  titleId: string;
  // İşlem düğmesine dokunuş geçerli mi (çift dokunuş koruması).
  isArmed: () => boolean;
  onMarkVenue: (on: boolean) => void;
  onDone: () => void;
}

// Sayfanın içi; <dialog> olmadan da çizilir (testler).
export function MarkSheetContent({ target, titleId, isArmed, onMarkVenue, onDone }: MarkSheetContentProps) {
  const { journal, setWish } = useJournal();
  const { openNewVisit } = useMarkSheet();
  const { navigate } = useNavigation();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { type, id } = target;
  const located = locateRecord(type, id);
  const view = sheetView(journal, target);
  const formIndex = view.kind === 'form' ? view.index : null;

  // Açılışta ve düğmelerden forma geçince odak başlıktadır: dokunulan düğme kaybolunca odak boşa düşmez, ekran
  // klavyesi de kendiliğinden açılmaz.
  useLayoutEffect(() => {
    titleRef.current?.focus();
  }, [formIndex]);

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
          {strings.mark.lastVisit(formatDateTr(view.date), view.rating, view.count)}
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
  venues: AtlasVenue[];
  // "Mekânı da Gittim olarak işaretle" kutusunun değeri; deftere kapanışta işlenir.
  markVenue: boolean;
  onMarkVenue: (on: boolean) => void;
  onDone: () => void;
}

// Ziyaret formu. Tarih ve puan defterdeki değeri gösterir; metin alanları kendi taslağını tutar (kaydedilen metin
// sondaki boşluktan arınır, yazarken boşluk kaybolmasın) ama her tuşta deftere de gider.
function VisitForm({
  type,
  id,
  index,
  visit,
  isNew,
  venues,
  markVenue,
  onMarkVenue,
  onDone,
}: VisitFormProps) {
  const api = useJournal();
  const baseId = useId();
  const [withDraft, setWithDraft] = useState(visit.with ?? '');
  const [noteDraft, setNoteDraft] = useState(visit.note ?? '');
  // Öneriler form açılırken bir kez hesaplanır: yazılmakta olan metin kendi önerisi olmasın.
  const [suggestions] = useState(() => withSuggestions(api.journal));
  const today = todayIso(new Date());
  const update = (patch: VisitPatch) => api.updateVisit(type, id, index, patch);
  const changeWith = (value: string) => {
    setWithDraft(value);
    update({ with: value });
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
        <input
          id={`${baseId}-date`}
          type="date"
          max={today}
          value={visit.date}
          onChange={(event) => update({ date: event.target.value })}
          className={LINE_INPUT}
        />
      </div>
      <div className="flex flex-col gap-1">
        <p id={`${baseId}-rating`} className={LABEL}>
          {strings.mark.ratingLabel}
        </p>
        <RatingInput rating={visit.rating} labelId={`${baseId}-rating`} onRate={(rating) => update({ rating })} />
      </div>
      <div className="flex flex-col gap-1">
        <label id={`${baseId}-with-label`} htmlFor={`${baseId}-with`} className={LABEL}>
          {strings.mark.withLabel}
        </label>
        {suggestions.length > 0 ? (
          <div role="group" aria-labelledby={`${baseId}-with-label`} className="mt-1 flex flex-wrap gap-2">
            {suggestions.map((value) => (
              <button key={value} type="button" onClick={() => changeWith(value)} className={CHIP_IDLE}>
                {value}
              </button>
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
          className="w-full border border-divider bg-transparent p-3 font-sans text-body text-ink placeholder:text-ink-muted"
        />
      </div>
      <button type="button" onClick={onDone} className={PRIMARY_BUTTON}>
        {strings.mark.done}
      </button>
      {isNew ? null : (
        <DeleteVisit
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
  onMarkVenue,
}: Pick<VisitFormProps, 'id' | 'index' | 'visit' | 'venues' | 'markVenue' | 'onMarkVenue'>) {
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
            <button
              key={venue.id}
              type="button"
              aria-pressed={venue === selected}
              onClick={() => {
                if (venue === selected) {
                  api.updateVisit('lezzet', id, index, { where: null });
                } else {
                  api.setVisitVenue('lezzet', id, index, venue.id, false);
                  onMarkVenue(true);
                  setDraft('');
                }
              }}
              className={venue === selected ? CHIP_SELECTED : CHIP_IDLE}
            >
              {venue.name}
            </button>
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
            onChange={(event) => onMarkVenue(event.target.checked)}
            className="size-5 shrink-0 accent-accent"
          />
          {strings.mark.markVenueToo}
        </label>
      ) : null}
    </div>
  );
}

// "Ziyareti sil": iki adımlı. confirming yalnızca testlerde dışarıdan verilir.
export function DeleteVisit({ onDelete, initialConfirming = false }: { onDelete: () => void; initialConfirming?: boolean }) {
  const [confirming, setConfirming] = useState(initialConfirming);
  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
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
        <button type="button" onClick={onDelete} className={`${TEXT_BUTTON} font-semibold text-accent`}>
          {strings.mark.deleteConfirm}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className={`${TEXT_BUTTON} font-medium text-ink-muted`}
        >
          {strings.mark.deleteCancel}
        </button>
      </div>
    </div>
  );
}
