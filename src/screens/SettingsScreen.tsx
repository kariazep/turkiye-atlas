import { useRef, useState, type ChangeEvent } from 'react';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { readBackupFile, summarizeJournal, type BackupSummary } from '../lib/backup/backup';
import { exportBackup, platformExporterDeps } from '../lib/backup/exporter';
import { todayIso, type Journal } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { Link } from '../lib/navigation';
import { SOURCES_ROUTE, WHATS_NEW_ROUTE } from '../lib/route';
import { formatDateTr } from '../lib/turkish';
import { appVersion } from '../lib/version';
import { strings } from '../strings';
import {
  backupOutcomeMessage,
  restoreErrorMessage,
  restoreFailureMessage,
  restoreOutcomeMessage,
} from './settingsText';

const PRIMARY_BUTTON =
  'flex min-h-touch w-full items-center justify-center rounded-full bg-accent px-margin font-sans text-body font-semibold text-on-accent disabled:opacity-50';
const SECONDARY_BUTTON =
  'flex min-h-touch w-full items-center justify-center rounded-full border border-ink px-margin font-sans text-body font-semibold text-ink active:bg-paper-alt disabled:opacity-50';
const TEXT_BUTTON = 'min-h-touch font-sans text-body font-medium text-ink-muted';
const BODY = 'font-sans text-body text-ink';
const BODY_MUTED = 'font-sans text-body text-ink-muted';

// Kısa durum metni; tone 'error' vurgu renginde yazılır.
type StatusLine = { text: string; tone: 'info' | 'error' } | null;

type RestoreState =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'confirm'; journal: Journal }
  | { kind: 'working'; journal: Journal };

// "Ayarlar": yedek al, geri yükle, kaynaklar, yenilikler ve sürüm. Alt gezinmede sekme değildir (hiçbir sekme etkin değil);
// üst satırdaki dişliyle açılır. Son yedeğin bilgisi saklanmaz; durum metinleri yalnızca ekran açıkken kalır.
export function SettingsScreen() {
  const journal = useJournal();
  const ready = journal.status === 'ready';
  const markCount = Object.keys(journal.journal.marks).length;
  const [backupWorking, setBackupWorking] = useState(false);
  const [backupStatus, setBackupStatus] = useState<StatusLine>(null);
  const [restore, setRestore] = useState<RestoreState>({ kind: 'idle' });
  const [restoreStatus, setRestoreStatus] = useState<StatusLine>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = backupWorking || restore.kind === 'reading' || restore.kind === 'working';

  async function handleBackup() {
    setBackupWorking(true);
    setBackupStatus(null);
    try {
      const outcome = await exportBackup(
        journal.journal,
        todayIso(new Date()),
        { title: strings.settings.shareTitle, dialogTitle: strings.settings.shareDialogTitle },
        platformExporterDeps(),
      );
      const text = backupOutcomeMessage(outcome);
      setBackupStatus(text === null ? null : { text, tone: 'info' });
    } catch {
      setBackupStatus({ text: strings.settings.backupFailed, tone: 'error' });
    } finally {
      setBackupWorking(false);
    }
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Aynı dosya yeniden seçilebilsin.
    input.value = '';
    if (!file) {
      return;
    }
    setRestoreStatus(null);
    setRestore({ kind: 'reading' });
    const result = await readBackupFile(file, todayIso(new Date()));
    if (result.ok) {
      // Onaya kadar hiçbir şey değişmez: yedek yalnızca bellekte bekler.
      setRestore({ kind: 'confirm', journal: result.journal });
    } else {
      setRestore({ kind: 'idle' });
      setRestoreStatus({ text: restoreErrorMessage(result.error), tone: 'error' });
    }
  }

  async function handleConfirm(next: Journal) {
    setRestore({ kind: 'working', journal: next });
    try {
      const outcome = await journal.replaceJournal(next);
      setRestoreStatus({
        text: restoreOutcomeMessage(outcome, summarizeJournal(next).count),
        tone: outcome === 'saved' ? 'info' : 'error',
      });
    } catch (error) {
      setRestoreStatus({ text: restoreFailureMessage(error), tone: 'error' });
    } finally {
      setRestore({ kind: 'idle' });
    }
  }

  return (
    <Screen nav={null}>
      <ScreenHeader settings={false}>
        <h1 className="font-serif text-title font-semibold text-ink">{strings.settings.title}</h1>
      </ScreenHeader>
      <section className="flex flex-col gap-3 px-margin pb-6">
        <LabelLine>{strings.settings.backupLabel}</LabelLine>
        <p className={BODY}>{strings.settings.backupIntro}</p>
        <BackupButton
          markCount={markCount}
          loading={!ready}
          disabled={!ready || busy}
          working={backupWorking}
          onBackup={() => {
            void handleBackup();
          }}
        />
        <Status line={backupStatus} />
        {/* accept bilerek yok: Android seçicisi MIME'a göre süzer, Drive gibi sağlayıcılar .json'u başka türle bildirebilir. Doğrulama parseBackup'ta. */}
        <input
          ref={inputRef}
          type="file"
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            void handleFile(event);
          }}
        />
        <button
          type="button"
          disabled={!ready || busy || restore.kind === 'confirm'}
          onClick={() => inputRef.current?.click()}
          className={`mt-3 ${SECONDARY_BUTTON}`}
        >
          {restore.kind === 'reading' || restore.kind === 'working'
            ? strings.settings.restoreWorking
            : strings.settings.restore}
        </button>
        <p className={BODY_MUTED}>{strings.settings.restoreHint}</p>
        {restore.kind === 'confirm' || restore.kind === 'working' ? (
          <RestoreConfirmPanel
            backup={summarizeJournal(restore.journal)}
            currentCount={markCount}
            working={restore.kind === 'working'}
            onConfirm={() => {
              void handleConfirm(restore.journal);
            }}
            onCancel={() => setRestore({ kind: 'idle' })}
          />
        ) : null}
        <Status line={restoreStatus} />
      </section>
      <section className="flex flex-col gap-1 border-t border-divider px-margin pt-5 pb-5">
        <LabelLine>{strings.settings.sourcesLabel}</LabelLine>
        <Link to={SOURCES_ROUTE} className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
          {strings.settings.sourcesLink}
        </Link>
      </section>
      <section className="flex flex-col gap-2 border-t border-divider px-margin pt-5 pb-margin">
        <Link to={WHATS_NEW_ROUTE} className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
          {strings.settings.whatsNewLink}
        </Link>
        <LabelLine>{strings.settings.versionLabel}</LabelLine>
        <p className="font-sans text-meta text-ink-muted">{strings.app.versionLabel(appVersion)}</p>
      </section>
    </Screen>
  );
}

