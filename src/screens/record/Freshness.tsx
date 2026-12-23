import { Tag } from '../../components/Tag';
import { isStale, shelfLifeMonths } from '../../data/atlas/derive';
import type { AtlasRecordRef } from '../../data/atlas/lookup';
import { formatDateTr } from '../../lib/turkish';
import { strings } from '../../strings';

// "Son doğrulama: 21.06.2026" ve raf ömrü dolmuşsa "Yeniden doğrulanacak". Kendi yerinde çizilmez. today: YYYY-AA-GG.
export function Freshness({ found, today }: { found: AtlasRecordRef; today: string }) {
  const { verifiedOn } = found.record;
  if (verifiedOn === undefined) {
    return null;
  }
  // Raf ömrü yalnızca yerde kaydın kendi bilgisine (tür, ücret) bakar.
  const months = shelfLifeMonths(found.type, found.type === 'yer' ? found.record : {});
  const stale = isStale(verifiedOn, months, today);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-inline gap-y-1">
      <p>{strings.record.verifiedOn(formatDateTr(verifiedOn))}</p>
      {stale ? <Tag>{strings.record.stale}</Tag> : null}
    </div>
  );
}
