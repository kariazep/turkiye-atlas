import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Chip, ChipGroup } from '../components/Chip';
import { ConfirmDelete } from '../components/ConfirmDelete';
import { FIELD_LABEL, LINE_INPUT } from '../components/fieldClasses';
import { sortKinds } from '../components/filterText';
import { FormField } from '../components/FormField';
import { JournalNotice } from '../components/JournalNotice';
import { PhoneSettingsButton } from '../components/PhoneSettingsButton';
import { useDistrictMaps } from '../components/map/useDistrictMaps';
import { Picker } from '../components/Picker';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { useAppCloseGuard } from '../components/useCloseGuard';
import { useLostFocusRescue } from '../components/useLostFocusRescue';
import { useTapGuard } from '../components/useTapGuard';
import { PLACE_KINDS } from '../data/atlas/types';
import { provinces } from '../data/provinces';
import { formatCoordinates, roundCoordinates } from '../lib/coordinates';
import {
  MAX_OWN_NAME_LENGTH,
  MAX_OWN_PLACES,
  MAX_SECTION_NOTE_LENGTH,
  entryKey,
  visitCount,
  type Journal,
  type OwnPlace,
} from '../lib/journal/model';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
import { COARSE_ACCURACY_M } from '../lib/location/controller';
import { useLocation } from '../lib/location/react';
import { Link, useNavigation } from '../lib/navigation';
import { NEW_PLACE, useOwnDrafts } from '../lib/ownDrafts';
import { platformPhoneSettings, type PhoneSettingsApi } from '../lib/phoneSettings/plugin';
import { EMPTY_OWN_FORM, ownFormOf, ownInfo, pointMismatch, pointOf, readPoint, sameNamedRecord, type OwnFormValues } from '../lib/ownForm';
import { JOURNAL_ROUTE, sectionForType, type OwnType, type Route } from '../lib/route';
import { compareTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';

const text = strings.ownPlace;
const now = () => Date.now();

const BODY = 'font-sans text-body text-ink';
const HINT = 'font-sans text-meta text-ink-muted';
const PROBLEM = 'font-sans text-meta text-ink';
const HEADING = 'font-serif text-heading font-semibold text-ink';
const BUTTON_BASE =
  'flex min-h-touch w-full items-center justify-center rounded-full px-margin py-2 font-sans text-body font-semibold';
const PRIMARY_BUTTON = `${BUTTON_BASE} bg-accent text-on-accent disabled:opacity-50`;
const OUTLINE_BUTTON = `${BUTTON_BASE} border border-accent bg-transparent text-accent active:bg-paper-alt`;
const TEXT_BUTTON = 'min-h-touch min-w-touch-min font-sans text-body font-semibold';

const OWN_TYPES: readonly OwnType[] = ['yer', 'mekan'];
const PROVINCES_BY_NAME = [...provinces].sort((a, b) => compareTr(a.name, b.name));
const EMPTY_OPTION = { value: '', text: text.notChosen };

interface OwnTarget {
  readonly type: OwnType;
  readonly id: string;
}

const recordRoute = ({ type, id }: OwnTarget, plate: number): Route => ({ name: 'record', plate, type, id });

// Kendi yerini ekleme (target yok) ve düzenleme. Telefonun konumu yalnızca buradan deftere geçebilir (içe alma dosyadaki
// noktaları yazar): konum yalnızca "Bulunduğum yeri yaz"a basınca istenir, önce taslağa girer ve ancak "Kaydet" ile, bu
// yerin bilgisi olarak yazılır.
export function OwnPlaceScreen({
  target,
  // Telefonun ayar eklentisi; testler taklidini verir. null ise (tarayıcı) ayar düğmesi çizilmez.
  phoneSettings = platformPhoneSettings(),
}: {
  target?: OwnTarget;
  phoneSettings?: PhoneSettingsApi | null;
}) {
  const journal = useReadableJournal();
  const editable = useEditableJournal();
  const own = target && journal?.own?.[entryKey(target.type, target.id)];

  if (target && journal && !own) {
    return (
      <Screen nav="journal">
        <ScreenHeader>
          <h1 className={HEADING}>{text.unnamed}</h1>
        </ScreenHeader>
        <div className="px-margin">
          <p className="font-sans text-body text-ink-muted">{text.notFound}</p>
          <Link to={JOURNAL_ROUTE} className="mt-2 inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
            {text.openJournal}
          </Link>
        </div>
      </Screen>
    );
  }
  return (
    <Screen nav="journal">
      <ScreenHeader parent={target && own && recordRoute(target, own.province)}>
        {target && !own ? null : <LabelLine>{text.label}</LabelLine>}
        <h1 className={`${HEADING} wrap-anywhere`}>{target ? (own?.name ?? text.unnamed) : text.create}</h1>
      </ScreenHeader>
      <JournalNotice />
      {journal && editable ? <OwnPlaceForm journal={journal} target={target} own={own} phoneSettings={phoneSettings} /> : null}
    </Screen>
  );
}

// Konum isteğinin bu formdaki hâli. asksPermission: basıldığında izin henüz verilmemişti.
type Locating = { readonly state: 'running'; readonly asksPermission: boolean } | { readonly state: 'failed' } | null;

interface OwnPlaceFormProps {
  journal: Journal;
  target: OwnTarget | undefined;
  // Düzenlenen yerin kayıtlı hâli.
  own: OwnPlace | undefined;
  phoneSettings: PhoneSettingsApi | null;
}

function OwnPlaceForm({ journal, target, own, phoneSettings }: OwnPlaceFormProps) {
  const { createOwn, updateOwn, deleteOwn } = useJournal();
  const { navigate, back, backTo } = useNavigation();
  const { prefill, drafts, edit, discard } = useOwnDrafts();
  const source = useAtlas();
  const { status: locationStatus, requestFresh } = useLocation();
  // Formdan çıkaran dokunuşun ikincisi (kaydetme, silme, vazgeçme) açılan ekrana düşmesin; formun koruması formla sökülür.
  const guardNextScreen = useAppCloseGuard();
  useLostFocusRescue(journal);

  const draftKey = target ? entryKey(target.type, target.id) : NEW_PLACE;
  const initial = target && own ? ownFormOf(target.type, own) : { ...EMPTY_OWN_FORM, ...prefill };
  const draft = Object.hasOwn(drafts, draftKey) ? drafts[draftKey] : undefined;
  const values = draft ?? initial;
  const [isResumed] = useState(!target && draft !== undefined);
  // Zorunlu alanlardan birine dokunuldu; ilk hâline dönse de eksiği yazar.
  const [requiredTouched, setRequiredTouched] = useState(false);

  const [locating, setLocating] = useState<Locating>(null);
  // Süren konum isteği; null ise gelecek sonuç bu forma yazılmaz.
  const waiting = useRef<object | null>(null);
  // Kaydedildi, vazgeçildi ya da silindi: ekran değişene kadar form bir şey yazmaz.
  const left = useRef(false);
  const [asking, setAsking] = useState(false);
  const isArmed = useTapGuard(asking, now, false);
  // İzin ya da konum servisi kapalıyken ayar düğmesi çizilir.
  const settingsStatus = locationStatus === 'denied' || locationStatus === 'off' ? locationStatus : null;
  const questionRef = useRef<HTMLParagraphElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const locateRef = useRef<HTMLButtonElement>(null);
  const pointInputRef = useRef<HTMLInputElement>(null);
  const focusLocate = useCallback(() => locateRef.current?.focus(), []);
  const [pointLabelId, pointInputId, pointProblemId, nameProblemId, provinceProblemId] = [useId(), useId(), useId(), useId(), useId()];

  const stopWaiting = () => {
    waiting.current = null;
    setLocating(null);
  };
  // Ekrandan çıkınca bekleyen istek sahipsiz kalır; sonucu taslağa da yazılmaz.
  useEffect(
    () => () => {
      waiting.current = null;
    },
    [],
  );

  const change = (patch: Partial<OwnFormValues>) => {
    if (!left.current) {
      if ('name' in patch || 'province' in patch) {
        setRequiredTouched(true);
      }
      edit(draftKey, initial, patch);
    }
  };
  const leave = () => {
    left.current = true;
    waiting.current = null;
    // Ekran değişene kadar form ilk hâliyle, uyarısız çizilir.
    setRequiredTouched(false);
    discard(draftKey);
  };

  const locate = () => {
    if (waiting.current) {
      return;
    }
    const request = {};
    waiting.current = request;
    setLocating({ state: 'running', asksPermission: locationStatus === 'prompt' });
    void requestFresh().then((position) => {
      if (waiting.current !== request) {
        return;
      }
      waiting.current = null;
      setLocating(position ? null : { state: 'failed' });
      if (position) {
        // Koordinat alanının yerine metin gelir; odak onda kaldıysa boşa düşmesin.
        if (document.activeElement === pointInputRef.current) {
          locateRef.current?.focus();
        }
        change({ coordinates: formatCoordinates(roundCoordinates(position)), accuracy: position.accuracy });
      }
    });
  };

  const isFull = !target && Object.keys(journal.own ?? {}).length >= MAX_OWN_PLACES;
  const info = ownInfo(values);
  const save = () => {
    if (left.current || !info) {
      return;
    }
    if (target && own) {
      guardNextScreen();
      updateOwn(target.type, target.id, info);
      leave();
      // Eski il yazılır: geçmişteki kayıt sayfasına dönülür, yeni ilin adresine kendisi geçer (OwnRecord).
      backTo(recordRoute(target, own.province));
      return;
    }
    const id = createOwn(values.type, info);
    if (id !== undefined) {
      guardNextScreen();
      leave();
      navigate(recordRoute({ type: values.type, id }, info.province), { replace: true });
    }
  };
  const cancel = () => {
    if (!left.current) {
      guardNextScreen();
      leave();
      back(target && own && recordRoute(target, own.province));
    }
  };

  // Dokunulan düğme kaybolur: soru çıkınca odak soruya, forma dönünce "Vazgeç"e gelir.
  const wasAsking = useRef(false);
  useLayoutEffect(() => {
    if (asking) {
      questionRef.current?.focus();
    } else if (wasAsking.current) {
      cancelRef.current?.focus();
    }
    wasAsking.current = asking;
  }, [asking]);

  const [districtMap] = useDistrictMaps(values.province === null ? [] : [values.province]);
  const districts = (districtMap?.districts ?? []).map(({ name }) => name).sort(compareTr);
  // Listede olmayan kayıtlı ilçe (ör. çizim okunamadı) sessizce silinmesin.
  const districtOptions = values.district === '' || districts.includes(values.district) ? districts : [values.district, ...districts];

  const twin = sameNamedRecord(source, values, target ? draftKey : null);
  const reading = readPoint(values);
  const point = pointOf(reading);
  const problem = reading && 'error' in reading ? text.point.errors[reading.error] : null;
  const mismatch = point && pointMismatch(values.province, point);
  const isPointRemoved = own?.lat !== undefined && reading === null;
  // "Kaydet" neden kapalı: eksik olan ilk alan. Hiç dokunulmamış form uyarıyla açılmaz.
  const isTouched = requiredTouched || draft !== undefined;
  const nameBlank = values.name.trim() === '';
  const nameProblem = isTouched && nameBlank ? text.nameMissing[values.type] : null;
  const provinceProblem = isTouched && !nameBlank && values.province === null ? text.provinceMissing : null;

  return (
    <div className="flex flex-col gap-5 px-margin pb-margin">
      <div inert={asking} className="flex flex-col gap-5">
        {isResumed ? <p className={BODY}>{text.resumed}</p> : null}
        {isFull ? <p className={BODY}>{text.limit(MAX_OWN_PLACES)}</p> : null}
        {target ? (
          <p className={BODY}>{text.types[target.type]}</p>
        ) : (
          <ChipGroup label={text.typeLabel}>
            {OWN_TYPES.map((type) => (
              <Chip key={type} selected={type === values.type} onClick={() => change({ type })}>
                {text.types[type]}
              </Chip>
            ))}
          </ChipGroup>
        )}
        <div className="flex flex-col gap-1">
          <FormField
            label={text.name}
            value={values.name}
            maxLength={MAX_OWN_NAME_LENGTH}
            onChange={(name) => change({ name })}
            invalid={nameProblem !== null}
            describedBy={nameProblem ? nameProblemId : undefined}
          />
          <div role="status">
            {nameProblem ? (
              <p id={nameProblemId} className={PROBLEM}>
                {nameProblem}
              </p>
            ) : null}
            {twin && values.province !== null ? (
              <>
                <p className={HINT}>{text.sameName}</p>
                <Link
                  to={{ name: 'record', plate: values.province, type: twin.type, id: twin.id }}
                  className="inline-flex min-h-touch-min min-w-touch-min items-center font-sans text-body font-semibold text-accent wrap-anywhere"
                >
                  {twin.name}
                </Link>
              </>
            ) : null}
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <Picker
            appearance="form"
            label={text.province}
            value={values.province === null ? '' : String(values.province)}
            options={[EMPTY_OPTION, ...PROVINCES_BY_NAME.map(({ plate, name }) => ({ value: String(plate), text: name }))]}
            onChange={(value) => change({ province: value === '' ? null : Number(value) })}
            invalid={provinceProblem !== null}
            describedBy={provinceProblem ? provinceProblemId : undefined}
          />
          <div role="status">
            {provinceProblem ? (
              <p id={provinceProblemId} className={PROBLEM}>
                {provinceProblem}
              </p>
            ) : null}
          </div>
        </div>
        <Picker
          appearance="form"
          label={text.district}
          value={values.district}
          options={[EMPTY_OPTION, ...districtOptions.map((name) => ({ value: name, text: name }))]}
          disabled={!districtMap}
          onChange={(district) => change({ district })}
        />
        {values.type === 'yer' ? (
          <Picker
            appearance="form"
            label={text.kind}
            value={values.kind}
            options={sortKinds(PLACE_KINDS, strings.placeKinds).map((kind) => ({ value: kind, text: strings.placeKinds[kind] }))}
            onChange={(value) => {
              const kind = PLACE_KINDS.find((item) => item === value);
              if (kind) {
                change({ kind });
              }
            }}
          />
        ) : null}
        <FormField type="note" label={text.note} value={values.note} maxLength={MAX_SECTION_NOTE_LENGTH} onChange={(note) => change({ note })} />
        <div role="group" aria-labelledby={pointLabelId} className="flex flex-col gap-2">
          <p id={pointLabelId} className={FIELD_LABEL}>
            {text.point.label}
          </p>
          <button ref={locateRef} type="button" onClick={locate} className={OUTLINE_BUTTON}>
            {text.point.locate}
          </button>
          <p className={HINT}>{text.point.storage}</p>
          {values.accuracy === null ? (
            <div className="flex flex-col">
              <label htmlFor={pointInputId} className={HINT}>
                {text.point.paste}
              </label>
              <input
                ref={pointInputRef}
                id={pointInputId}
                type="text"
                autoComplete="off"
                value={values.coordinates}
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? pointProblemId : undefined}
                onChange={(event) => {
                  // Elle yazmaya başlayan, istediği konumu beklemekten vazgeçmiştir: gelen nokta yazdığını silmesin.
                  stopWaiting();
                  change({ coordinates: event.target.value });
                }}
                className={LINE_INPUT}
              />
            </div>
          ) : null}
          {/* Canlı bölge: gelen nokta, koordinatın hatası, konumun hâli ve uyarılar değiştikçe okunur. Yalnızca değişen
              satır okunsun diye bölünür (role="status" kendiliğinden bütündür): yazarken duran hata yinelenmez. */}
          <div role="status" aria-atomic="false" className="flex flex-col gap-2">
            {values.accuracy !== null ? <p className={BODY}>{text.point.located(values.coordinates, values.accuracy)}</p> : null}
            {problem ? (
              <p id={pointProblemId} className={HINT}>
                {problem}
              </p>
            ) : null}
            {isPointRemoved ? <p className={BODY}>{text.point.removed}</p> : null}
            <LocationNote status={locationStatus} locating={locating} onPhone={phoneSettings !== null} />
            {values.accuracy !== null && values.accuracy > COARSE_ACCURACY_M ? (
              <p className={BODY}>{text.point.coarse(values.accuracy)}</p>
            ) : null}
            {mismatch === null ? null : (
              <p className={BODY}>
                {mismatch === 'none' ? text.point.noProvince : text.point.otherProvince(provinces[mismatch - 1].name)}
              </p>
            )}
          </div>
          {phoneSettings && settingsStatus ? (
            <PhoneSettingsButton
              key={settingsStatus}
              status={settingsStatus}
              settings={phoneSettings}
              onFocusedRemoval={focusLocate}
              className={`${TEXT_BUTTON} self-start text-left text-accent`}
            />
          ) : null}
          {values.coordinates === '' ? null : (
            <button
              type="button"
              onClick={() => {
                // Dokunulan düğme kaybolur.
                locateRef.current?.focus();
                stopWaiting();
                change({ coordinates: '' });
              }}
              className={`${TEXT_BUTTON} self-start text-left text-accent`}
            >
              {text.point.remove}
            </button>
          )}
        </div>
      </div>
      {asking ? (
        <div className="flex flex-col gap-2">
          <p ref={questionRef} tabIndex={-1} className={`${BODY} outline-none`}>
            {strings.formSheet.discardQuestion}
          </p>
          <button type="button" onClick={() => isArmed() && setAsking(false)} className={PRIMARY_BUTTON}>
            {strings.formSheet.backToForm}
          </button>
          <button type="button" onClick={() => isArmed() && cancel()} className={`${TEXT_BUTTON} text-accent`}>
            {strings.formSheet.discard}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <button type="button" disabled={!info || isFull} onClick={() => isArmed() && save()} className={PRIMARY_BUTTON}>
            {strings.formSheet.save}
          </button>
          <button
            ref={cancelRef}
            type="button"
            onClick={() => isArmed() && (draft ? setAsking(true) : cancel())}
            className={`${TEXT_BUTTON} text-ink-muted`}
          >
            {strings.formSheet.cancel}
          </button>
          {target && own ? (
            <ConfirmDelete
              label={text.delete}
              warning={text.deleteQuestion(own.name, visitCount(journal, target.type, target.id))}
              onDelete={() => {
                if (!left.current) {
                  guardNextScreen();
                  deleteOwn(target.type, target.id);
                  leave();
                  navigate({ name: 'province', plate: own.province, section: sectionForType(target.type) }, { replace: true });
                }
              }}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

// Konum isteği neden sonuç vermedi ya da neyi bekliyor. İzin metinleri bu ekranındır (nokta burada saklanır); konumu kapalı
// telefon ve hata metinleri Yakınımda ile ortaktır.
function LocationNote({
  status,
  locating,
  onPhone,
}: {
  status: ReturnType<typeof useLocation>['status'];
  locating: Locating;
  // Telefonda konum ayarları düğmesi vardır; kapalı konumun sözü ona göredir.
  onPhone: boolean;
}) {
  if (locating?.state === 'running') {
    return (
      <>
        {locating.asksPermission ? <p className={BODY}>{text.point.permission}</p> : null}
        <p className={BODY}>{strings.nearby.locating}</p>
      </>
    );
  }
  if (status === 'prompt') {
    return <p className={BODY}>{text.point.permission}</p>;
  }
  if (status === 'denied') {
    return <p className={BODY}>{text.point.denied}</p>;
  }
  // Başka ekrandaki isteğin hatası burada yazılmaz.
  if (status === 'off' || (status === 'error' && locating?.state === 'failed')) {
    return (
      <>
        <p className={`${BODY} font-semibold`}>{strings.nearby[status].title}</p>
        <p className={BODY}>{status === 'off' && onPhone ? text.point.offOnPhone : strings.nearby[status].body}</p>
      </>
    );
  }
  return null;
}
