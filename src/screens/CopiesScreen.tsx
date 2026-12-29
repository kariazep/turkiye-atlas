import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ConfirmDelete } from '../components/ConfirmDelete';
import { Screen, ScreenHeader } from '../components/Screen';
import { BELOW_STATUS_BAR } from '../components/scrollClasses';
import { SECONDARY_BUTTON } from '../components/buttonClasses';
import { Status, type StatusLine } from '../components/Status';
import {
  BACKUP_MIME_TYPE,
  readBackupFile,
  restorePanelInputs,
  summarizeJournal,
  type BackupParseResult,
  type ParsedBackup,
} from '../lib/backup/backup';
import { useImport } from '../lib/importState';
import { todayIso } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import type { CopyEntry } from '../lib/journal/storage';
import { focusMain } from '../lib/overlay';
import { useOwnDrafts } from '../lib/ownDrafts';
import { shareFileName } from '../lib/share/fileName';
import { useShare } from '../lib/share/useShare';
import { formatDateTr } from '../lib/turkish';
import { strings } from '../strings';
import { useCopyDetails, type CopyDetail } from './copies/useCopyDetails';
import { useLoaded } from './copies/useLoaded';
import { RestoreConfirmPanel } from './settings/RestoreConfirmPanel';
import { restoreFailureMessage } from './settingsText';

const BODY = 'font-sans text-body text-ink';

type RestoreState =
  | { kind: 'idle' }
  | { kind: 'reading'; name: string }
  | { kind: 'confirm' | 'working'; name: string; parsed: ParsedBackup };

// Paylaşım adı tek noktalıdır ve klasör taşımaz (fileName.ts); diskteki ad (defter.bozuk-….json) bu kurala uymaz.
export function copyShareName({ kind, time, attempt, version }: CopyEntry): string {
  const label = { kept: 'onceki-kayit', corrupt: 'okunamayan-dosya', older: `eski-bicim-s${version}` }[kind];
  return shareFileName(`${label}-${time}${attempt === 0 ? '' : `-${attempt + 1}`}`, 'json');
}

