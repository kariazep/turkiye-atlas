import { useId, useRef, useState, type ChangeEvent } from 'react';
import { BackupStatusLine } from '../components/BackupStatusLine';
import { Chip, ChipGroup } from '../components/Chip';
import { useIntro } from '../components/introContext';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_BUTTON } from '../components/buttonClasses';
import { Status, type StatusLine } from '../components/Status';
import {
  backupText,
  exceedsBackupLimit,
  readBackupFile,
  restorePanelInputs,
  summarizeJournal,
  type ParsedBackup,
} from '../lib/backup/backup';
import { platformExporterDeps } from '../lib/backup/exporter';
import { useImport } from '../lib/importState';
import { isEmptyJournal, todayIso } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { Link } from '../lib/navigation';
import { useOwnDrafts } from '../lib/ownDrafts';
import { restoreAndRecord, takeBackup } from '../lib/prefs/backupActions';
import { CONTRASTS, MOTIONS, TEXT_SIZES, THEMES, appearanceOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { LATEST_RELEASE_URL } from '../lib/release';
import { COPIES_ROUTE, EXPORT_ROUTE, FAQ_ROUTE, HELP_ROUTE, SOURCES_ROUTE, WHATS_NEW_ROUTE } from '../lib/route';
import { formatDateTr } from '../lib/turkish';
import { useToday } from '../lib/useToday';
import { appVersion, buildAge } from '../lib/version';
import { strings } from '../strings';
import { useLoaded } from './copies/useLoaded';
import { HomeScreenSection } from './settings/HomeScreenSection';
import { RestoreConfirmPanel } from './settings/RestoreConfirmPanel';
import {
  backupFailureMessage,
  backupOutcomeMessage,
  restoreErrorMessage,
  restoreFailureMessage,
  restoreOutcomeMessage,
} from './settingsText';

const BODY = 'font-sans text-body text-ink';
const BODY_MUTED = 'font-sans text-body text-ink-muted';

type RestoreState =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'confirm' | 'working'; parsed: ParsedBackup };