// "Yedek al": defter boşsa pasif ve altında "Yedeklenecek işaret yok." Defter yüklenirken düğme pasif ama bu metin
// yazılmaz: yükleme bitmeden defter boş görünür, kayıtlı işaret varken "işaret yok" denmesin (F1-09).
export function BackupButton({
  markCount,
  loading = false,
  disabled,
  working,
  onBackup,
}: {
  markCount: number;
  loading?: boolean;
  disabled: boolean;
  working: boolean;
  onBackup: () => void;
}) {
  const empty = markCount === 0;
  return (
    <>
      <button type="button" disabled={disabled || empty} onClick={onBackup} className={`mt-2 ${PRIMARY_BUTTON}`}>
        {working ? strings.settings.backupWorking : strings.settings.backup}
      </button>
      {empty && !loading ? <p className={BODY_MUTED}>{strings.settings.backupEmpty}</p> : null}
    </>
  );
}

// Onay paneli: yedekte ne var, defterde ne var, ne değişecek. Onaylanmadan hiçbir şey değişmez.
export function RestoreConfirmPanel({
  backup,
  currentCount,
  working,
  onConfirm,
  onCancel,
}: {
  backup: BackupSummary;
  currentCount: number;
  working: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <section aria-label={strings.settings.confirmTitle} className="mt-2 flex flex-col gap-3 border border-divider p-4">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.settings.confirmTitle}</h2>
      <dl className="flex flex-col gap-1 font-sans text-body">
        <SummaryRow label={strings.settings.confirmBackupCount} value={String(backup.count)} />
        <SummaryRow
          label={strings.settings.confirmLatest}
          value={backup.latestDate === null ? strings.settings.noDate : formatDateTr(backup.latestDate)}
        />
        <SummaryRow label={strings.settings.confirmCurrentCount} value={String(currentCount)} />
      </dl>
      <p className={BODY}>{strings.settings.confirmBody(currentCount, backup.count)}</p>
      <p className={BODY_MUTED}>{strings.settings.confirmSafety}</p>
      <div className="flex items-center gap-6">
        <button type="button" disabled={working} onClick={onConfirm} className={`flex-1 ${PRIMARY_BUTTON}`}>
          {working ? strings.settings.restoreWorking : strings.settings.confirm}
        </button>
        <button type="button" disabled={working} onClick={onCancel} className={TEXT_BUTTON}>
          {strings.settings.cancel}
        </button>
      </div>
    </section>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-inline">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}

// Durum metni için her zaman yerinde duran canlı bölge: ekran okuyucu değişikliği duyurur.
function Status({ line }: { line: StatusLine }) {
  return (
    <p role="status" aria-live="polite" className={`font-sans text-body ${line?.tone === 'error' ? 'text-accent' : 'text-ink'}`}>
      {line?.text ?? ''}
    </p>
  );
}
