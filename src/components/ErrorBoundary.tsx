// Hata sınırları: çizim hatası uygulamayı boş ekrana düşürmez. İki katman vardır: ekran sınırı (alt gezinme çalışır
// kalır) ve kök sınır (sağlayıcılar da çökerse; hiçbir React bağlamına güvenmez).
import { Component, useEffect, useId, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { lastBackgroundError } from '../lib/backgroundError';
import { platformExporterDeps } from '../lib/backup/exporter';
import { rescueAdapter, rescueBackup, type RescueOutcome } from '../lib/backup/rescue';
import { formatErrorReport } from '../lib/errorReport';
import { todayIso } from '../lib/journal/model';
import { useNavigation } from '../lib/navigation';
import type { PrefsController } from '../lib/prefs/controller';
import { NEARBY_ROUTE, formatRoute } from '../lib/route';
import { appVersion } from '../lib/version';
import { strings } from '../strings';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './buttonClasses';
import { Screen, ScreenHeader } from './Screen';
import { Status, type StatusLine } from './Status';

export interface Failure {
  error: unknown;
  componentStack: string;
}

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback: (failure: Failure, reset: () => void) => ReactNode;
  // Hata durumundayken değişirse sınır sıfırlanır; hata yokken hiçbir şeyi sökmez (bu yüzden key değildir).
  resetKey?: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, { failure: Failure | null }> {
  state: { failure: Failure | null } = { failure: null };

  static getDerivedStateFromError(error: unknown) {
    return { failure: { error, componentStack: '' } };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    this.setState({ failure: { error, componentStack: info.componentStack ?? '' } });
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps, prevState: { failure: Failure | null }) {
    // prevState: hata bu değişiklikle birlikte çıktıysa hemen silinmesin.
    if (prevState.failure && this.state.failure && prevProps.resetKey !== this.props.resetKey) {
      this.reset();
    }
  }

  reset = () => this.setState({ failure: null });

  render() {
    const { failure } = this.state;
    return failure ? this.props.fallback(failure, this.reset) : this.props.children;
  }
}

// Kurtarma içeriği çizilince odak başlığa taşınır.
function Title({ children, describedBy }: { children: ReactNode; describedBy: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h1 ref={ref} tabIndex={-1} aria-describedby={describedBy} className="font-serif text-heading font-semibold text-ink outline-none">
      {children}
    </h1>
  );
}

function ErrorDetails({ failure }: { failure: Failure }) {
  const [status, setStatus] = useState<StatusLine>(null);
  const report = formatErrorReport({ version: appVersion, ...failure, background: lastBackgroundError() });

  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      setStatus({ text: strings.errorScreen.copied, tone: 'info' });
    } catch {
      setStatus({ text: strings.errorScreen.copyFailed, tone: 'error' });
    }
  }

  return (
    <div className="flex flex-col gap-inline">
      <details className="font-sans text-ink-muted">
        <summary className="py-3 text-body font-medium">{strings.errorScreen.details}</summary>
        <pre className="font-sans text-meta whitespace-pre-wrap wrap-anywhere">{report}</pre>
      </details>
      <button type="button" onClick={() => void copy()} className={SECONDARY_BUTTON}>
        {strings.errorScreen.copy}
      </button>
      <Status line={status} />
    </div>
  );
}

function ScreenRecovery({ failure, reset }: { failure: Failure; reset: () => void }) {
  const { route, navigate } = useNavigation();
  const bodyId = useId();
  // Zaten Yakınımda'daysa rota değişmez; sınır burada da sıfırlanır. replace: yeniden çizilen ekranda boşa düşen odak
  // ana bölgeye verilir.
  const goNearby = () => {
    navigate(NEARBY_ROUTE, { replace: route.name === 'nearby' });
    reset();
  };
  return (
    <Screen nav={null}>
      <ScreenHeader>
        <Title describedBy={bodyId}>{strings.errorScreen.title}</Title>
      </ScreenHeader>
      <div className="flex flex-col gap-inline px-margin">
        <p id={bodyId} className="font-sans text-body text-ink">
          {strings.errorScreen.body}
        </p>
        <button type="button" onClick={reset} className={PRIMARY_BUTTON}>
          {strings.errorScreen.retry}
        </button>
        <button type="button" onClick={goNearby} className={SECONDARY_BUTTON}>
          {strings.errorScreen.goNearby}
        </button>
        <ErrorDetails failure={failure} />
      </div>
    </Screen>
  );
}

