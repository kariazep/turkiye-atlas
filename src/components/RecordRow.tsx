import type { Route } from '../lib/route';
import { Link } from '../lib/navigation';
import { MarkButton } from './Mark';

interface RecordRowProps {
  to: Route;
  name: string;
  meta: string;
  // Gerekçe ya da not; yoksa satır iki satırlık olur.
  text?: string;
  // Sağda durum dairesi gösterilsin mi (yalnızca kayıt rotasında).
  markable?: boolean;
  // Ek bilgi tek satırda kesilmek yerine alt satıra geçsin (Defterim: tarih ve puan her zaman okunur).
  wrapMeta?: boolean;
}

// Liste satırı: ad, ek bilgi (wrapMeta yoksa tek satır), iki satıra kısaltılmış metin; isteğe bağlı sağda durum dairesi.
// Metin bölümü tek büyük bağlantıdır; düğme bağlantının içinde değil, onunla yan yanadır.
export function RecordRow({ to, name, meta, text, markable = false, wrapMeta = false }: RecordRowProps) {
  const showMark = markable && to.name === 'record';
  return (
    <li className="group flex items-stretch">
      <Link to={to} className={`flex min-w-0 flex-1 pl-margin active:bg-paper-alt ${showMark ? '' : 'pr-margin'}`}>
        <span className="flex min-h-touch min-w-0 flex-1 flex-col justify-center border-b border-divider py-3 group-last:border-b-0">
          <span className="font-serif text-item font-semibold text-ink wrap-anywhere">{name}</span>
          <span className={`${wrapMeta ? '' : 'truncate '}font-sans text-meta text-ink-muted`}>{meta}</span>
          {text ? <span className="line-clamp-2 font-sans text-body text-ink">{text}</span> : null}
        </span>
      </Link>
      {showMark && to.name === 'record' ? (
        <div className="flex shrink-0 pr-margin">
          <div className="flex items-center border-b border-divider pl-inline group-last:border-b-0">
            <MarkButton type={to.type} id={to.id} name={name} />
          </div>
        </div>
      ) : null}
    </li>
  );
}
