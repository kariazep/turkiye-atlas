import { useLayoutEffect, useRef } from 'react';
import { JournalNotice } from '../components/JournalNotice';
import { Screen, ScreenHeader } from '../components/Screen';
import { useImport } from '../lib/importState';
import { useEditableJournal, useReadableJournal } from '../lib/journal/react';
import { Link } from '../lib/navigation';
import { EXPORT_ROUTE } from '../lib/route';
import { toUpperTr } from '../lib/turkish';
import { strings } from '../strings';
import { AddedResult } from './import/AddedResult';
import { ImportTitle } from './import/ImportTitle';
import { PointList } from './import/PointList';

const text = strings.importPlaces;

// "Yer ekle": seçilen dosyadaki noktalar, ekledikten sonra aynı adreste sonucu. Durum ekranın dışındadır (importState.tsx):
// başka ekrana gidip dönünce yerindedir. Dosya, dışa aktarma ekranında seçilir.
export function ImportScreen() {
  const journal = useReadableJournal();
  const editable = useEditableJournal();
  const { file, added, undone } = useImport();
  const isOpen = journal !== null && editable;

  // Dokunulan düğme kaybolur: ekleyince odak sonucun, geri alınca listenin başlığına geçer.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const isResult = added !== null;
  const wasResult = useRef(isResult);
  useLayoutEffect(() => {
    if (wasResult.current !== isResult) {
      wasResult.current = isResult;
      (isResult ? resultRef : titleRef).current?.focus();
    }
  }, [isResult]);

  return (
    <Screen nav={null}>
      <ScreenHeader>
        <ImportTitle ref={titleRef} label={isOpen && file ? text.fileLabel(toUpperTr(file.name), file.points.length) : undefined} />
      </ScreenHeader>
      {editable ? null : <JournalNotice />}
      {isOpen && file ? (
        <>
          <p role="status" className={`px-margin font-sans text-body text-ink ${undone ? 'pb-4' : ''}`.trim()}>
            {undone ? text.undone(undone.removed, undone.kept) : ''}
          </p>
          {added ? <AddedResult journal={journal} added={added} headingRef={resultRef} /> : <PointList journal={journal} file={file} />}
        </>
      ) : null}
      {isOpen && !file ? (
        <div className="px-margin">
          <p className="font-sans text-body text-ink-muted">{text.noFile}</p>
          <Link to={EXPORT_ROUTE} className="mt-2 inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
            {strings.exports.title}
          </Link>
        </div>
      ) : null}
    </Screen>
  );
}