export function ScreenErrorBoundary({ children }: { children: ReactNode }) {
  const { route } = useNavigation();
  return (
    <ErrorBoundary
      resetKey={formatRoute(route)}
      fallback={(failure, reset) => <ScreenRecovery failure={failure} reset={reset} />}
    >
      {children}
    </ErrorBoundary>
  );
}

function backupLine(outcome: RescueOutcome): StatusLine {
  switch (outcome) {
    case 'shared':
      return { text: strings.settings.backupShared, tone: 'info' };
    case 'downloaded':
      return { text: strings.settings.backupDownloaded, tone: 'info' };
    case 'cancelled':
      return { text: strings.errorScreen.backupCancelled, tone: 'info' };
    case 'empty':
      return { text: strings.settings.backupEmpty, tone: 'info' };
    case 'read-failed':
      return { text: strings.errorScreen.backupReadFailed, tone: 'error' };
    case 'export-failed':
      return { text: strings.settings.backupFailed, tone: 'error' };
    case 'menu-failed':
      return { text: strings.share.menuFailed, tone: 'error' };
  }
}

type RecordBackupSource = Pick<PrefsController, 'recordBackup'>;

function AppRecovery({ failure, prefsController }: { failure: Failure; prefsController?: RecordBackupSource }) {
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState<StatusLine>(null);
  const [copyNote, setCopyNote] = useState<StatusLine>(null);
  const bodyId = useId();

  async function backup() {
    setWorking(true);
    setStatus(null);
    setCopyNote(null);
    const { outcome, fromCopy } = await rescueBackup(
      rescueAdapter(),
      todayIso(new Date()),
      { title: strings.settings.shareTitle, dialogTitle: strings.settings.shareDialogTitle },
      platformExporterDeps(),
      prefsController?.recordBackup ?? (async () => {}),
    );
    setStatus(backupLine(outcome));
    setCopyNote(fromCopy ? { text: strings.errorScreen.backupFromCopy, tone: 'error' } : null);
    setWorking(false);
  }

  return (
    <main className="min-h-dvh bg-paper text-ink wrap-break-word pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="flex flex-col gap-inline px-margin py-margin">
        <Title describedBy={bodyId}>{strings.errorScreen.appTitle}</Title>
        <p id={bodyId} className="font-sans text-body text-ink">
          {strings.errorScreen.appBody}
        </p>
        <button type="button" onClick={() => window.location.reload()} className={PRIMARY_BUTTON}>
          {strings.errorScreen.restart}
        </button>
        <button type="button" onClick={() => void backup()} disabled={working} className={SECONDARY_BUTTON}>
          {working ? strings.settings.backupWorking : strings.settings.backup}
        </button>
        <p className="font-sans text-meta text-ink-muted">{strings.errorScreen.backupSavedOnly}</p>
        <Status line={status} />
        <Status line={copyNote} />
        <ErrorDetails failure={failure} />
      </div>
    </main>
  );
}

// prefsController: yalnızca "son yedek" kaydı için; main.tsx'in denetleyicisi.
export function RootErrorBoundary({ children, prefsController }: { children: ReactNode; prefsController?: RecordBackupSource }) {
  return (
    <ErrorBoundary fallback={(failure) => <AppRecovery failure={failure} prefsController={prefsController} />}>
      {children}
    </ErrorBoundary>
  );
}
