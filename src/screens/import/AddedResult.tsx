import { useMemo, type Ref } from 'react';
import { useAppCloseGuard } from '../../components/useCloseGuard';
import { untouchedOwn } from '../../lib/import/undo';
import { useImport, type AddedPoint } from '../../lib/importState';
import { OWN_PLACES_LIST } from '../../lib/journal/lists';
import type { Journal } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { Link } from '../../lib/navigation';
import { useOwnDrafts } from '../../lib/ownDrafts';
import { routeOf } from '../../lib/prefs/prefs';
import { usePrefs } from '../../lib/prefs/react';
import { strings } from '../../strings';
import { OUTLINE_BUTTON, PRIMARY_BUTTON } from '../itinerary/buttonClasses';

const text = strings.importPlaces;

interface AddedResultProps {
  journal: Journal;
  added: readonly AddedPoint[];
  headingRef: Ref<HTMLHeadingElement>;
}

// Eklemenin sonucu, listenin yerinde. Geri alma yalnızca eklendiğinden beri dokunulmamış yerleri siler; silinecek yer
// kalmadıysa düğmesi yoktur.
export function AddedResult({ journal, added, headingRef }: AddedResultProps) {
  const { deleteOwnMany } = useJournal();
  const { prefs } = usePrefs();
  const { selected, getState, change } = useImport();
  const { drafts, discard } = useOwnDrafts();
  const guardNextScreen = useAppCloseGuard();
  const { removable, used } = useMemo(() => untouchedOwn(added, journal, routeOf(prefs).stops), [added, journal, prefs]);

  const undo = () => {
    if (getState().added !== added) {
      return;
    }
    guardNextScreen();
    // Silinen yerin yarım kalmış düzenlemesi de gider.
    removable.filter((key) => Object.hasOwn(drafts, key)).forEach(discard);
    deleteOwnMany(removable);
    // Kalanlar defterdedir: seçili dönselerdi yeniden eklemek onları ikinci kez yazardı.
    const kept = new Set(added.filter(({ key }) => used.includes(key)).map(({ index }) => index));
    change({
      selected: new Set([...selected].filter((index) => !kept.has(index))),
      added: null,
      undone: { removed: removable.length, kept: used.length },
    });
  };

  return (
    <section className="flex flex-col gap-3 px-margin pb-margin">
      <h2 ref={headingRef} tabIndex={-1} className="pb-1 font-serif text-heading font-semibold text-ink outline-none">
        {text.added(added.length)}
      </h2>
      <Link to={{ name: 'list', id: OWN_PLACES_LIST }} className={PRIMARY_BUTTON}>
        {text.openOwn}
      </Link>
      {/* Ayarlar okunmadan Rotam'ın durakları bilinmez. */}
      {prefs && removable.length > 0 ? (
        <button type="button" onClick={undo} className={OUTLINE_BUTTON}>
          {text.undo(removable.length)}
        </button>
      ) : null}
    </section>
  );
}
