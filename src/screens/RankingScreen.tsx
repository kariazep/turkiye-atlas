import { memo, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type Ref } from 'react';
import { ConfirmDelete } from '../components/ConfirmDelete';
import { JournalNotice } from '../components/JournalNotice';
import { TEXT_BUTTON } from '../components/sheetClasses';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { useAppCloseGuard } from '../components/useCloseGuard';
import { useLostFocusRescue } from '../components/useLostFocusRescue';
import { useTapGuard } from '../components/useTapGuard';
import { isOwnRecord } from '../data/atlas/lookup';
import { provinces } from '../data/provinces';
import type { VisitedRecord } from '../lib/journal/derived';
import { ownList } from '../lib/journal/lists';
import type { Journal } from '../lib/journal/model';
import { askAgain, currentQuestion, kindScope, listScope, rankingKeys, rankingOf, type Question } from '../lib/journal/rankedScopes';
import { answerPlacement, upperKey, withoutKey, type RankingAnswer } from '../lib/journal/ranking';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
import { Link, useNavigation } from '../lib/navigation';
import { LISTS_ROUTE, type RankingKind, type Route } from '../lib/route';
import { formatDateTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { MissingList, Untitled } from './ListScreen';
import { rankingTitle, withOwnMeta } from './recordText';

const text = strings.ranking;
const now = () => Date.now();
const TOP_COUNT = 10;
const OUTLINE_BUTTON =
  'flex min-h-touch w-full items-center justify-center rounded-full border border-accent bg-transparent px-margin py-2 font-sans text-body font-semibold text-accent active:bg-paper-alt';

// Bir türün sıralaması. Kapsam değişince ekran yeniden kurulur (App, key).
export function RankingScreen({ kind }: { kind: RankingKind }) {
  const journal = useReadableJournal();
  const title = rankingTitle(kind);
  return journal ? (
    <RankingPage journal={journal} scope={kindScope(kind)} title={title} upTo={LISTS_ROUTE} />
  ) : (
    <Untitled title={title}>
      <JournalNotice />
    </Untitled>
  );
}

// Kendi listenin sıralaması.
export function ListRankingScreen({ id }: { id: string }) {
  const journal = useReadableJournal();
  if (!journal) {
    return (
      <Untitled title={strings.lists.unnamed}>
        <JournalNotice />
      </Untitled>
    );
  }
  const list = ownList(journal, id);
  return list ? (
    <RankingPage journal={journal} scope={listScope(id)} title={list.name} upTo={{ name: 'list', id }} />
  ) : (
    <MissingList />
  );
}

interface RankingPageProps {
  journal: Journal;
  scope: string;
  title: string;
  // Sıralama silinince açılan ekran.
  upTo: Route;
}

// Soru ya da sonuç. Yerleşen kayıt hemen deftere yazılır; yarıdaki kaydın yanıtları yalnızca bu ekrandadır.
function RankingPage({ journal, scope, title, upTo }: RankingPageProps) {
  const source = useAtlas();
  const { setRanking, deleteRanking } = useJournal();
  const editable = useEditableJournal();
  const { backTo } = useNavigation();
  // Silme onayının ikinci dokunuşu açılan ekrana düşmesin; bu ekranın koruması onunla sökülür.
  const guardNextScreen = useAppCloseGuard();
  const ranking = useMemo(() => rankingOf(journal, scope, source), [journal, scope, source]);
  const { candidates, ranked, obstacle } = ranking;
  // Başlanmamış sıralama soruyla, başlanmış olan sonucuyla açılır.
  const [asking, setAsking] = useState(ranked.length === 0);
  const [pending, setPending] = useState<Question | null>(null);
  // Sıralama silindi, üst ekran açılıyor (geri gidiş eşzamansızdır): arada soru başlamasın.
  const [leaving, setLeaving] = useState(false);
  const question = useMemo(
    () => (asking && editable && !leaving ? currentQuestion(ranking, pending) : null),
    [asking, editable, leaving, ranking, pending],
  );
  const step = question ? `${question.key} ${question.opponent} ${question.question}` : 'result';

  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);
  // Dokunulan düğme değişti ya da kayboldu: odak yeni sorunun (ya da sonucun) başlığına geçer.
  useLayoutEffect(() => {
    if (shownStep.current !== step) {
      shownStep.current = step;
      headingRef.current?.focus();
    }
  }, [step]);
  useLostFocusRescue(journal);

  // Çift dokunuşun ikincisi sonraki soruya yanıt sayılmasın, yerine gelen düğmeye ya da bağlantıya düşmesin.
  const isArmed = useTapGuard(step, now, true);
  const dropDoubleTap = (event: MouseEvent) => {
    if (event.detail !== 0 && !isArmed()) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const write = (order: readonly string[]) => setRanking(scope, rankingKeys(journal, scope, order, source));
  const answer = (asked: Question, reply: RankingAnswer) => {
    const next = answerPlacement(asked, reply);
    if (!next.done) {
      setPending(next);
      return;
    }
    setPending(null);
    setAsking(next.ranked.length < candidates.length);
    write(next.ranked);
  };
  const ask = (key: string) => {
    setPending(askAgain(ranking, key));
    setAsking(true);
    write(withoutKey(ranked.map((record) => record.key), key));
  };
  const pause = () => {
    setPending(null);
    setAsking(false);
  };
  const remove = () => {
    guardNextScreen();
    setLeaving(true);
    deleteRanking(scope);
    backTo(upTo);
  };

  const labelId = 'ranking-step';
  const waiting = candidates.length - ranked.length;
  const canAsk = editable && obstacle === null;
  return (
    <Screen nav="journal">
      <ScreenHeader>
        {question ? (
          <div id={labelId}>
            <LabelLine>{text.questionLabel(title, question.question, question.maxQuestions)}</LabelLine>
          </div>
        ) : null}
        <h1
          ref={headingRef}
          tabIndex={-1}
          aria-describedby={question ? labelId : undefined}
          className="font-serif text-heading font-semibold text-ink outline-none wrap-anywhere"
        >
          {question ? text.question : title}
        </h1>
      </ScreenHeader>
      {editable ? null : <JournalNotice />}
      {leaving ? null : (
        <div onClickCapture={dropDoubleTap} className="flex flex-col gap-5 pb-margin">
          {question ? (
            <QuestionView question={question} candidates={candidates} onAnswer={(reply) => answer(question, reply)} onPause={pause} />
          ) : (
            <>
              {obstacle ? <p className="px-margin font-sans text-body text-ink-muted">{text.obstacles[obstacle]}</p> : null}
              {ranked.length > 0 ? <RankedList ranked={ranked} onAskAgain={canAsk && ranked.length > 1 ? ask : undefined} /> : null}
              {obstacle === null && waiting > 0 ? (
                <div className="flex flex-col gap-3 px-margin">
                  <p className="font-sans text-body text-ink-muted">{text.waiting(waiting)}</p>
                  {canAsk ? (
                    <button type="button" onClick={() => setAsking(true)} className={OUTLINE_BUTTON}>
                      {text.resume}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {editable && ranked.length > 0 ? (
                <div className="px-margin">
                  <ConfirmDelete label={text.delete} warning={text.deleteWarning} onDelete={remove} />
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </Screen>
  );
}

const provinceName = ({ plate }: VisitedRecord) => provinces[plate - 1].name;
const dateOf = ({ latest: { date } }: VisitedRecord) => (date === undefined ? strings.mark.unknownDate : formatDateTr(date));
const metaOf = (found: VisitedRecord) => withOwnMeta(found.record, text.recordMeta(provinceName(found), found.rating, dateOf(found)));

interface QuestionViewProps {
  question: Question;
  candidates: readonly VisitedRecord[];
  onAnswer: (answer: RankingAnswer) => void;
  onPause: () => void;
}

function QuestionView({ question: { key, opponent, ranked }, candidates, onAnswer, onPause }: QuestionViewProps) {
  const byKey = useMemo(() => new Map(candidates.map((found) => [found.key, found])), [candidates]);
  const order = useMemo(() => ranked.flatMap((item) => byKey.get(item) ?? []), [ranked, byKey]);
  // Yeni kayıt hep üstte durmaz: yeri yanıtı yönlendirmesin.
  const options = upperKey(key, opponent) === key ? [key, opponent] : [opponent, key];
  return (
    <>
      <div className="flex flex-col gap-3 px-margin">
        {/* İki satır aynı boydadır: adı uzun olan ötekinden büyük görünmesin. */}
        <div className="grid auto-rows-fr gap-3">
          {options.flatMap((option) => {
            const found = byKey.get(option);
            return found ? [<Option key={option} found={found} onPick={() => onAnswer(option === key ? 'new' : 'old')} />] : [];
          })}
        </div>
        <button type="button" onClick={() => onAnswer('equal')} className={OUTLINE_BUTTON}>
          {text.equal}
        </button>
        <button type="button" onClick={onPause} className={`${TEXT_BUTTON} self-start text-left font-semibold text-accent`}>
          {text.later}
        </button>
      </div>
      <CurrentOrder order={order} />
    </>
  );
}

// İki seçeneğin çizimi aynıdır; hiçbiri öne çıkarılmaz.
function Option({ found, onPick }: { found: VisitedRecord; onPick: () => void }) {
  const { record, rating } = found;
  return (
    <button
      type="button"
      aria-label={text.recordSpoken(record.name, provinceName(found), rating, dateOf(found), isOwnRecord(record))}
      onClick={onPick}
      className="flex min-h-touch w-full flex-col items-center justify-center gap-1 border border-accent px-margin py-5 text-center active:bg-paper-alt"
    >
      <span className="max-w-full font-serif text-item font-semibold text-ink wrap-anywhere">{record.name}</span>
      <span className="font-sans text-meta text-ink-muted">{metaOf(found)}</span>
    </button>
  );
}

const NUMBER = 'min-w-7 shrink-0 font-sans font-semibold text-accent tabular-nums';

// Yanıtlar arasında değişmez; uzun sıra her soruda yeniden çizilmesin.
const CurrentOrder = memo(function CurrentOrder({ order }: { order: readonly VisitedRecord[] }) {
  return (
    <section className="flex flex-col gap-2 px-margin">
      <LabelLine heading>{text.currentLabel}</LabelLine>
      <ol className="flex flex-col gap-2 font-sans text-body text-ink">
        {order.map(({ key, record: { name } }, index) => (
          <li key={key} className="flex">
            <span className={NUMBER}>{index + 1}.</span>
            <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
          </li>
        ))}
      </ol>
    </section>
  );
});

interface RankedListProps {
  ranked: readonly VisitedRecord[];
  // Verilmezse "Yerini yeniden sor" çizilmez.
  onAskAgain?: (key: string) => void;
}

function RankedList({ ranked, onAskAgain }: RankedListProps) {
  const [showAll, setShowAll] = useState(false);
  const addedRowRef = useRef<HTMLAnchorElement>(null);
  // "Hepsini göster" kaybolur: odak eklenen ilk satıra geçer.
  useLayoutEffect(() => {
    if (showAll) {
      addedRowRef.current?.focus({ preventScroll: true });
    }
  }, [showAll]);
  const isLong = ranked.length > TOP_COUNT;
  const shown = showAll ? ranked : ranked.slice(0, TOP_COUNT);
  return (
    <section className="flex flex-col gap-3">
      <div className="px-margin">
        <LabelLine heading>{showAll && isLong ? text.currentLabel : text.topLabel}</LabelLine>
      </div>
      <ol className="border-y border-divider">
        {shown.map((found, index) => (
          <RankedRow
            key={found.key}
            found={found}
            place={index + 1}
            onAskAgain={onAskAgain && (() => onAskAgain(found.key))}
            linkRef={index === TOP_COUNT ? addedRowRef : undefined}
          />
        ))}
      </ol>
      {isLong && !showAll ? (
        <button type="button" onClick={() => setShowAll(true)} className={`${TEXT_BUTTON} mx-margin self-start text-left font-semibold text-accent`}>
          {text.showAll}
        </button>
      ) : null}
    </section>
  );
}

interface RankedRowProps {
  found: VisitedRecord;
  place: number;
  onAskAgain?: () => void;
  linkRef?: Ref<HTMLAnchorElement>;
}

function RankedRow({ found, place, onAskAgain, linkRef }: RankedRowProps) {
  const { type, plate, record } = found;
  return (
    // Düğme varken satırın bağlantısından ve sonraki satırdan ayrı durur: yanlış dokunuş kaydı sıradan çıkarırdı.
    <li className={`flex flex-col border-b border-divider px-margin last:border-b-0 ${onAskAgain ? 'gap-inline pb-inline' : ''}`}>
      <Link to={{ name: 'record', plate, type, id: record.id }} ref={linkRef} className="flex min-h-touch py-3 active:bg-paper-alt">
        <span className={`${NUMBER} pt-0.5 text-body`}>{place}.</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-serif text-item font-semibold text-ink wrap-anywhere">{record.name}</span>
          <span className="font-sans text-meta text-ink-muted">{metaOf(found)}</span>
        </span>
      </Link>
      {onAskAgain ? (
        <button
          type="button"
          aria-label={text.askAgainSpoken(record.name)}
          onClick={onAskAgain}
          className="ml-7 min-h-touch-min min-w-touch-min self-start text-left font-sans text-meta font-semibold text-accent"
        >
          {text.askAgain}
        </button>
      ) : null}
    </li>
  );
}
