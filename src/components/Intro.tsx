// Tanıtım: atlası ilk kez açana üç adımda neyin nerede olduğunu gösteren tam ekran kip sayfası. Sağlayıcı sayfayı
// uygulamada tek yerde çizer; kendiliğinden açılmasına introLogic.ts karar verir, ekranlar useIntro()
// (introContext.ts) ile açar.
import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useJournal } from '../lib/journal/react';
import { closeDialog, focusMain, isOverlayOpen, openDialog, registerOverlay } from '../lib/overlay';
import { usePrefs } from '../lib/prefs/react';
import { strings } from '../strings';
import { EmptyArt, type ArtName } from './EmptyArt';
import { IntroContext, type IntroApi } from './introContext';
import { shouldShowIntro } from './introLogic';
import { useCloseGuard } from './useCloseGuard';
import { useTapGuard } from './useTapGuard';

// Adımların çizimleri, strings.intro.steps ile aynı sırada.
const STEP_ART: readonly ArtName[] = ['map', 'mark', 'backup'];
const LAST_STEP = strings.intro.steps.length - 1;

const TEXT_BUTTON = 'min-h-touch min-w-touch-min font-sans text-body font-semibold text-accent';
const PRIMARY_BUTTON =
  'flex min-h-touch items-center justify-center rounded-full bg-accent px-margin py-2 font-sans text-body font-semibold text-on-accent';

// Tanıtımın nasıl açıldığı; yalnızca kendiliğinden açılan, kapanınca "görüldü" diye kaydedilir.
type Opening = 'auto' | 'manual';

interface IntroProviderProps {
  children: ReactNode;
  // Testler için saat (ms).
  now?: () => number;
}

export function IntroProvider({ children, now = Date.now }: IntroProviderProps) {
  const { status, notice, journal } = useJournal();
  const { prefs, markIntroSeen } = usePrefs();
  const [opening, setOpening] = useState<Opening | null>(null);
  // Yeniden açılışta iptal gerekmez: tanıtımın düğmeleri zaten açılıştan sonra aynı süre bekler.
  const { start: onClosing } = useCloseGuard(now);

  // Karar açılışta, ayarlar ve defter okununca bir kez verilir: oturum içinde defterini boşaltan kullanıcının önüne
  // tanıtım çıkmaz, kapanan tanıtım yeniden açılmaz. Ayarlar geç okunduysa ve o sırada bir sayfa (işaret sayfası)
  // açıksa tanıtım onun üstüne çıkmaz ve o oturumda kendiliğinden açılmaz. Görüldü sayılmaz: defter boş kaldıysa
  // sonraki açılışta çıkar; her zaman Ayarlar'daki "Tanıtımı göster"le açılabilir.
  const [decided, setDecided] = useState(false);
  if (!decided && prefs !== null && status === 'ready') {
    setDecided(true);
    if (opening === null && !isOverlayOpen() && shouldShowIntro(prefs, { status, notice, journal })) {
      setOpening('auto');
    }
  }

  const api = useMemo<IntroApi>(() => ({ open: () => setOpening((current) => current ?? 'manual') }), []);

  const onClosed = useCallback(() => {
    if (opening === 'auto') {
      void markIntroSeen();
    }
    setOpening(null);
    onClosing();
  }, [opening, markIntroSeen, onClosing]);

  return (
    <IntroContext.Provider value={api}>
      {children}
      {opening ? <Intro now={now} onClosing={onClosing} onClosed={onClosed} /> : null}
    </IntroContext.Provider>
  );
}

interface IntroProps {
  now: () => number;
  // Kapatma istendi; "close" olayı ve onClosed bundan hemen sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

function Intro({ now, onClosing, onClosed }: IntroProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const counterId = useId();
  const [step, setStep] = useState(0);
  // Çift dokunuşun ikincisi adım atlatmasın, son adımı okunmadan kapatmasın.
  const isArmed = useTapGuard(String(step), now, true);
  const { title, body } = strings.intro.steps[step];
  const isLast = step === LAST_STEP;

  // "Atla", "Başla", geri tuşu ve Esc hep buraya gelir. Odağı tarayıcı açan öğeye döndürür; ana bölge onun yerine geçer.
  const finish = useCallback(() => {
    focusMain();
    onClosed();
  }, [onClosed]);

  const close = useCallback(() => {
    if (dialogRef.current) {
      onClosing();
      closeDialog(dialogRef.current, finish);
    }
  }, [finish, onClosing]);

  useLayoutEffect(() => {
    if (dialogRef.current) {
      openDialog(dialogRef.current);
    }
  }, []);

  // Açılışta (sayfa açıldıktan sonra: showModal() ilk düğmeyi seçer) ve adım değişince odak başlıktadır.
  useLayoutEffect(() => {
    titleRef.current?.focus();
  }, [step]);

  useLayoutEffect(() => registerOverlay(close), [close]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={finish}
      className="h-full max-h-full w-full max-w-full flex-col bg-paper pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-ink wrap-break-word open:flex"
    >
      {/* key: her adım yeni içeriktir; kaydırma başa döner, başlık yeniden okunur. */}
      <div key={step} className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-margin py-5">
        <div className="my-auto">
          <EmptyArt name={STEP_ART[step]} />
          <h2
            ref={titleRef}
            id={titleId}
            tabIndex={-1}
            aria-describedby={counterId}
            className="mt-5 font-serif text-heading font-semibold text-ink outline-none"
          >
            {title}
          </h2>
          <p className="mt-3 font-sans text-body text-ink">{body}</p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-inline px-margin py-5">
        <button
          type="button"
          onClick={() => {
            if (isArmed()) {
              close();
            }
          }}
          className={TEXT_BUTTON}
        >
          {strings.intro.skip}
        </button>
        <p className="font-sans text-meta tabular-nums text-ink-muted">
          <span aria-hidden="true">{strings.intro.counter(step + 1)}</span>
          <span id={counterId} className="sr-only">
            {strings.intro.counterSpoken(step + 1)}
          </span>
        </p>
        <button
          type="button"
          onClick={() => {
            if (!isArmed()) {
              return;
            }
            if (isLast) {
              close();
            } else {
              setStep(step + 1);
            }
          }}
          className={PRIMARY_BUTTON}
        >
          {isLast ? strings.intro.start : strings.intro.next}
        </button>
      </div>
    </dialog>
  );
}
