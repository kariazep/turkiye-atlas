import { useLayoutEffect } from 'react';
import { JournalNotice } from '../../components/JournalNotice';
import { RecordIcon } from '../../components/RecordIcon';
import { LabelLine, Screen, ScreenHeader } from '../../components/Screen';
import { findRecord, getAtlas } from '../../data/atlas/lookup';
import { atlasFor } from '../../data/atlas/merged';
import type { Province } from '../../data/provinces';
import { entryKey } from '../../lib/journal/model';
import { useReadableJournal } from '../../lib/journal/react';
import { useNavigation } from '../../lib/navigation';
import { sectionForType, type RecordType } from '../../lib/route';
import { toUpperTr } from '../../lib/turkish';
import { strings } from '../../strings';
import { placeMeta, venueDetailMeta } from '../recordText';
import { JournalSection } from './JournalSection';

interface OwnRecordProps {
  province: Province;
  type: RecordType;
  id: string;
}

// Kendi eklediğin yerin sayfası. Geçmişteki eski adresi de düzeltir: yerin ili değiştiyse doğru adrese, yer silindiyse
// ilin o bölümüne geçilir. Defter yüklenirken ve dosyası okunamadığında yerin silinmiş olduğu bilinmez; adres değişmez.
export function OwnRecord({ province, type, id }: OwnRecordProps) {
  const journal = useReadableJournal();
  const { navigate } = useNavigation();
  const section = sectionForType(type);
  const { plate } = province;
  const isKnown = journal !== null;
  const ownPlate = journal?.own?.[entryKey(type, id)]?.province;

  useLayoutEffect(() => {
    if (isKnown && ownPlate !== plate) {
      const target = ownPlate === undefined ? ({ name: 'province', plate, section } as const) : ({ name: 'record', plate: ownPlate, type, id } as const);
      navigate(target, { replace: true });
    }
  }, [isKnown, ownPlate, plate, section, type, id, navigate]);

  const atlas = journal ? getAtlas(plate, atlasFor(journal)) : undefined;
  const found = atlas && findRecord(atlas, type, id);
  if (!found || found.type === 'lezzet') {
    return (
      <Screen>
        <ScreenHeader>
          <h1 className="font-serif text-heading font-semibold text-ink">{strings.ownPlace.unnamed}</h1>
        </ScreenHeader>
        <JournalNotice />
      </Screen>
    );
  }
  const { name, why } = found.record;
  const meta = found.type === 'yer' ? placeMeta(found.record) : venueDetailMeta(found.record);
  return (
    <Screen>
      <ScreenHeader>
        <LabelLine>{`${toUpperTr(province.name)}${strings.separator}${toUpperTr(strings.sections[section])}`}</LabelLine>
        <h1 className="font-serif text-heading font-semibold text-ink wrap-anywhere">{name}</h1>
        <div className="flex items-start gap-inline">
          <RecordIcon found={found} kindInText />
          {meta === '' ? null : <p className="min-w-0 font-sans text-meta text-ink-muted">{meta}</p>}
        </div>
      </ScreenHeader>
      <div className="flex flex-col gap-5 px-margin pb-margin">
        {why === undefined ? null : <p className="font-sans text-body text-ink wrap-anywhere">{why}</p>}
        <JournalSection type={type} id={id} />
      </div>
    </Screen>
  );
}
