import { JournalNotice } from '../components/JournalNotice';
import { Screen, ScreenHeader } from '../components/Screen';
import { useReadableJournal } from '../lib/journal/react';
import { routeOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { strings } from '../strings';
import { ExportTitle } from './export/ExportTitle';
import { ImportSection } from './export/ImportSection';
import { PointsSection } from './export/PointsSection';
import { TableSection } from './export/TableSection';

// "Dışa ve içe aktar": defterin tablosu ve harita noktaları, sonunda dosyadan yer alma. Defteri yalnızca okur; içe almada
// ekleme kendi ekranındadır (ImportScreen). Anahtarların durumu ekranla birlikte unutulur.
// Defter önceki kopyadan açıldıysa dosya eksik olabilir: bildirim görünür. set: adresteki küme (export/setIds.ts).
export function ExportScreen({ set }: { set?: string }) {
  const journal = useReadableJournal();
  const { prefs } = usePrefs();
  return (
    <Screen nav={null}>
      <ScreenHeader>
        <ExportTitle />
      </ScreenHeader>
      <JournalNotice />
      {/* Ayarlar okunmadan Rotam bilinmez; o arada başka küme seçili görünmesin. */}
      {journal && prefs ? (
        <>
          <p className="px-margin pb-6 font-sans text-body text-ink">{strings.exports.notBackup}</p>
          <TableSection journal={journal} />
          <PointsSection journal={journal} itinerary={routeOf(prefs).stops} wanted={set} />
          <ImportSection journal={journal} itinerary={routeOf(prefs).stops} />
        </>
      ) : null}
    </Screen>
  );
}
