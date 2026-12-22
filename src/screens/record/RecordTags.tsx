import { Tag } from '../../components/Tag';
import { isCentenarian } from '../../data/atlas/derive';
import type { AtlasRecordRef } from '../../data/atlas/lookup';
import { strings } from '../../strings';

// Ek bilgi satırının yanındaki etiketler: öncelik ve yüz yılını dolduran mekânda "Asırlık". today: YYYY-AA-GG.
export function RecordTags({ found, today }: { found: AtlasRecordRef; today: string }) {
  const { priority } = found.record;
  const centenarian =
    found.type === 'mekan' && found.record.founded !== undefined && isCentenarian(found.record.founded, today);
  return (
    <>
      {priority ? <Tag>{strings.record.priorities[priority]}</Tag> : null}
      {centenarian ? <Tag>{strings.record.centenarian}</Tag> : null}
    </>
  );
}