// "Ayarlar": yedek al, geri yükle, dışa ve içe aktar, görünüm, telefonda ana ekran widget'ı, yardım, kaynaklar, yenilikler ve sürüm. Alt gezinmede sekme değildir (hiçbir sekme etkin değil);
// üst satırdaki dişliyle açılır. Son yedeğin günü cihaz ayarlarında durur; durum metinleri yalnızca ekran açıkken kalır.
export function SettingsScreen() {
  const journal = useJournal();
  const { prefs, recordBackup } = usePrefs();
  const { clear: clearDrafts } = useOwnDrafts();
  const { clear: clearImport } = useImport();
  const ready = journal.status === 'ready';
  const [backupWorking, setBackupWorking] = useState(false);
  const [backupStatus, setBackupStatus] = useState<StatusLine>(null);
  const [restore, setRestore] = useState<RestoreState>({ kind: 'idle' });
  const [restoreStatus, setRestoreStatus] = useState<StatusLine>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Eski kopyaların sayısı; liste okunamazsa bağlantı gizli kalır (ekran yalnızca bağlantıdan açılır).
  const [copies, reloadCopies] = useLoaded(journal.listCopies, ready);
  const copyCount = copies.status === 'ready' ? copies.value.length : 0;
  const busy = backupWorking || restore.kind === 'reading' || restore.kind === 'working';

  async function handleBackup() {
    setBackupWorking(true);
    setBackupStatus(null);
    try {
      const outcome = await takeBackup(
        journal.journal,
        todayIso(new Date()),
        { title: strings.settings.shareTitle, dialogTitle: strings.settings.shareDialogTitle },
        platformExporterDeps(),
        // Dosya okunamadıysa verilen dosya asıl defterin yedeği değildir; son yedek sayılmaz.
        journal.notice === 'load-failed' ? async () => {} : recordBackup,
      );
      const text = backupOutcomeMessage(outcome);
      setBackupStatus(text === null ? null : { text, tone: 'info' });
      // Yedek engellenmez: dosya verildikten sonra, geri yüklenemeyecek kadar büyükse aynı satıra eklenir (ekran
      // okuyucuya tek duyuru). Denetimin kendi hatası, verilmiş yedeği başarısız göstermez.
      if (text !== null) {
        try {
          if (exceedsBackupLimit(backupText(journal.journal))) {
            setBackupStatus({ text: `${text} ${strings.settings.backupTooLarge}`, tone: 'error' });
          }
        } catch {
          // Boyut ölçülemedi: uyarısız, başarı satırı kalır.
        }
      }
    } catch (error) {
      setBackupStatus({ text: backupFailureMessage(error), tone: 'error' });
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
      setRestore({ kind: 'confirm', parsed: result });
    } else {
      setRestore({ kind: 'idle' });
      setRestoreStatus({ text: restoreErrorMessage(result.error), tone: 'error' });
    }
  }

  async function handleConfirm(parsed: ParsedBackup) {
    const next = parsed.journal;
    setRestore({ kind: 'working', parsed });
    try {
      const outcome = await restoreAndRecord(next, todayIso(new Date()), journal.replaceJournal, recordBackup);
      // Yarım kalan formlar ve içe almanın sonucu, değişen defterin yerlerine aittir.
      clearDrafts();
      clearImport();
      setRestoreStatus({
        text: restoreOutcomeMessage(outcome, summarizeJournal(next).records),
        tone: outcome === 'saved' ? 'info' : 'error',
      });
    } catch (error) {
      setRestoreStatus({ text: restoreFailureMessage(error), tone: 'error' });
    } finally {
      setRestore({ kind: 'idle' });
      // Geri yükleme yeni bir kopya bırakır (başarısız olanı da yarım kopya bırakabilir).
      reloadCopies();
    }
  }

  return (
    <Screen nav={null}>
      <ScreenHeader settings={false}>
        <h1 className="font-serif text-title font-semibold text-ink">{strings.settings.title}</h1>
      </ScreenHeader>
      <section className="flex flex-col gap-3 px-margin pb-6">
        <LabelLine heading>{strings.settings.backupLabel}</LabelLine>
        <p className={BODY}>{strings.settings.backupIntro}</p>
        <p className={BODY}>{strings.settings.backupUnencrypted}</p>
        <BackupButton
          empty={isEmptyJournal(journal.journal)}
          loading={!ready}
          disabled={!ready || busy}
          working={backupWorking}
          onBackup={() => {
            void handleBackup();
          }}
        />
        {/* Dosya okunamadıysa defter boş görünür; yedekle karşılaştırmak yanlış bilgi verir. */}
        {ready && journal.notice !== 'load-failed' ? (
          <BackupStatusLine prefs={prefs} journal={journal.journal} today={todayIso(new Date())} withLink={false} />
        ) : null}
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
            {...restorePanelInputs(restore.parsed, journal.journal)}
            working={restore.kind === 'working'}
            onConfirm={() => {
              void handleConfirm(restore.parsed);
            }}
            onCancel={() => setRestore({ kind: 'idle' })}
          />
        ) : null}
        <Status line={restoreStatus} />
        {copyCount > 0 ? (
          <Link to={COPIES_ROUTE} className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
            {strings.copies.link(copyCount)}
          </Link>
        ) : null}
      </section>
      <section className="flex flex-col gap-1 border-t border-divider px-margin pt-5 pb-5">
        <LabelLine heading>{strings.settings.exportLabel}</LabelLine>
        <Link to={EXPORT_ROUTE} className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
          {strings.exports.title}
        </Link>
      </section>
      <AppearanceSection />
      <HomeScreenSection />
      <HelpSection />
      <section className="flex flex-col gap-1 border-t border-divider px-margin pt-5 pb-5">
        <LabelLine heading>{strings.settings.sourcesLabel}</LabelLine>
        <Link to={SOURCES_ROUTE} className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
          {strings.settings.sourcesLink}
        </Link>
      </section>
      <section className="flex flex-col gap-2 border-t border-divider px-margin pt-5 pb-margin">
        <Link to={WHATS_NEW_ROUTE} className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
          {strings.settings.whatsNewLink}
        </Link>
        <LabelLine heading>{strings.settings.versionLabel}</LabelLine>
        <p className="font-sans text-meta text-ink-muted">{strings.app.versionLabel(appVersion)}</p>
        <BuildAgeLine />
        <NewVersionLink />
      </section>
    </Screen>
  );
}

