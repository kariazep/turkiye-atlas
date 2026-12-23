import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Picker } from '../../components/Picker';
import { Switch } from '../../components/Switch';
import { gpxText } from '../../lib/export/gpx';
import { chooseSet, pointSets, pointsSummary, selectPoints, type PointSet } from '../../lib/export/pointSets';
import type { Journal } from '../../lib/journal/model';
import { useNavigation } from '../../lib/navigation';
import { shareFileName, slug } from '../../lib/share/fileName';
import type { ShareFile } from '../../lib/share/shareFile';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { ShareButton } from './ShareButton';

const { pointsSection: text } = strings.exports;
// Üste kaydırılan başlık durum çubuğunun altında, bölümün kendi üst boşluğuyla durur.
const BELOW_STATUS_BAR = 'scroll-mt-[calc(var(--spacing-margin)+env(safe-area-inset-top))]';

interface PointsSectionProps {
  journal: Journal;
  // Rotam'ın durakları.
  itinerary: readonly string[];
  // Adresteki küme.
  wanted: string | undefined;
}

// "HARİTA NOKTALARI (GPX)": seçilen kümenin noktaları. Seçim adrestedir: listeden seçmek geçerli girişi değiştirir, geri
// tuşu kümeleri gezmeden ekranın açıldığı yere döner.
export function PointsSection({ journal, itinerary, wanted }: PointsSectionProps) {
  const { navigate, restored } = useNavigation();
  const sets = useMemo(() => pointSets(journal, itinerary), [journal, itinerary]);
  const set = chooseSet(sets, wanted);
  // Bir kümeyle açıldıysa odak bölümdedir ve başlık ekranın üstüne kayar: yalnızca odaklanınca, altta zaten görünen başlık
  // yerinde kalır, bölümün düğmesi alt gezinmenin arkasına düşerdi. Etki (useEffect) gezinmenin başa kaydırmasından
  // (useLayoutEffect) sonra çalışır. Geri gelindiyse kaydırma yeri korunur.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [takesFocus] = useState(() => wanted !== undefined && !restored);
  useEffect(() => {
    if (takesFocus) {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.scrollIntoView({ block: 'start' });
    }
  }, [takesFocus]);
  return (
    <section className="pt-6 pb-margin">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className={`px-margin font-sans text-label font-semibold tracking-label text-ink-muted outline-none ${BELOW_STATUS_BAR}`}
      >
        {text.label}
      </h2>
      {set ? (
        <>
          <div className="px-margin pt-4">
            <Picker
              appearance="form"
              label={text.setLabel}
              value={set.id}
              options={sets.map(({ id, name }) => ({ value: id, text: name }))}
              onChange={(id) => navigate({ name: 'export', set: id }, { replace: true, keepScroll: true })}
            />
          </div>
          <SetPoints key={set.id} set={set} />
        </>
      ) : (
        <p className="px-margin pt-2 font-sans text-body text-ink-muted">{strings.share.empty}</p>
      )}
    </section>
  );
}

// Kümenin anahtarı, özeti ve düğmesi. Küme değişince yeniden kurulur (key): kendi yerlerinin konumu her seferinde kapalı
// gelir, açıkça açılmadan hiçbir dosyaya girmez.
function SetPoints({ set }: { set: PointSet }) {
  const source = useAtlas();
  const [withOwn, setWithOwn] = useState(false);
  const warningId = useId();
  // Özet, anahtarın açıklaması ve paylaşılan noktalar aynı seçimdendir.
  const selection = useMemo(() => selectPoints(set, source, withOwn), [set, source, withOwn]);
  const { points, ownPoints } = selection;
  const prepare = (): ShareFile => {
    const { base, suffix, fallback } = set.file;
    return {
      name: shareFileName([slug(base, fallback), ...(suffix === undefined ? [] : [suffix])].join('-'), 'gpx'),
      content: { kind: 'text', text: gpxText(set, points), mimeType: 'application/gpx+xml' },
      title: strings.share.title(set.name),
      dialogTitle: strings.share.fileDialogTitle,
    };
  };
  return (
    <>
      {ownPoints > 0 ? (
        <div className="mt-4 border-y border-divider">
          <Switch
            label={text.own}
            description={withOwn ? text.ownOn(ownPoints) : text.ownOff(ownPoints)}
            describedBy={warningId}
            checked={withOwn}
            onChange={setWithOwn}
          />
          <p id={warningId} className="px-margin pb-3 font-sans text-meta text-ink">
            {text.ownWarning}
          </p>
        </div>
      ) : null}
      {/* key: anahtar değişince önceki dosyanın sonucu silinir. */}
      <ShareButton key={String(withOwn)} label={text.share} summary={pointsSummary(selection)} disabled={points.length === 0} prepare={prepare} />
    </>
  );
}
