import { useMemo, useState } from 'react';
import { LabelLine } from '../../components/Screen';
import { Switch } from '../../components/Switch';
import { journalTable, tableWorkbook } from '../../lib/export/table';
import { todayIso, type Journal } from '../../lib/journal/model';
import { shareFileName } from '../../lib/share/fileName';
import type { ShareFile } from '../../lib/share/shareFile';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { ShareButton } from './ShareButton';

const { tableSection: text } = strings.exports;
const BODY = 'px-margin font-sans text-body text-ink';
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// "TABLO (EXCEL)": bütün ziyaretler ve istekler. Her açılışta notlar dosyaya girer, “kiminle” girmez durumda gelir
// (kişi adları yalnızca kullanıcı açarsa gider); seçim saklanmaz.
export function TableSection({ journal }: { journal: Journal }) {
  const source = useAtlas();
  const [notes, setNotes] = useState(true);
  const [companions, setCompanions] = useState(false);
  // Ekrandaki sayılar ve paylaşılan dosya aynı tablodandır.
  const table = useMemo(() => journalTable(journal, source, { notes, companions }), [journal, source, notes, companions]);
  const { visits, wishes, noteCount, companionCount } = table;
  const prepare = (): ShareFile => ({
    name: shareFileName(`defter-${todayIso(new Date())}`, 'xlsx'),
    content: { kind: 'binary', bytes: tableWorkbook(table), mimeType: XLSX_TYPE },
    title: strings.share.title(text.shareName),
    dialogTitle: strings.share.fileDialogTitle,
  });
  return (
    <section>
      <div className="px-margin pb-2">
        <LabelLine heading>{text.label}</LabelLine>
      </div>
      <p className={BODY}>{text.intro}</p>
      {table.hasNamedText ? <p className={BODY}>{text.namedText}</p> : null}
      {visits + wishes === 0 ? (
        <p className="px-margin pt-3 font-sans text-body text-ink-muted">{strings.share.empty}</p>
      ) : (
        <>
          <div className="mt-4 divide-y divide-divider border-y border-divider empty:hidden">
            {noteCount > 0 ? (
              <Switch label={text.notes} description={notes ? text.notesOn(noteCount) : text.notesOff} checked={notes} onChange={setNotes} />
            ) : null}
            {companionCount > 0 ? (
              <Switch
                label={text.companions}
                description={companions ? text.companionsOn(companionCount) : text.companionsOff}
                checked={companions}
                onChange={setCompanions}
              />
            ) : null}
          </div>
          {/* key: anahtar değişince önceki dosyanın sonucu silinir. */}
          <ShareButton key={`${notes} ${companions}`} label={text.share} summary={text.summary(visits, wishes)} prepare={prepare} />
        </>
      )}
    </section>
  );
}
