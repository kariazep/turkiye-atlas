import { Tag } from '../../components/Tag';
import { isCentenarian } from '../../data/atlas/derive';
import type { AtlasRecordRef } from '../../data/atlas/lookup';
import { strings } from '../../strings';

// Ek bilgi satırının yanındaki etiketler: öncelik, yüz yılını dolduran mekânda "Asırlık" ve rozetler. today: YYYY-AA-GG.
export function RecordTags({ found, today }: { found: AtlasRecordRef; today: string }) {
  const { priority, badges = [] } = found.record;
  const centenarian =
    found.type === 'mekan' && found.record.founded !== undefined && isCentenarian(found.record.founded, today);
  return (
    <>
      {priority ? <Tag>{strings.record.priorities[priority]}</Tag> : null}
      {centenarian ? <Tag>{strings.record.centenarian}</Tag> : null}
      {badges.map((badge) => (
        <Tag key={badge}>{strings.record.badges[badge]}</Tag>
      ))}
    </>
  );
}