// Görünüm: dokunulduğu an uygulanır ve kaydedilir; onay ya da durum metni yoktur. Ayarlar okunmadan çipler pasiftir.
function AppearanceSection() {
  const { prefs, setAppearance } = usePrefs();
  const { theme, textSize, contrast, motion } = appearanceOf(prefs);
  const text = strings.settings.appearance;
  const disabled = prefs === null;
  return (
    <section className="flex flex-col gap-5 border-t border-divider px-margin pt-5 pb-6">
      <LabelLine heading>{text.label}</LabelLine>
      <ChoiceChips
        label={text.themeLabel}
        options={THEMES}
        names={text.themes}
        value={theme}
        disabled={disabled}
        onChoose={(next) => void setAppearance({ theme: next })}
      />
      <ChoiceChips
        label={text.textSizeLabel}
        options={TEXT_SIZES}
        names={text.textSizes}
        value={textSize}
        disabled={disabled}
        onChoose={(next) => void setAppearance({ textSize: next })}
      />
      <ChoiceChips
        label={text.contrastLabel}
        options={CONTRASTS}
        names={text.contrasts}
        value={contrast}
        disabled={disabled}
        onChoose={(next) => void setAppearance({ contrast: next })}
      />
      <ChoiceChips
        label={text.motionLabel}
        options={MOTIONS}
        names={text.motions}
        value={motion}
        disabled={disabled}
        onChoose={(next) => void setAppearance({ motion: next })}
      />
    </section>
  );
}

// Yardım: kılavuz, sık sorulanlar ve ilk açılış tanıtımını yeniden gösterme.
function HelpSection() {
  const { open } = useIntro();
  const text = strings.settings.help;
  return (
    <section className="flex flex-col gap-1 border-t border-divider px-margin pt-5 pb-5">
      <LabelLine heading>{text.label}</LabelLine>
      <Link to={HELP_ROUTE} className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
        {text.guideLink}
      </Link>
      <Link to={FAQ_ROUTE} className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
        {text.faqLink}
      </Link>
      <button type="button" onClick={open} className={`self-start ${TEXT_BUTTON}`}>
        {text.introButton}
      </button>
    </section>
  );
}

// Sürümün yaşı; uygulama ağa çıkmadığı için yeni sürümü değil yalnızca bunu bilir. Eskiyen satır koyu ve kalındır:
// vurgu rengi hata ve bağlantı rengidir.
function BuildAgeLine() {
  const age = buildAge(import.meta.env.VITE_APP_BUILD_DATE, useToday());
  if (age.kind === 'hidden') {
    return null;
  }
  return age.kind === 'stale' ? (
    <p className="font-sans text-meta font-semibold text-ink">{strings.settings.staleBuild(age.days)}</p>
  ) : (
    <p className="font-sans text-meta text-ink-muted">{strings.settings.buildDate(formatDateTr(age.date))}</p>
  );
}

// "Yeni sürüme bak": "Hata bildir" gibi sistem tarayıcısında açılan dış bağlantı. Uygulama yeni sürüm olup olmadığını
// bilmez; numaraları kullanıcı karşılaştırır.
function NewVersionLink() {
  const hintId = useId();
  return (
    <>
      <a
        href={LATEST_RELEASE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-describedby={hintId}
        className="inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent active:bg-paper-alt"
      >
        {strings.settings.newVersion.link}
      </a>
      <p id={hintId} className="font-sans text-meta text-ink-muted">
        {strings.settings.newVersion.hint}
      </p>
    </>
  );
}

// Üst etiketli, tek seçimli çip grubu. Seçili çipe yeniden dokunmak bir şey yapmaz.
function ChoiceChips<T extends string>({
  label,
  options,
  names,
  value,
  disabled,
  onChoose,
}: {
  label: string;
  options: readonly T[];
  names: Readonly<Record<T, string>>;
  value: T;
  disabled: boolean;
  onChoose: (option: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <LabelLine heading={3}>{label}</LabelLine>
      <ChipGroup label={label}>
        {options.map((option) => (
          <Chip
            key={option}
            selected={option === value}
            disabled={disabled}
            onClick={() => {
              if (option !== value) {
                onChoose(option);
              }
            }}
          >
            {names[option]}
          </Chip>
        ))}
      </ChipGroup>
    </div>
  );
}

// "Yedek al": defter boşsa pasif ve altında "Yedeklenecek kayıt yok." Defter yüklenirken düğme pasif ama bu metin
// yazılmaz: yükleme bitmeden defter boş görünür, kayıt varken "kayıt yok" denmesin (F1-09).
export function BackupButton({
  empty,
  loading = false,
  disabled,
  working,
  onBackup,
}: {
  // Defterde kayıt, hedef ya da damga eşiği yok.
  empty: boolean;
  loading?: boolean;
  disabled: boolean;
  working: boolean;
  onBackup: () => void;
}) {
  return (
    <>
      <button type="button" disabled={disabled || empty} onClick={onBackup} className={`mt-2 ${PRIMARY_BUTTON}`}>
        {working ? strings.settings.backupWorking : strings.settings.backup}
      </button>
      {empty && !loading ? <p className={BODY_MUTED}>{strings.settings.backupEmpty}</p> : null}
    </>
  );
}
