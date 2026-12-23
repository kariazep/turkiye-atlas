import type { ReactNode, Ref } from 'react';
import type { Route } from '../lib/route';
import { Link } from '../lib/navigation';
import { MarkButton } from './Mark';
import { Tag } from './Tag';

export interface RowTag {
  text: string;
  tone?: 'accent';
}

interface RecordRowProps {
  to: Route;
  name: string;
  meta: string;
  // Tür simgesi; il satırlarında yoktur.
  icon?: ReactNode;
  // Ek bilginin altındaki etiketler; boşsa satırı çizilmez.
  tags?: readonly RowTag[];
  // Gerekçe ya da not; yoksa satır kısalır.
  text?: string;
  // Metnin altında tek satır ("Nerede yenir: …").
  extra?: string;
  // Sağda durum dairesi gösterilsin mi (yalnızca kayıt rotasında).
  markable?: boolean;
  // Ek bilgi tek satırda kesilmek yerine alt satıra geçsin (Defterim'de tarih ve puan, Yol üstü'nde uzaklıklar ve tür
  // her zaman okunur).
  wrapMeta?: boolean;
  // Sağda ok: satır bir kaydı değil, başka bir ekranı açar (gezi, liste).
  arrow?: boolean;
  // Satır açılırken, ekran değişmeden hemen önce.
  onOpen?: () => void;
  // Satırın bağlantısı (odak vermek için).
  linkRef?: Ref<HTMLAnchorElement>;
}

// Satırın sağındaki ok.
export function RowArrow() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 self-center text-ink-muted">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

// Liste satırı: solda simge; ad, ek bilgi (wrapMeta yoksa tek satır), etiketler, iki satıra kısaltılmış metin ve
// ek satır; isteğe bağlı sağda durum dairesi. Metin bölümü tek büyük bağlantıdır; düğme bağlantının içinde değil,
// onunla yan yanadır.
export function RecordRow({
  to,
  name,
  meta,
  icon,
  tags = [],
  text,
  extra,
  markable = false,
  wrapMeta = false,
  arrow = false,
  onOpen,
  linkRef,
}: RecordRowProps) {
  const showMark = markable && to.name === 'record';
  return (
    <li className="group flex items-stretch">
      <Link
        to={to}
        ref={linkRef}
        onOpen={onOpen}
        className={`flex min-h-touch min-w-0 flex-1 pl-margin active:bg-paper-alt ${showMark ? '' : 'pr-margin'}`}
      >
        <span className="flex min-h-touch min-w-0 flex-1 gap-inline border-b border-divider py-3 group-last:border-b-0">
          {/* Kutu adın bir satırı kadar yüksektir; yazı boyu büyüse de simge ilk satırın ortasında kalır. */}
          {icon ? <span className="flex h-(--text-item--line-height) shrink-0 items-center">{icon}</span> : null}
          <span className="flex min-w-0 flex-1 flex-col justify-center">
            <span className="font-serif text-item font-semibold text-ink wrap-anywhere">{name}</span>
            <span className={`${wrapMeta ? '' : 'truncate '}font-sans text-meta text-ink-muted`}>{meta}</span>
            {tags.length > 0 ? (
              <span className="my-1 flex flex-wrap gap-1.5 whitespace-nowrap">
                {tags.map(({ text: label, tone }) => (
                  <Tag key={label} tone={tone}>
                    {label}
                  </Tag>
                ))}
              </span>
            ) : null}
            {text ? <span className="line-clamp-2 font-sans text-body text-ink">{text}</span> : null}
            {extra ? <span className="mt-0.5 truncate font-sans text-meta text-ink-muted">{extra}</span> : null}
          </span>
          {arrow ? <RowArrow /> : null}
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
