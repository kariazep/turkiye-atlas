import { useCallback, useMemo, useRef, useState } from 'react';
import { RecordIcon } from '../../components/RecordIcon';
import { RecordRow } from '../../components/RecordRow';
import { LabelLine } from '../../components/Screen';
import { useLostFocusRescue } from '../../components/useLostFocusRescue';
import { provinces } from '../../data/provinces';
import type { Journal } from '../../lib/journal/model';
import { onThisDay } from '../../lib/journal/years';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { statusTags, withOwnMeta } from '../recordText';

const FIRST_ROWS = 3;

// "BUGÜN GEÇMİŞTE": önceki yıllarda bugün gidilen kayıtlar. Yoksa hiçbir şey çizilmez. Açılan satırlar ekrandan çıkınca
// yeniden kapanır.
export function OnThisDay({ journal, today }: { journal: Journal; today: string }) {
  const source = useAtlas();
  const entries = useMemo(() => onThisDay(journal, today, source), [journal, today, source]);
  useLostFocusRescue(journal, entries.length > 0);
  const [expanded, setExpanded] = useState(false);
  // Dokunulan düğme kalkar; odağı ilk yeni satır alır. İşaret bir kezliktir: sonradan bir satır eksilip dördüncünün
  // yerine başkası geçince odak kapılmasın.
  const focusAdded = useRef(false);
  const addedRowRef = useCallback((link: HTMLAnchorElement | null) => {
    if (link && focusAdded.current) {
      focusAdded.current = false;
      link.focus();
    }
  }, []);
  if (entries.length === 0) {
    return null;
  }
  const shown = expanded ? entries : entries.slice(0, FIRST_ROWS);
  const remaining = entries.length - shown.length;
  return (
    <section className="pb-5">
      <div className="px-margin pb-3">
        <LabelLine heading>{strings.journal.onThisDayLabel}</LabelLine>
      </div>
      <ul className="border-y border-divider">
        {shown.map((entry, index) => (
          <RecordRow
            // Aynı kayıt iki ayrı yıldan gelebilir.
            key={`${entry.key} ${entry.date}`}
            to={{ name: 'record', plate: entry.plate, type: entry.type, id: entry.record.id }}
            name={entry.record.name}
            icon={<RecordIcon found={entry} />}
            meta={withOwnMeta(entry.record, strings.journal.onThisDayMeta(entry.yearsAgo, provinces[entry.plate - 1].name))}
            tags={statusTags(entry)}
            markable
            wrapMeta
            linkRef={index === FIRST_ROWS ? addedRowRef : undefined}
          />
        ))}
      </ul>
      {remaining > 0 ? (
        <div className="px-margin">
          <button
            type="button"
            onClick={() => {
              focusAdded.current = true;
              setExpanded(true);
            }}
            className="min-h-touch font-sans text-body font-semibold text-accent"
          >
            {strings.search.showMore(remaining)}
          </button>
        </div>
      ) : null}
    </section>
  );
}