// "14.12.2026 09:30", yerel saatle.
export function copyTimeText(time: number): string {
  const date = new Date(time);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${formatDateTr(todayIso(date))} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

function detailFrom(result: BackupParseResult): CopyDetail {
  if (result.ok) {
    return { kind: 'ok', records: summarizeJournal(result.journal).records };
  }
  if (result.error === 'read-failed') {
    return { kind: 'unreadable' };
  }
  return { kind: result.error === 'too-large' ? 'too-large' : 'invalid' };
}

// "Eski kopyalar": uygulamanın ayrı adla sakladığı defter dosyaları. Ayarlar'dan açılır. Listelemek hiçbir dosyayı
// değiştirmez; silme yalnızca buradaki onaylı eylemle olur.
export function CopiesScreen() {
  const journal = useJournal();
  const { listCopies, readCopy, removeCopy } = journal;
  const { clear: clearDrafts } = useOwnDrafts();
  const { clear: clearImport } = useImport();
  const ready = journal.status === 'ready';
  const [restore, setRestore] = useState<RestoreState>({ kind: 'idle' });
  const [deleting, setDeleting] = useState(false);
  // Silinen satır, liste yeniden okunmasını beklemeden kalkar.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  // Ekranın başındaki durum: silindi ve geri yüklendi. reveal: görünür yere kaydırılır.
  const [top, setTop] = useState<{ line: NonNullable<StatusLine>; reveal: boolean } | null>(null);
  // Satırdaki durum: satır yerinde dururken olan hatalar (geri yüklenemedi, silinemedi).
  const [rowStatus, setRowStatus] = useState<{ name: string; line: NonNullable<StatusLine> } | null>(null);
  // Onay paneli ya da düğme kaybolunca odağın döneceği satır.
  const [focusRequest, setFocusRequest] = useState<{ name: string; round: number } | null>(null);

  // Yedek dosyasıyla aynı yol: boyut sınırı (aşan dosya okunmaz) ve aynı ayrıştırıcı. Okuma hatası sonuçtur; fırlayan
  // hata ayrıştırıcınındır.
  const readCopyFile = useCallback(
    ({ name, size }: { name: string; size: number }): Promise<BackupParseResult> =>
      readBackupFile({ size, text: () => readCopy(name) }, todayIso(new Date())).catch(
        (): BackupParseResult => ({ ok: false, error: 'not-backup' }),
      ),
    [readCopy],
  );
  const inspect = useCallback(async (file: { name: string; size: number }) => detailFrom(await readCopyFile(file)), [readCopyFile]);

  const [list, reload] = useLoaded(listCopies, ready);
  const entries = list.status === 'ready' ? list.value.filter(({ name }) => !removed.has(name)) : [];
  const details = useCopyDetails(entries, inspect);
  const busy = !ready || deleting || restore.kind === 'reading' || restore.kind === 'working';

  // Silinen satırın düğmesiyle odak boşa düşer.
  const count = entries.length;
  const previousCount = useRef(count);
  useLayoutEffect(() => {
    if (count < previousCount.current && document.activeElement === document.body) {
      focusMain();
    }
    previousCount.current = count;
  }, [count]);

  // Geri yükleme sonucu ekranın başındadır; satır aşağıdaysa görünür yere kaydırılır.
  const topRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (top?.reveal) {
      topRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [top]);

  const clearStatus = () => {
    setTop(null);
    setRowStatus(null);
  };
  const requestFocus = (name: string) => setFocusRequest((current) => ({ name, round: (current?.round ?? 0) + 1 }));

  async function handleRestore(entry: CopyEntry) {
    clearStatus();
    setRestore({ kind: 'reading', name: entry.name });
    const result = await readCopyFile(entry);
    if (result.ok) {
      setRestore({ kind: 'confirm', name: entry.name, parsed: result });
    } else {
      // Neden satırda yazar; "Geri yükle" kalkar.
      details.set(entry, detailFrom(result));
      setRestore({ kind: 'idle' });
      requestFocus(entry.name);
    }
  }

  // Yerel kopyadan yükleme "son yedek" sayılmaz: kopya yalnızca telefonda durur.
  async function handleConfirm(name: string, parsed: ParsedBackup) {
    setRestore({ kind: 'working', name, parsed });
    try {
      const outcome = await journal.replaceJournal(parsed.journal);
      // Yarım kalan formlar ve içe almanın sonucu, değişen defterin yerlerine aittir.
      clearDrafts();
      clearImport();
      const { records } = summarizeJournal(parsed.journal);
      const line: NonNullable<StatusLine> =
        outcome === 'saved'
          ? { text: strings.copies.restored(records), tone: 'info' }
          : { text: strings.copies.restoredUnsaved(records), tone: 'error' };
      setTop({ line, reveal: true });
    } catch (error) {
      setRowStatus({ name, line: { text: restoreFailureMessage(error), tone: 'error' } });
    } finally {
      setRestore({ kind: 'idle' });
      requestFocus(name);
      reload();
    }
  }

  async function handleDelete(name: string) {
    clearStatus();
    setDeleting(true);
    try {
      await removeCopy(name);
      setRemoved((current) => new Set(current).add(name));
      setTop({ line: { text: strings.copies.deleted, tone: 'info' }, reveal: false });
    } catch {
      setRowStatus({ name, line: { text: strings.copies.deleteFailed, tone: 'error' } });
    } finally {
      setDeleting(false);
      reload();
    }
  }

  return (
    <Screen nav={null}>
      <ScreenHeader settings={false}>
        <h1 className="font-serif text-title font-semibold text-ink">{strings.copies.title}</h1>
      </ScreenHeader>
      <div className="flex flex-col gap-3 px-margin pb-margin">
        <p className={BODY}>{strings.copies.intro}</p>
        <div ref={topRef} className={BELOW_STATUS_BAR}>
          <Status line={top?.line ?? null} />
        </div>
        {list.status === 'loading' ? <p className={BODY}>{strings.copies.loading}</p> : null}
        {list.status === 'error' ? (
          <>
            <p role="alert" className={BODY}>
              {strings.copies.loadFailed}
            </p>
            <button type="button" onClick={reload} className={SECONDARY_BUTTON}>
              {strings.copies.retry}
            </button>
          </>
        ) : null}
        {list.status === 'ready' && entries.length === 0 ? <p className={BODY}>{strings.copies.empty}</p> : null}
        {entries.length > 0 ? (
          <ul className="flex flex-col">
            {entries.map((entry) => {
              const open = restore.kind !== 'idle' && restore.name === entry.name;
              return (
                <CopyItem
                  key={entry.name}
                  entry={entry}
                  detail={details.detailOf(entry)}
                  busy={busy}
                  restoring={restore.kind !== 'idle'}
                  open={open}
                  status={rowStatus?.name === entry.name ? rowStatus.line : null}
                  focusRound={focusRequest?.name === entry.name ? focusRequest.round : 0}
                  onShare={clearStatus}
                  onRetry={() => {
                    clearStatus();
                    details.forget(entry);
                    requestFocus(entry.name);
                  }}
                  onRestore={() => {
                    void handleRestore(entry);
                  }}
                  onDelete={() => {
                    void handleDelete(entry.name);
                  }}
                >
                  {open && (restore.kind === 'confirm' || restore.kind === 'working') ? (
                    <RestoreConfirmPanel
                      {...restorePanelInputs(restore.parsed, journal.journal)}
                      text={strings.copies.panel}
                      headingLevel={3}
                      working={restore.kind === 'working'}
                      disabled={deleting}
                      onConfirm={() => {
                        void handleConfirm(entry.name, restore.parsed);
                      }}
                      onCancel={() => {
                        setRestore({ kind: 'idle' });
                        requestFocus(entry.name);
                      }}
                    />
                  ) : null}
                </CopyItem>
              );
            })}
          </ul>
        ) : null}
      </div>
    </Screen>
  );
}

// Geri yüklenemeyen kopyanın nedeni.
function reasonText(detail: CopyDetail | undefined): string {
  if (detail === undefined || detail.kind === 'ok') {
    return '';
  }
  return { unreadable: strings.copies.unreadable, 'too-large': strings.copies.tooLarge, invalid: strings.copies.invalid }[detail.kind];
}

function CopyItem({
  entry,
  detail,
  busy,
  restoring,
  open,
  status,
  focusRound,
  onShare,
  onRetry,
  onRestore,
  onDelete,
  children,
}: {
  entry: CopyEntry;
  // undefined: henüz okunmadı.
  detail: CopyDetail | undefined;
  busy: boolean;
  // Herhangi bir satırda geri yükleme açık; open: bu satırda.
  restoring: boolean;
  open: boolean;
  status: StatusLine;
  // Sıfırdan büyük yeni bir değer, odağı bu satıra çağırır.
  focusRound: number;
  onShare: () => void;
  onRetry: () => void;
  onRestore: () => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  const { readCopy } = useJournal();
  const { working, status: shareStatus, share } = useShare();
  const headingId = useId();
  const metaId = useId();
  // Satırlardaki düğmeler aynı adı taşır; ekran okuyucu onları tür ve tarihle ayırt eder.
  const describedBy = `${headingId} ${metaId}`;
  const itemRef = useRef<HTMLLIElement>(null);
  const restoreRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  // Kullanıcının eyleminden sonraki neden duyurulur; kendiliğinden okumanınki düz metindir.
  const [acted, setActed] = useState(false);
  const read = detail !== undefined;
  const handledRound = useRef(0);
  // Odak boşa düştüyse satıra döner; satır yeniden okunuyorsa sonuca kadar satırın kendisinde bekler.
  useLayoutEffect(() => {
    if (focusRound <= handledRound.current) {
      return;
    }
    const active = document.activeElement;
    const lost = active === null || active === document.body || active === itemRef.current;
    if (!read) {
      if (lost) {
        itemRef.current?.focus({ preventScroll: true });
      }
      return;
    }
    handledRound.current = focusRound;
    if (lost) {
      const target = restoreRef.current ?? retryRef.current;
      if (target) {
        target.focus({ preventScroll: true });
      } else {
        focusMain();
      }
    }
  }, [focusRound, read]);

  const disabled = busy || working;
  const kindName = strings.copies.kinds[entry.kind];
  // Geri yükleme türe göre değil bugünkü okunabilirliğe göre sunulur: eski bir sürümün tanımayıp kenara aldığı yeni
  // biçimli dosya, yeni sürümde sağlamdır.
  const restorable = detail?.kind === 'ok';
  const meta = [copyTimeText(entry.time), ...(detail?.kind === 'ok' ? [strings.copies.records(detail.records)] : [])];
  const reason = reasonText(detail);
  return (
    <li ref={itemRef} tabIndex={-1} className="flex flex-col gap-2 border-t border-divider py-4 outline-none">
      <h2 id={headingId} className="font-serif text-item font-semibold text-ink">
        {kindName}
      </h2>
      <p id={metaId} className="font-sans text-meta text-ink-muted">
        {meta.join(' · ')}
      </p>
      {detail === undefined ? <p className="font-sans text-meta text-ink-muted">{strings.copies.reading}</p> : null}
      {entry.kind === 'corrupt' && restorable ? <p className={BODY}>{strings.copies.readableNow}</p> : null}
      {/* Canlı bölge hep yerindedir: sonradan çıkan neden de duyurulur. */}
      <p role="status" className={BODY}>
        {acted ? reason : ''}
      </p>
      {!acted && reason ? <p className={BODY}>{reason}</p> : null}
      {detail?.kind === 'unreadable' ? (
        <button
          ref={retryRef}
          type="button"
          disabled={disabled}
          aria-describedby={describedBy}
          onClick={() => {
            setActed(true);
            onRetry();
          }}
          className={SECONDARY_BUTTON}
        >
          {strings.copies.retry}
        </button>
      ) : null}
      {restorable ? (
        <button
          ref={restoreRef}
          type="button"
          disabled={disabled || restoring}
          aria-describedby={describedBy}
          onClick={() => {
            setActed(true);
            onRestore();
          }}
          className={SECONDARY_BUTTON}
        >
          {strings.settings.restore}
        </button>
      ) : null}
      {children}
      <button
        type="button"
        disabled={disabled}
        aria-describedby={describedBy}
        onClick={() => {
          onShare();
          // Diskteki metin ayrıştırılmadan verilir; bayt birebir değildir: UTF-8 olmayan bayt okurken U+FFFD olur.
          void share(async () => ({
            name: copyShareName(entry),
            content: { kind: 'text', text: await readCopy(entry.name), mimeType: BACKUP_MIME_TYPE },
            title: strings.share.title(kindName),
            dialogTitle: strings.share.fileDialogTitle,
          }));
        }}
        className={SECONDARY_BUTTON}
      >
        {strings.copies.share}
      </button>
      <ConfirmDelete
        label={strings.copies.delete}
        warning={strings.copies.deleteWarning}
        disabled={disabled || open}
        describedBy={describedBy}
        onDelete={onDelete}
      />
      <Status line={status ?? shareStatus} />
    </li>
  );
}
