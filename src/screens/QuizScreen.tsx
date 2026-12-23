import { useLayoutEffect, useMemo, useRef, type ReactNode, type Ref } from 'react';
import { Chip, ChipGroup } from '../components/Chip';
import { JournalNotice } from '../components/JournalNotice';
import { RecordIcon, recordKindName } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { TEXT_BUTTON } from '../components/sheetClasses';
import { useCloseGuard } from '../components/useCloseGuard';
import { useLostFocusRescue } from '../components/useLostFocusRescue';
import { atlasByPlate } from '../data/atlas/index.ts';
import { provinces } from '../data/provinces';
import { visitedProvincePlates } from '../lib/journal/derived';
import type { Journal } from '../lib/journal/model';
import { useReadableJournal } from '../lib/journal/react';
import { useNavigation } from '../lib/navigation';
import { quizBestOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { QUIZ_LENGTH, QUIZ_MIN_PROVINCES, createRound, skipQuestion, type QuizQuestion, type Random } from '../lib/quiz';
import {
  answerQuestion,
  currentAnswer,
  currentQuestion,
  isComplete,
  nextQuestion,
  quizScore,
  skipCurrent,
  startGame,
  type QuizGame,
} from '../lib/quizGame';
import { QUIZ_SCOPES, useQuiz, type QuizScope } from '../lib/quizState';
import { DEFAULT_SECTION } from '../lib/route';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { ProvinceShape } from './quiz/ProvinceShape';

const text = strings.quiz;
const systemNow = () => Date.now();

const BUTTON = 'flex min-h-touch w-full items-center justify-center rounded-full px-margin py-2 text-center font-sans text-body font-semibold';
const PRIMARY = `${BUTTON} bg-accent text-on-accent`;
// Odak gelince düğme, sabit alt gezinmenin arkasında kalmaz.
const ABOVE_BOTTOM_NAV = 'scroll-mb-[calc(var(--spacing-bottom-nav)+var(--spacing-inline)+env(safe-area-inset-bottom))]';
const HEADING = 'font-serif font-semibold text-ink outline-none wrap-anywhere';

const provinceName = (plate: number) => provinces.find((province) => province.plate === plate)?.name ?? String(plate);

interface QuizScreenProps {
  // Rastgele sayının tek kaynağı ve saat; yalnızca testler verir.
  random?: Random;
  now?: () => number;
}

// "Yarışma": giriş, on soru ve bitiş. Tur ekranın dışında, bellekte yaşar (quizState.tsx); adımlar geçmişe giriş
// eklemez, geri tuşu ekrandan çıkar.
export function QuizScreen({ random = Math.random, now = systemNow }: QuizScreenProps) {
  const journal = useReadableJournal();
  return (
    <Screen nav="journal">
      {journal ? (
        <Quiz journal={journal} random={random} now={now} />
      ) : (
        <>
          <ScreenHeader>
            <h1 className={`${HEADING} text-title`}>{text.title}</h1>
          </ScreenHeader>
          <JournalNotice />
        </>
      )}
    </Screen>
  );
}

function Quiz({ journal, random, now }: { journal: Journal; random: Random; now: () => number }) {
  const { restored } = useNavigation();
  const { prefs, recordQuizScore } = usePrefs();
  const { scope, game, setScope, editGame } = useQuiz();
  const source = useAtlas();
  const visited = useMemo(() => visitedProvincePlates(journal, source), [journal, source]);
  const best = quizBestOf(prefs);
  useLostFocusRescue(journal);
  // Her adımda düğmeler yer değiştirir: dokunuşun ikincisi yeni gelen seçeneğe, satıra ya da düğmeye düşmesin.
  const { start: guardTaps } = useCloseGuard(now);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  // Adım değişince dokunulan düğme kaybolur. Yanıttan sonra odak "Sonraki soru"da, yeni soruda ve bitişte başlıktadır.
  // Ekran açılırken odak yerinde kalır; girişe yalnızca "Yeniden oyna" tur kuramayınca verilir.
  const shownGame = useRef(game);
  const replayFailed = useRef(false);
  useLayoutEffect(() => {
    if (shownGame.current === game) {
      return;
    }
    shownGame.current = game;
    if (game && currentAnswer(game) !== undefined) {
      nextRef.current?.focus();
    } else if (game || replayFailed.current) {
      window.scrollTo(0, 0);
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [game]);

  // Biten tur, satırından açılan kayıttan geri dönünce durur; ekran yeniden açılınca giriş gelir.
  useLayoutEffect(() => {
    if (!restored) {
      editGame((current) => (current && !currentQuestion(current) ? null : current));
    }
  }, [restored, editGame]);

  const play = (chosen: QuizScope) => {
    guardTaps();
    // Gidilen iller arada 10'un altına indiyse tur kurulamaz, giriş gelir.
    const round = createRound(atlasByPlate, chosen === 'visited' ? visited : null, random);
    replayFailed.current = !round;
    editGame(() => (round ? startGame(round) : null));
  };

  if (!game) {
    return <Intro scope={scope} onScope={setScope} visitedCount={visited.size} best={best} onStart={play} headingRef={headingRef} />;
  }
  const question = currentQuestion(game);
  if (!question) {
    return <Finish game={game} best={best} onReplay={() => play(scope)} headingRef={headingRef} />;
  }
  const { index } = game;
  return (
    <Question
      game={game}
      question={question}
      onAnswer={(plate) => {
        const after = editGame((current) => current && answerQuestion(current, index, plate, best));
        if (after === game) {
          return;
        }
        guardTaps();
        // Sonuç son yanıtla kesinleşir: bitiş ekranı açılmadan çıkılsa da yazılır.
        if (after && isComplete(after)) {
          void recordQuizScore(quizScore(after));
        }
      }}
      onSkip={() => {
        guardTaps();
        editGame((current) => current && skipCurrent(current, index, (round) => skipQuestion(atlasByPlate, round, index, random)));
      }}
      onNext={() => {
        guardTaps();
        editGame((current) => current && nextQuestion(current, index));
      }}
      headingRef={headingRef}
      nextRef={nextRef}
    />
  );
}

interface IntroProps {
  scope: QuizScope;
  onScope: (scope: QuizScope) => void;
  visitedCount: number;
  best: number | undefined;
  onStart: (scope: QuizScope) => void;
  headingRef: Ref<HTMLHeadingElement>;
}

function Intro({ scope, onScope, visitedCount, best, onStart, headingRef }: IntroProps) {
  const locked = visitedCount < QUIZ_MIN_PROVINCES;
  // Seçimden sonra silinen ziyaretle kapanan çip seçili kalmaz.
  const chosen = locked ? 'all' : scope;
  return (
    <>
      <ScreenHeader>
        <h1 ref={headingRef} tabIndex={-1} className={`${HEADING} text-title`}>
          {text.title}
        </h1>
        <p className="font-sans text-body text-ink">{text.intro}</p>
      </ScreenHeader>
      <div className="flex flex-col gap-5 px-margin pb-margin">
        <div>
          <ChipGroup label={text.scopeLabel}>
            {QUIZ_SCOPES.map((item) => (
              <Chip key={item} selected={item === chosen} disabled={item === 'visited' && locked} onClick={() => onScope(item)}>
                {text.scopes[item]}
              </Chip>
            ))}
          </ChipGroup>
          {locked ? <p className="mt-2 font-sans text-meta text-ink-muted">{text.visitedLocked}</p> : null}
        </div>
        {best === undefined ? null : <p className="font-sans text-body text-ink">{text.best(best)}</p>}
        <button type="button" onClick={() => onStart(chosen)} className={PRIMARY}>
          {text.start}
        </button>
      </div>
    </>
  );
}

// Sorunun altındaki ek bilgi: "Tescilli tatlı", "Kale". İlçe yazmaz, yanıtı söylerdi.
function questionMeta(question: Exclude<QuizQuestion, { type: 'il' }>): string {
  const kindName = recordKindName(question);
  return question.type === 'lezzet' ? text.foodMeta(question.record.category, kindName) : kindName;
}

interface QuestionProps {
  game: QuizGame;
  question: QuizQuestion;
  onAnswer: (plate: number) => void;
  onSkip: () => void;
  onNext: () => void;
  headingRef: Ref<HTMLHeadingElement>;
  nextRef: Ref<HTMLButtonElement>;
}

function Question({ game, question, onAnswer, onSkip, onNext, headingRef, nextRef }: QuestionProps) {
  const answer = currentAnswer(game);
  const answered = answer !== undefined;
  const { plate, options } = question;
  return (
    <>
      <ScreenHeader>
        <LabelLine>{text.progress(game.index + 1, quizScore(game))}</LabelLine>
        {/* Soru ile kaydın adı tek başlıktır: odak gelince ikisi birlikte okunur. */}
        <h1 ref={headingRef} tabIndex={-1} className="flex flex-col gap-1 outline-none">
          <span className="font-sans text-body text-ink-muted">{text.questions[question.type]}</span>
          {question.type === 'il' ? null : <span className={`${HEADING} text-heading`}> {question.record.name}</span>}
        </h1>
        {question.type === 'il' ? (
          <ProvinceShape plate={plate} />
        ) : (
          <p className="font-sans text-body text-ink-muted">{questionMeta(question)}</p>
        )}
      </ScreenHeader>
      <div className="flex flex-col gap-3 px-margin pb-margin">
        {options.map((option) => (
          <Option key={option} name={provinceName(option)} look={optionLook(option, plate, answer)} locked={answered} onClick={() => onAnswer(option)} />
        ))}
        {/* Bölge yanıttan önce de belgededir; okuyucu yalnızca değişen yazıyı duyurur. */}
        <p aria-live="polite" className="sr-only">
          {answered ? text.resultSpoken(answer === plate, provinceName(plate)) : ''}
        </p>
        {answered && question.type !== 'il' ? (
          <p className="font-sans text-body text-ink">{question.type === 'yer' ? question.record.why : question.record.description}</p>
        ) : null}
        {answered ? (
          <button ref={nextRef} type="button" onClick={onNext} className={`${PRIMARY} ${ABOVE_BOTTOM_NAV}`}>
            {game.index === QUIZ_LENGTH - 1 ? text.finish : text.next}
          </button>
        ) : null}
        {!answered && question.type === 'il' ? (
          <button type="button" onClick={onSkip} className={`${TEXT_BUTTON} self-center font-semibold text-ink-muted`}>
            {text.skip}
          </button>
        ) : null}
      </div>
    </>
  );
}

type OptionLook = 'idle' | 'correct' | 'wrong';

function optionLook(option: number, plate: number, answer: number | undefined): OptionLook {
  if (answer === undefined) {
    return 'idle';
  }
  return option === plate ? 'correct' : option === answer ? 'wrong' : 'idle';
}

const OPTION_CLASS: Readonly<Record<OptionLook, string>> = {
  idle: 'border border-ink text-ink',
  correct: 'border border-accent bg-accent text-on-accent',
  wrong: 'border border-dashed border-accent text-ink',
};

const OPTION_TEXT: Readonly<Record<OptionLook, (name: string) => string>> = {
  idle: (name) => name,
  correct: text.correctOption,
  wrong: text.wrongOption,
};

const OPTION_ICON: Readonly<Record<OptionLook, ReactNode>> = {
  idle: null,
  correct: <OptionIcon d="M5 12.5l4.5 4.5L19 7.5" />,
  wrong: <OptionIcon d="M6 6l12 12M18 6L6 18" />,
};

function OptionIcon({ d }: { d: string }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={d} />
    </svg>
  );
}

// Yanıttan sonra düğmeler okunur kalır ama yanıt vermez (aria-disabled); sonuç yazıyla, simgeyle ve renkle ayrılır.
function Option({ name, look, locked, onClick }: { name: string; look: OptionLook; locked: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-disabled={locked ? true : undefined}
      onClick={onClick}
      className={`${BUTTON} gap-2 ${OPTION_CLASS[look]} ${locked ? '' : 'active:bg-paper-alt'}`}
    >
      {OPTION_ICON[look]}
      {OPTION_TEXT[look](name)}
    </button>
  );
}

interface FinishProps {
  game: QuizGame;
  best: number | undefined;
  onReplay: () => void;
  headingRef: Ref<HTMLHeadingElement>;
}

function Finish({ game, best, onReplay, headingRef }: FinishProps) {
  const score = quizScore(game);
  // Tur bittiğinde ayarlar henüz okunmamışsa dosyadaki sonuç daha yüksek çıkabilir.
  const bestLine = game.newBest && best === score ? text.newBest : best === undefined ? null : text.best(best);
  return (
    <>
      <ScreenHeader>
        <h1 ref={headingRef} tabIndex={-1} className={`${HEADING} text-title`}>
          {text.score(score)}
        </h1>
        {bestLine ? <p className="font-sans text-body text-ink">{bestLine}</p> : null}
      </ScreenHeader>
      <section>
        <div className="px-margin pb-3">
          <LabelLine heading>{text.recordsLabel}</LabelLine>
        </div>
        <ul className="border-y border-divider">
          {game.round.questions.map((question) => (
            <AskedRow key={question.plate} question={question} />
          ))}
        </ul>
      </section>
      <div className="px-margin pt-5 pb-margin">
        <button type="button" onClick={onReplay} className={PRIMARY}>
          {text.replay}
        </button>
      </div>
    </>
  );
}

// Sorulan kayıt kendi sayfasına, il biçimi il sayfasına gider.
function AskedRow({ question }: { question: QuizQuestion }) {
  const { plate } = question;
  if (question.type === 'il') {
    return <RecordRow to={{ name: 'province', plate, section: DEFAULT_SECTION }} name={provinceName(plate)} meta={text.shapeMeta} />;
  }
  return (
    <RecordRow
      to={{ name: 'record', plate, type: question.type, id: question.record.id }}
      name={question.record.name}
      icon={<RecordIcon found={question} kindInText />}
      meta={[provinceName(plate), recordKindName(question)].join(strings.separator)}
      markable
      wrapMeta
    />
  );
}
