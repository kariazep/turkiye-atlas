import type { Registration, RegistrationType } from '../../data/atlas/types';
import { formatDateTr } from '../../lib/turkish';
import { strings } from '../../strings';

interface RegistrationRowsProps {
  registration: Registration;
  // Tescil türü künyede değil lezzet kaydındadır; ne alınır kaydında yoktur.
  type?: RegistrationType | null;
}

// Tescil künyesinin dolu satırları. Uzun değer satıra sığmazsa etiketin altına geçer.
export function RegistrationRows({ registration, type = null }: RegistrationRowsProps) {
  const labels = strings.record.registrationRows;
  const rows: [label: string, value: string | undefined][] = [
    [labels.type, type === null ? undefined : strings.registrationTypes[type]],
    [labels.no, String(registration.no)],
    [labels.date, formatDateTr(registration.date)],
    [labels.holder, registration.holder],
    [labels.area, registration.area],
    [labels.group, registration.group],
  ];
  return (
    <dl className="flex flex-col gap-2 font-sans text-body">
      {rows.map(([label, value]) =>
        value === undefined ? null : (
          <div key={label} className="flex flex-wrap justify-between gap-x-inline">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="min-w-0 font-medium text-ink">{value}</dd>
          </div>
        ),
      )}
    </dl>
  );
}
