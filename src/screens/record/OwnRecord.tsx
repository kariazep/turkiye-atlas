import { useLayoutEffect } from 'react';
import { JournalNotice } from '../../components/JournalNotice';
import { RecordIcon } from '../../components/RecordIcon';
import { LabelLine, Screen, ScreenHeader } from '../../components/Screen';
import { Tag } from '../../components/Tag';
import { findRecord, getAtlas } from '../../data/atlas/lookup';
import type { Province } from '../../data/provinces';
import type { Coordinates } from '../../lib/distance';
import { entryKey } from '../../lib/journal/model';
import { useEditableJournal, useReadableJournal } from '../../lib/journal/react';
import { mapsPointQuery } from '../../lib/maps';
import { Link, useNavigation } from '../../lib/navigation';
import { sectionForType, type RecordType } from '../../lib/route';
import { toUpperTr } from '../../lib/turkish';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { placeMeta, statusText, venueDetailMeta } from '../recordText';
import { JournalSection } from './JournalSection';
import { ListsSection } from './ListsSection';
import { ClosedNote } from './ClosedNote';
import { MapsSection } from './MapsButtons';
import { RelatedRecords } from './RelatedRecords';

interface OwnRecordProps {
  province: Province;
  type: RecordType;
  id: string;
  // Bellekteki konum; kayıt ekranı verir.
  position: Coordinates | null;
}

// Kendi eklediğin yerin sayfası: kaynağı, doğrulama tarihi, künyesi ve "Hata bildir"i yoktur; adı, notu ve konumu harita
// düğmeleri dışında hiçbir adrese yazılmaz. Geçmişteki eski adresi de düzeltir: yerin ili değiştiyse doğru adrese, yer silindiyse
// ilin o bölümüne geçilir. Defter yüklenirken ve dosyası okunamadığında yerin silinmiş olduğu bilinmez; adres değişmez.
export function OwnRecord({ province, type, id, position }: OwnRecordProps) {
  const journal = useReadableJournal();
  const editable = useEditableJournal();
  const source = useAtlas();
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

  const atlas = journal ? getAtlas(plate, source) : undefined;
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
  const { name, why, lat, lon } = found.record;
  const status = statusText(found.record);
  const meta = found.type === 'yer' ? placeMeta(found.record) : venueDetailMeta(found.record);
  return (
    <Screen>
      <ScreenHeader>
        <LabelLine>{`${toUpperTr(province.name)}${strings.separator}${toUpperTr(strings.sections[section])}`}</LabelLine>
        <h1 className="font-serif text-heading font-semibold text-ink wrap-anywhere">{name}</h1>
        <div className="flex flex-wrap items-center gap-x-inline gap-y-1.5">
          <div className="flex min-w-0 items-start gap-inline">
            <RecordIcon found={found} kindInText />
            {meta === '' ? null : <p className="min-w-0 font-sans text-meta text-ink-muted">{meta}</p>}
          </div>
          <Tag>{strings.ownPlace.tag}</Tag>
        </div>
        {status ? (
          <div>
            <Tag tone="accent">{status}</Tag>
          </div>
        ) : null}
        {editable ? (
          <Link
            to={{ name: 'ownEdit', type: found.type, id }}
            className="inline-flex min-h-touch-min min-w-touch-min items-center self-start font-sans text-body font-semibold text-accent"
          >
            {strings.ownPlace.edit}
          </Link>
        ) : null}
      </ScreenHeader>
      <div className="pb-margin">
        <div className="flex flex-col gap-5 px-margin">
          {why === undefined ? null : <p className="font-sans text-body text-ink wrap-anywhere">{why}</p>}
          {/* Defter harita düğmelerinden önce: temel eylem ("Gittim") kaydırmadan görünsün. */}
          <JournalSection type={type} id={id} />
          {/* Koordinatsız yerde uzaklık da düğme de yoktur; boş ayırıcı çizilmez. */}
          {lat === null || lon === null ? null : (
            <MapsSection position={position} name={name} query={mapsPointQuery({ lat, lon })} lat={lat} lon={lon} />
          )}
          <ListsSection type={type} id={id} />
        </div>
        <RelatedRecords entry={{ ...found, plate }} />
        {editable || status ? (
          <div className="mx-margin mt-8 border-t border-divider pt-4">
            <ClosedNote found={found} />
          </div>
        ) : null}
      </div>
    </Screen>
  );
}
