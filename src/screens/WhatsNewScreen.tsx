import { Screen, ScreenHeader } from '../components/Screen';
import { releases, type ReleaseEntry } from '../data/releases';
import { formatDateTr } from '../lib/turkish';
import { strings } from '../strings';

// "Yenilikler": her sürümün veri tarihi, değişen kayıt sayısı ve kısa notları. Ayarlar'dan açılır; alt gezinmede
// hiçbir sekme etkin değil, üst satırda dişli yok (geri düğmesi Ayarlar'a döner).
export function WhatsNewScreen() {
  return (
    <Screen nav={null}>
      <ScreenHeader settings={false}>
        <h1 className="font-serif text-title font-semibold text-ink">{strings.whatsNew.title}</h1>
      </ScreenHeader>
      <ReleaseList releases={releases} />
    </Screen>
  );
}

// Satırlar verideki sırayla (yeniden eskiye); sırayı parseReleases denetler.
export function ReleaseList({ releases }: { releases: readonly ReleaseEntry[] }) {
  return (
    <ul aria-label={strings.whatsNew.listLabel} className="flex flex-col px-margin pb-margin">
      {releases.map(({ version, dataDate, added, updated, notes }) => (
        <li key={version} className="flex flex-col gap-1 border-b border-divider py-4 first:pt-0 last:border-b-0">
          <p className="font-sans text-meta font-semibold text-ink">
            {strings.whatsNew.releaseLine(version, formatDateTr(dataDate), added, updated)}
          </p>
          {notes.map((note) => (
            <p key={note} className="font-sans text-body text-ink">
              {note}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}
