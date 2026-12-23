import { Link } from '../../lib/navigation';
import { strings } from '../../strings';
import { OUTLINE_BUTTON } from '../itinerary/buttonClasses';

// Yıl özeti, gezi, rota ve liste sayfalarından dışa aktarma ekranına giriş: harita noktalarını o kümeyle açar. set:
// setIds.ts'teki kimlik; küme kodu bu düğmeyle açılış parçasına girmesin. Yalnızca kümede yer ya da mekân varken çizilir.
export function PointsLink({ set }: { set: string }) {
  return (
    <Link to={{ name: 'export', set }} className={OUTLINE_BUTTON}>
      {strings.exports.pointsSection.share}
    </Link>
  );
}
