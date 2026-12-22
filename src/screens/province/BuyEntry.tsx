import { KindIcon } from '../../components/KindIcon';
import type { AtlasBuy } from '../../data/atlas/types';
import { getSourceRegistry } from '../../data/sources';
import { strings } from '../../strings';
import { BuySourceRow } from '../record/BuySourceRow';
import { RegistrationRows } from '../record/RegistrationRows';
import { SourceList } from '../record/SourceList';

const HEADING_CLASS = 'font-sans text-label font-semibold tracking-label text-ink-muted';

// "Ne alınır" kaydı, tam metniyle: ayrıntı sayfası ve işareti yoktur. İsteğe bağlı parçalar verisi varsa çizilir.
export function BuyEntry({ buy }: { buy: AtlasBuy }) {
  return (
    <li className="mx-margin flex flex-col gap-3 border-b border-divider py-5 last:border-b-0">
      <div>
        <h2 className="font-serif text-heading font-semibold text-ink wrap-anywhere">{buy.name}</h2>
        <div className="mt-1 flex items-start gap-inline">
          <KindIcon family="buy" kind={buy.kind} />
          <p className="font-sans text-meta text-ink-muted">{strings.buyKinds[buy.kind]}</p>
        </div>
      </div>
      {buy.hook ? <p className="font-serif text-hook text-ink italic">{buy.hook}</p> : null}
      <p className="font-sans text-body text-ink">{buy.description}</p>
      {buy.registration ? (
        <section className="flex flex-col gap-3 border border-divider p-4">
          <h3 className={HEADING_CLASS}>{strings.record.registrationLabel}</h3>
          <RegistrationRows registration={buy.registration} />
        </section>
      ) : null}
      {buy.whereToBuy ? (
        <section>
          <h3 className="font-sans text-body font-semibold text-ink">{strings.record.whereToBuy}</h3>
          {/* Satır kendi kenar boşluğunu taşır; burada girinti iki kez uygulanmasın. */}
          <ul aria-label={strings.record.whereToBuy} className="-mx-margin">
            {buy.whereToBuy.map((source) => (
              <BuySourceRow key={`${source.kind}:${source.name}`} source={source} />
            ))}
          </ul>
        </section>
      ) : null}
      <SourceList record={buy} registry={getSourceRegistry()} />
    </li>
  );
}
