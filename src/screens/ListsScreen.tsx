import { useCallback, useMemo, useRef, useState } from 'react';
import { JournalNotice } from '../components/JournalNotice';
import { ListForm } from '../components/ListForm';
import { ListSwatch } from '../components/ListSwatch';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { useCloseGuard } from '../components/useCloseGuard';
import { provinces } from '../data/provinces';
import { AGAIN_LIST, OWN_PLACES_LIST, listRecords, ownLists, summarizeList, type ListSummary } from '../lib/journal/lists';
import type { AtlasSource } from '../lib/journal/derived';
import { MAX_LISTS, type Journal } from '../lib/journal/model';
import { isListRanked, kindRankings, rankingChoices } from '../lib/journal/rankedScopes';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
import { useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import type { Route } from '../lib/route';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { RankingSheet } from './lists/RankingSheet';
import { rankingTitle } from './recordText';

const text = strings.lists;
const now = () => Date.now();

// "Listelerim": kendi listelerin, "Yeni liste", hazır listeler ve türlerin sıralamaları.
export function ListsScreen() {
  const source = useAtlas();
  const journal = useReadableJournal();
  const { createList } = useJournal();
  const editable = useEditableJournal();
  const lists = useMemo(() => (journal ? ownLists(journal) : []), [journal]);
  const [formOpen, setFormOpen] = useState(false);
  const { start: onFormClosing } = useCloseGuard(now);
  const onFormClosed = useCallback(() => setFormOpen(false), []);
  return (
    <Screen nav="journal">
      <ScreenHeader>
        {lists.length > 0 ? <LabelLine>{text.countLabel(lists.length)}</LabelLine> : null}
        <h1 className="font-serif text-title font-semibold text-ink">{text.title}</h1>
      </ScreenHeader>
      {/* Değiştiren düğmeler yoksa nedeni yazar. */}
      {editable ? null : <JournalNotice />}
      {journal ? (
        <>
          {lists.length > 0 ? (
            <ul aria-label={text.title} className="border-y border-divider">
              {lists.map(({ id, name, color }) => (
                <RecordRow
                  key={id}
                  to={{ name: 'list', id }}
                  name={name}
                  icon={<ListSwatch color={color} />}
                  meta={ownMeta(summaryOf(journal, id, source), isListRanked(journal, id, source))}
                  arrow
                  wrapMeta
                />
              ))}
            </ul>
          ) : (
            <p className="px-margin font-sans text-body text-ink-muted">{editable ? text.empty : text.emptyReadOnly}</p>
          )}
          {editable ? (
            <div className="px-margin pt-4">
              {lists.length >= MAX_LISTS ? (
                <p className="font-sans text-body text-ink-muted">{text.limit(MAX_LISTS)}</p>
              ) : (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setFormOpen(true)}
                  className="flex min-h-touch w-full items-center justify-center rounded-full bg-accent px-margin py-2 font-sans text-body font-semibold text-on-accent"
                >
                  {text.create}
                </button>
              )}
            </div>
          ) : null}
          <section className="pt-6 pb-margin">
            <div className="px-margin pb-3">
              <LabelLine heading>{text.readyLabel}</LabelLine>
            </div>
            <ul aria-label={text.readyListLabel} className="border-y border-divider">
              <RecordRow
                to={{ name: 'list', id: AGAIN_LIST }}
                name={text.again}
                icon={<ListSwatch color={null} />}
                meta={againMeta(summaryOf(journal, AGAIN_LIST, source))}
                arrow
                wrapMeta
              />
              <RecordRow
                to={{ name: 'list', id: OWN_PLACES_LIST }}
                name={text.ownPlaces}
                icon={<ListSwatch color={null} />}
                meta={ownPlacesMeta(summaryOf(journal, OWN_PLACES_LIST, source))}
                arrow
                wrapMeta
              />
            </ul>
          </section>
          <Rankings journal={journal} source={source} />
        </>
      ) : null}
      {formOpen ? <ListForm onSave={createList} onClosing={onFormClosing} onClosed={onFormClosed} /> : null}
    </Screen>
  );
}

const summaryOf = (journal: Journal, id: string, source: AtlasSource) => summarizeList(journal, listRecords(journal, id, source) ?? []);

function ownMeta({ count, plates }: ListSummary, ranked: boolean): string {
  if (count === 0) {
    return text.noRecords;
  }
  const summary = text.summary(count, plates.length, provinces[plates[0] - 1].name);
  return ranked ? text.rankedSummary(summary) : summary;
}

const ownPlacesMeta = ({ count }: ListSummary) => (count === 0 ? text.noRecords : text.ownPlacesSummary(count));

const againMeta = ({ count }: ListSummary) => (count === 0 ? text.noRecords : text.againSummary(count));

// "SIRALAMALARIN": türlerin sıralamaları ve "Yeni sıralama". Listenin sıralaması kendi satırında yazar.
function Rankings({ journal, source }: { journal: Journal; source: AtlasSource }) {
  const editable = useEditableJournal();
  const { navigate } = useNavigation();
  const rankings = useMemo(() => kindRankings(journal, source), [journal, source]);
  const [open, setOpen] = useState(false);
  const picked = useRef<Route | null>(null);
  const { start: onClosing } = useCloseGuard(now);
  // Aynı anda tek sayfa açıktır: seçilen sıralama seçim sayfası kapandıktan sonra açılır.
  const onClosed = useCallback(() => {
    setOpen(false);
    if (picked.current) {
      navigate(picked.current);
    }
  }, [navigate]);
  if (rankings.length === 0 && !editable) {
    return null;
  }
  return (
    <section className="flex flex-col gap-3 pb-margin">
      <div className="px-margin">
        <LabelLine heading>{strings.ranking.sectionLabel}</LabelLine>
      </div>
      {rankings.length > 0 ? (
        <ul aria-label={strings.ranking.listLabel} className="border-y border-divider">
          {rankings.map(({ kind, count, ranked }) => (
            <RecordRow
              key={`${kind.kind}/${kind.sub}`}
              to={{ name: 'ranking', ...kind }}
              name={rankingTitle(kind)}
              meta={strings.ranking.progress(count, ranked)}
              arrow
              wrapMeta
            />
          ))}
        </ul>
      ) : null}
      {editable ? (
        <div className="px-margin">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              picked.current = null;
              setOpen(true);
            }}
            className="flex min-h-touch w-full items-center justify-center rounded-full border border-accent bg-transparent px-margin py-2 font-sans text-body font-semibold text-accent active:bg-paper-alt"
          >
            {strings.ranking.create}
          </button>
        </div>
      ) : null}
      {open ? (
        <RankingSheet
          choices={rankingChoices(journal, source)}
          onPick={(route) => {
            picked.current = route;
            closeOpenOverlay();
          }}
          onClosing={onClosing}
          onClosed={onClosed}
        />
      ) : null}
    </section>
  );
}
