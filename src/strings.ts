// Kullanıcıya görünen tüm metinler burada durur.
import type {
  Access,
  BuyKind,
  BuySourceKind,
  Duration,
  Fee,
  FoodCategory,
  Kids,
  PlaceKind,
  Priority,
  ProvinceBadge,
  RecordBadge,
  RegistrationType,
  Status,
  VenueKind,
  VenueRole,
} from './data/atlas/types';
import type { MarkState } from './components/Mark';
import type { NearbyFilters } from './data/atlas/nearby';
import { MAX_BACKUP_BYTES, type BackupError } from './lib/backup/backup';
import type { TableColumn } from './lib/export/table';
import type { JournalNotice, UndoLabel } from './lib/journal/controller';
import type { CopyKind } from './lib/journal/copies';
import type { GoalKind, JournalKeyType, ListColor } from './lib/journal/model';
import type { TripDatesProblem } from './lib/journal/tripForm';
import type { JournalList } from './lib/journalViewState';
import type { CoordinateError } from './lib/coordinates';
import { groupThousands } from './lib/distance';
import type { SkipReason } from './lib/export/pointSets';
import type { GpxError } from './lib/import/gpx';
import type { MarkAction } from './lib/map/zoom';
import type { RouteStart } from './lib/prefs/savedRoute';
import { QUIZ_LENGTH, QUIZ_MIN_PROVINCES, type QuizKind } from './lib/quiz';
import type { QuizScope } from './lib/quizState';
import type { StatusFilter } from './lib/search';
import type { MatchTier } from './lib/searchCore';
import type { OwnType, RankingKind, RecordType, Section } from './lib/route';
import {
  formatDateRangeLabelTr,
  numberPossessive,
  ordinalWord,
  partitiveDativeWord,
  placeLocative,
  toLowerTr,
  toUpperTr,
  yearAblative,
  yearGenitive,
  yearLocative,
} from './lib/turkish';

// İşaret sözcüğü: yer ve mekân "Gittim", lezzet "Yedim".
const MARK_WORDS = { yer: 'Gittim', lezzet: 'Yedim', mekan: 'Gittim' } as const satisfies Record<RecordType, string>;
const MARK_VERBS = { yer: 'gittim', lezzet: 'yedim', mekan: 'gittim' } as const satisfies Record<RecordType, string>;

// Birden çok ziyarette sayı: "2 kez".
const visitTimes = (count: number) => `${count} kez`;
// Tarihi olmayan ziyaret: satırlarda ve işaret sayfasının özetinde.
const UNKNOWN_DATE = 'Tarihi bilinmiyor';

// Onay sorularında ve formlarda geri dönen düğme.
const CANCEL = 'Vazgeç';
// Rotam'daki düğme; Ayarlar'daki yedek açıklaması da adıyla anar.
const MOVE_TO_TRIP = 'Geziye taşı';

// Beş üzerinden puan: "4/5".
const ratingOutOfFive = (rating: number) => `${rating}/5`;

// Konumun doğruluğu tam sayıyla: "12 m"; bin metreden sonra "2 km".
function accuracyText(meters: number): string {
  const rounded = Math.max(1, Math.round(meters));
  return rounded < 1000 ? `${rounded} m` : `${groupThousands(Math.round(rounded / 1000))} km`;
}

// Ayların "nisandan ekime" okunuşu için yalın, çıkma ve yönelme biçimleri (ocaktan aralığa).
const MONTH_FORMS = [
  ['ocak', 'ocaktan', 'ocağa'],
  ['şubat', 'şubattan', 'şubata'],
  ['mart', 'marttan', 'marta'],
  ['nisan', 'nisandan', 'nisana'],
  ['mayıs', 'mayıstan', 'mayısa'],
  ['haziran', 'hazirandan', 'hazirana'],
  ['temmuz', 'temmuzdan', 'temmuza'],
  ['ağustos', 'ağustostan', 'ağustosa'],
  ['eylül', 'eylülden', 'eylüle'],
  ['ekim', 'ekimden', 'ekime'],
  ['kasım', 'kasımdan', 'kasıma'],
  ['aralık', 'aralıktan', 'aralığa'],
] as const;

// Bir kez kurulur: Türkçe büyük harf yavaştır, kitap her günün başlığında ay adı yazar.
const MONTH_NAMES = MONTH_FORMS.map(([name]) => `${toUpperTr(name[0])}${name.slice(1)}`);

// Ay 1–12: "Nisan".
const monthName = (month: number) => MONTH_NAMES[month - 1];

// Takvimde günün kayıt sayısı.
const dayRecords = (count: number) => (count === 0 ? 'kayıt yok' : `${count} kayıt`);

// Hedefin türleri; düğmelerin okunuşunda da geçer.
const GOAL_NAMES = { provinces: 'Yeni il', places: 'Yeni yer', foods: 'Yeni lezzet' } as const satisfies Record<GoalKind, string>;

// Künye şeridindeki kısa metin ve ekran okuyucunun okuduğu tam cümle.
interface FactText {
  text: string;
  spoken: string;
}

// Ek bilgi satırında parçalar arasına konan ayraç.
const SEPARATOR = ' · ';

// Adresten hesaplanan yaklaşık konumun sözü. Telefonun kaba konumunu anlatan "Yaklaşık konum" ile karışmaz.
const APPROXIMATE_PLACE = 'yeri yaklaşık';
const distanceText = (distance: string, approximate: boolean) => (approximate ? `yaklaşık ${distance}` : distance);

// Haritanın sözlü açıklaması; yaklaşık konumlu kayıt varken sonuna köşeli işaret eklenir.
const LEGEND_SPOKEN = 'Boş daire gitmedim, köşesi noktalı daire istiyorum, dolu daire gittim, sayılı daire küme.';

// Kaydın türü, tabloda ve kitapta.
const RECORD_TYPES = { yer: 'Yer', lezzet: 'Lezzet', mekan: 'Mekân' } as const satisfies Record<RecordType, string>;

// Kendi eklediğin yerin etiketi; ek bilginin başında ve okunuşta da geçer.
const OWN_TAG = 'Senin eklediğin';

// Konumun ne zaman saklandığını söyleyen tek cümle; docs/KULLANIM.md'de de aynen yazar (src/lib/location/privacyText.test.ts).
const LOCATION_EXCEPTION = 'Konumun saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır.';

// Dışa verilen dosyadaki atıf ve telif yazarı.
const OSM_CONTRIBUTORS = 'OpenStreetMap katkıda bulunanlar';

// Ortak günlerin ziyaretlerini alan geziler: "Karadeniz 2026 gezisine", "Karadeniz 2026, Kapadokya gezilerine"; null
// adı henüz yazılmamış gezidir: "bu geziye".
function intoTrips(winners: readonly (string | null)[]): string {
  const names = winners.filter((name) => name !== null);
  return [
    ...(names.length < winners.length ? ['bu geziye'] : []),
    ...(names.length > 0 ? [`${names.join(', ')} ${names.length === 1 ? 'gezisine' : 'gezilerine'}`] : []),
  ].join(' ve ');
}

export const strings = {
  appName: 'Türkiye Atlası',
  separator: SEPARATOR,
  listSeparator: ', ',
  provinces: {
    title: 'İller',
    countLabel: (count: number) => `${count} İL`,
    listLabel: 'İl listesi',
    plateLabel: 'Plaka',
    // İçeriği olan ilde bölge ve kayıt sayısı: "Doğu Anadolu · 56 kayıt".
    regionWithCount: (region: string, count: number) => `${region}${SEPARATOR}${count} kayıt`,
    // İşaretli kaydı olan ilde: "Doğu Anadolu · 6/56".
    regionWithProgress: (region: string, marked: number, total: number) => `${region}${SEPARATOR}${marked}/${total}`,
  },
  nav: {
    back: 'Geri',
    mainLabel: 'Ana gezinme',
    nearby: 'Yakınımda',
    provinces: 'İller',
    map: 'Harita',
    journal: 'Defterim',
    // Her ekranın üstündeki arama düğmesinin erişilebilir adı.
    search: 'Ara',
    // Üst satırdaki dişli düğmesinin erişilebilir adı.
    settings: 'Ayarlar',
  },
  // Mesafeli ek bilgi satırı: mesafe başta, "2,3 km · Kale · Harput".
  // İlçesi yazılmamış kendi mekânının ek bilgisi (rest) boştur; ayraç yazılmaz.
  withDistance: (distance: string, rest: string) => (rest === '' ? distance : `${distance}${SEPARATOR}${rest}`),
  // Birden çok ziyareti olan kaydın ek bilgisi: "Kale · Merkez · 2 kez".
  withVisitCount: (rest: string, count: number) => (rest === '' ? visitTimes(count) : `${rest}${SEPARATOR}${visitTimes(count)}`),
  // Listenin hangi sırayla dizildiğini gösteren üst etiket.
  sortOrder: {
    byDistance: 'YAKINDAN UZAĞA',
    byName: 'ADA GÖRE',
  },
  // Sıralama listesinin görünen etiketi ve seçenekleri (il sayfası ve Ara).
  sortLabel: 'Sırala',
  sortOptions: {
    byDistance: 'Yakından uzağa',
    byName: 'Ada göre',
    byDistrict: 'İlçeye göre',
    byKind: 'Türe göre',
    byPriority: 'Önerilen önce',
    byRelevance: 'İlgiye göre',
    byProvince: 'İle göre',
  },
  // İlçe listesinin görünen etiketi ve süzgeçsiz seçeneği.
  districts: {
    label: 'İlçe',
    all: 'Tüm ilçeler',
  },
  // Liste ya da harita seçimi; label düğme grubunun erişilebilir adıdır.
  viewToggle: {
    label: 'Görünüm',
    list: 'Liste',
    map: 'Harita',
  },
  // Ortak form sayfası (FormSheet, ConfirmDelete): gezi, liste ve kendi yer.
  formSheet: {
    save: 'Kaydet',
    cancel: CANCEL,
    discardQuestion: 'Yazdıkların silinsin mi?',
    discard: 'Yazdıklarımı sil',
    backToForm: 'Forma dön',
  },
  // Günün kaydı (Yakınımda), "Bu ay" ve "Şansıma" (Ara, yazmadan önce).
  discover: {
    dailyLabel: 'GÜNÜN KAYDI',
    dailyListLabel: 'Günün kaydı',
    // Ay 1–12: "BU AY · TEMMUZ".
    monthLabel: (month: number) => `BU AY${SEPARATOR}${toUpperTr(MONTH_FORMS[month - 1][0])}`,
    showAll: (count: number) => `Tümünü gör (${count})`,
    lucky: 'Şansıma',
    luckyHint: 'Gitmediğin rastgele bir kaydı açar.',
  },
  nearby: {
    title: 'Yakınımda',
    // "20 KM İÇİNDE 14 KAYIT".
    countLabel: (radiusKm: number, count: number) => `${radiusKm} KM İÇİNDE ${count} KAYIT`,
    radiusLabel: 'Yarıçap',
    radiusOption: (radiusKm: number) => `${radiusKm} km`,
    // Grupların adları, tür etiketleri ve "Süzgeçleri sıfırla" Ara'dakilerle ortaktır (search, sections).
    statuses: {
      all: 'Hepsi',
      unvisited: 'Gitmediklerim',
      wished: 'İstediklerim',
    } satisfies Record<NearbyFilters['status'], string>,
    listLabel: 'Yakındaki kayıtlar',
    // "2,3 km · Elazığ · Gezilecek".
    rowMeta: (distance: string, provinceName: string, sectionName: string, approximate = false) =>
      `${distanceText(distance, approximate)}${SEPARATOR}${provinceName}${SEPARATOR}${sectionName}`,
    lastFix: (time: string) => `Son konum: ${time}`,
    refresh: 'Yenile',
    refreshing: 'Konum yenileniyor…',
    refreshFailed: (time: string) => `Konum yenilenemedi. Son konum: ${time}`,
    retry: 'Yeniden dene',
    coarse: 'Yaklaşık konum kullanılıyor; mesafeler kabaca doğrudur.',
    straightLine: 'Mesafeler kuş uçuşudur.',
    // Bulunulan ilin mekân listesine giden satır: "Elazığ'da 8 mekânın haritada yeri yok; …".
    unlocatedVenues: (provinceName: string, count: number) =>
      `${placeLocative(provinceName)} ${count} mekânın haritada yeri yok; burada görünmez. İlin mekânlarına git`,
    locating: 'Konum alınıyor…',
    // Telefonun ayar sayfasını açan düğmeler; kendi yerin formunda da geçer.
    openAppSettings: 'Ayarları aç',
    openLocationSettings: 'Konum ayarlarını aç',
    // "Ayarları aç"ın altında: uygulama sayfasından izne giden yol.
    appSettingsSteps: "Açılan sayfada İzinler'e, sonra Konum'a dokunup izin ver.",
    settingsFailed: 'Ayarlar açılamadı. Telefonun ayarlarından elle açabilirsin.',
    goToProvinces: 'İllere git',
    prompt: {
      title: 'Yakındaki yerleri görmek için konumunu kullan',
      body: `Konumun yalnızca uygulama açıkken kullanılır: mesafeleri hesaplamak, yerini haritada göstermek, Rotam'ı sıralamak ve Yol üstü'nde başlangıç ilini seçmek için. Uygulama, konumunu hiçbir yere göndermez; konumu telefonun kendisi hesaplar, çoğunlukla Google Play hizmetleriyle. ${LOCATION_EXCEPTION}`,
      action: 'Konumu kullan',
    },
    denied: {
      title: 'Konum izni kapalı',
      body: 'Telefonun ayarlarından Türkiye Atlası için konum iznini açarsan yakındaki yerler burada sıralanır. İzin olmadan da iller listesinden gezebilirsin.',
      action: 'Yeniden dene',
    },
    off: {
      title: 'Telefonun konumu kapalı',
      body: "Hızlı ayarlardan Konum'u açıp yeniden dene.",
      // Telefonda, altında "Konum ayarlarını aç" varken. Yakınımda dönüşte konumu kendisi alır.
      phoneBody: "Konum ayarlarından Konum'u açıp geri dön.",
      action: 'Yeniden dene',
    },
    error: {
      title: 'Konum alınamadı',
      body: 'Kapalı alanda uydu sinyali zayıf olabilir. Açık havada yeniden dene.',
      action: 'Yeniden dene',
    },
    emptyFiltered: 'Bu süzgeçle sonuç yok',
    emptyTitle: 'Bu yarıçapta kayıt yok',
    emptyBody: 'Yarıçapı genişletebilirsin.',
    // "En yakın kayıt: Harput Kalesi, 134 km".
    nearest: (name: string, distance: string, approximate = false) => `En yakın kayıt: ${name}, ${distanceText(distance, approximate)}`,
  },
  // Arayüz sözlüğündeki bölüm adları.
  sections: {
    gezilecek: 'Gezilecek',
    lezzetler: 'Lezzetler',
    mekanlar: 'Mekânlar',
    alinir: 'Ne alınır',
  } satisfies Record<Section, string>,
  province: {
    sectionsLabel: 'Bölümler',
    progress: (visited: number, places: number, tasted: number, foods: number, venuesVisited: number, venues: number) =>
      `Gezilen ${visited}/${places}${SEPARATOR}Tadılan ${tasted}/${foods}${SEPARATOR}Mekân ${venuesVisited}/${venues}`,
    // İstek varsa ilerleme satırının sonuna eklenir: " · İstek 4".
    progressWishes: (count: number) => `${SEPARATOR}İstek ${count}`,
    progressLabel: (provinceName: string) => `${provinceName} ilerlemesi`,
    whenToGo: (text: string) => `Ne zaman gidilir: ${text}`,
    // Kapak cümlesinin altındaki etiketler.
    badges: {
      'gastronomi-sehri': 'Gastronomi şehri',
      jeopark: 'İlde jeopark var',
    } satisfies Record<ProvinceBadge, string>,
    // İlçe seçeneği: "Palu (3)".
    districtOption: (district: string, count: number) => `${district} (${count})`,
    // İlçeye göre sıralamada, ilçesi yazılmamış kendi yerlerinin başlığı.
    noDistrict: 'İlçesi yazılmamış',
    // Başlıklı listede grup başlığı "PALU · 1/3", okunuşu ve grubun liste adı "Gezilecek, Palu".
    groupLabel: (name: string, marked: number, total: number) => `${toUpperTr(name)}${SEPARATOR}${marked}/${total}`,
    groupSpoken: (name: string, marked: number, total: number) => `${name}: ${total} kayıt, ${marked} işaretli`,
    groupListLabel: (sectionName: string, name: string) => `${sectionName}, ${name}`,
    // İlerleme çubuğunun altında, damgaya kalan: "Damgaya 2 yer, 1 lezzet kaldı"; tamam olan yazılmaz.
    stampLeft: (places: number, foods: number) =>
      `Damgaya ${[...(places > 0 ? [`${places} yer`] : []), ...(foods > 0 ? [`${foods} lezzet`] : [])].join(', ')} kaldı`,
    // "Damgalandı · 14.11.2026"; tarihi bilinmiyorsa yalnızca "Damgalandı".
    stamped: (date: string | undefined) => (date === undefined ? 'Damgalandı' : `Damgalandı${SEPARATOR}${date}`),
    // "Önerilen önce"de önceliği yazılmamış kayıtların grubu.
    otherPriority: 'Ötekiler',
    preparingTitle: 'Bu ilin içeriği hazırlanıyor',
    // İçeriği olan ilde bir bölüm boşsa (ör. henüz mekân eklenmemiş).
    emptySection: 'Bu bölümde henüz kayıt yok.',
    preparingBody:
      'İçerik il il ekleniyor. Hazır olduğunda Gezilecek, Lezzetler ve Mekânlar bölümleri burada açılacak.',
  },
  record: {
    addressLabel: 'ADRES',
    // Ekranda görünmez; başlıkla gezen ekran okuyucu harita bağlantılarını defterden ayırsın.
    mapsHeading: 'Harita ve yol tarifi',
    openInMaps: "Haritalar'da aç",
    openInMapsLabel: (name: string) => `${name} kaydını Google Haritalar'da aç`,
    directions: 'Yol tarifi',
    directionsLabel: (name: string) => `${name} için Google Haritalar'da yol tarifi al`,
    openInOtherMap: 'Başka harita uygulamasında aç',
    openInOtherMapLabel: (name: string) => `${name}: başka harita uygulamasında aç`,
    // "Kuş uçuşu 2,3 km".
    distance: (distance: string, approximate = false) => `Kuş uçuşu ${distanceText(distance, approximate)}`,
    // Yaklaşık konumlu mekân: satır etiketi ve uzaklık satırının altındaki açıklama.
    approximateTag: APPROXIMATE_PLACE,
    approximateNote: 'Yeri, adresindeki sokağa göre yaklaşık gösteriliyor.',
    whereToEat: 'Nerede yenir',
    noVenues: 'Bu lezzet için henüz mekân eklenmedi.',
    allVenuesClosed: 'Bu lezzetin atlastaki mekânları kapandı.',
    whereToBuy: 'Nereden alınır',
    // Lezzetin liste satırındaki ek satır; mekân adları virgülle birleşik gelir.
    whereToEatLine: (venues: string) => `Nerede yenir: ${venues}`,
    whereToBuyLine: (venues: string) => `Nereden alınır: ${venues}`,
    howToFind: 'Nasıl bulunur',
    whatToEat: 'Ne yenir',
    // Satış yerinde bağlı lezzetlerin başlığı.
    whatToBuy: 'Ne alınır',
    // Yakındaki kayıtlar bölümü; listenin adı Yakınımda'dakiyle ortaktır (nearby.listLabel).
    nearbyLabel: 'YAKINDAKİ KAYITLAR',
    // "Merkez ilçesinde 23 kayıt daha".
    moreInDistrict: (district: string, count: number) => `${district} ilçesinde ${count} kayıt daha`,
    // "1926'dan beri".
    since: (year: number) => `${yearAblative(year)} beri`,
    centenarian: 'Asırlık',
    priorities: {
      mutlaka: 'Mutlaka',
      'vakit-varsa': 'Vakit varsa',
      meraklisina: 'Meraklısına',
    } satisfies Record<Priority, string>,
    statuses: {
      kapandi: 'Kapandı',
      'gecici-kapali': 'Geçici olarak kapalı',
    } satisfies Record<Status, string>,
    // Kaydın girdiği uluslararası liste; öncelik etiketinin yanında yazar.
    badges: {
      'ab-tescil': "Avrupa Birliği'nde tescilli",
      'nuhun-ambari': "Slow Food'un Nuh'un Ambarı listesinde",
      jeopark: 'Jeopark alanında',
      'turizm-koyu': 'Turizm köyü seçilmiş',
    } satisfies Record<RecordBadge, string>,
    // Senin kapandı notun: etiket, açıklama, düğme. Kaldırılınca yalnızca ekran okuyucuya duyurulur.
    closedNote: {
      tag: 'Kapandı · senin notun',
      hint: 'Yakınımda, Nerede yenir ve rotada artık önerilmez. Ziyaretlerin durur.',
      mark: 'Kapandı olarak işaretle',
      unmark: 'Kapandı işaretini kaldır',
      unmarked: 'Kapandı işareti kaldırıldı.',
      limit: (max: number) => `En çok ${max} kayıt kapandı olarak işaretlenebilir.`,
    },
    // Künye şeridi (yer).
    factsLabel: 'Pratik bilgiler',
    bestMonthsSpoken: (months: string) => `En iyi aylar: ${months}`,
    allYearSpoken: 'her mevsim',
    // Tek ay "nisan", aralık "nisandan ekime". Aylar 1..12.
    monthRangeSpoken: (start: number, end: number) =>
      start === end ? MONTH_FORMS[start - 1][0] : `${MONTH_FORMS[start - 1][1]} ${MONTH_FORMS[end - 1][2]}`,
    durations: {
      '30dk': { text: '30 dk', spoken: 'Gezmek yaklaşık 30 dakika sürer' },
      '1sa': { text: '1 saat', spoken: 'Gezmek yaklaşık 1 saat sürer' },
      '2sa': { text: '2 saat', spoken: 'Gezmek yaklaşık 2 saat sürer' },
      'yarim-gun': { text: 'Yarım gün', spoken: 'Gezmek yaklaşık yarım gün sürer' },
      'tam-gun': { text: 'Tam gün', spoken: 'Gezmek yaklaşık tam gün sürer' },
    } satisfies Record<Duration, FactText>,
    fees: {
      ucretli: { text: 'Ücretli', spoken: 'Giriş ücretlidir' },
      ucretsiz: { text: 'Ücretsiz', spoken: 'Giriş ücretsizdir' },
    } satisfies Record<Fee, FactText>,
    museumCardAccepted: { text: 'Müzekart geçer', spoken: 'Girişte Müzekart geçer' } satisfies FactText,
    museumCardRejected: { text: 'Müzekart geçmez', spoken: 'Girişte Müzekart geçmez' } satisfies FactText,
    kids: {
      uygun: { text: 'Çocukla uygun', spoken: 'Çocukla gezmeye uygundur' },
      dikkat: { text: 'Çocukla dikkat ister', spoken: 'Çocukla gezerken dikkat ister' },
    } satisfies Record<Kids, FactText>,
    access: {
      uygun: { text: 'Erişilebilir', spoken: 'Erişilebilir bir yerdir' },
      kismen: { text: 'Kısmen erişilebilir', spoken: 'Kısmen erişilebilir bir yerdir' },
      'uygun-degil': { text: 'Erişim zor', spoken: 'Erişimi zordur' },
    } satisfies Record<Access, FactText>,
    // Lezzet bölümleri.
    ingredientsLabel: 'ANA MALZEMELER',
    originLabel: 'KÖKEN VE ADIN ÖYKÜSÜ',
    whenEatenLabel: 'NE ZAMAN YENİR',
    // "Mevsimi: Tem–Eyl".
    season: (months: string) => `Mevsimi: ${months}`,
    howEatenLabel: 'NASIL YENİR',
    variantsLabel: 'ÇEŞİTLEMELER',
    // Tescil künyesi paneli.
    registrationLabel: 'TESCİL KÜNYESİ',
    registrationRows: {
      type: 'Tür',
      no: 'Tescil no',
      date: 'Tescil tarihi',
      holder: 'Tescil ettiren',
      area: 'Coğrafi sınır',
      group: 'Ürün grubu',
    },
    // "Nereden alınır" satırındaki satış kaynağının türü.
    buySourceKinds: {
      'tescil-ettiren': 'Tescil ettiren',
      uretici: 'Üretici',
      'satis-yeri': 'Satış yeri',
      'carsi-pazar': 'Çarşı ya da pazar',
    } satisfies Record<BuySourceKind, string>,
    sourcesLabel: 'KAYNAKLAR',
    // Kaynak listesinin erişilebilir adı.
    sourcesListLabel: 'Kaynaklar',
    verifiedOn: (date: string) => `Son doğrulama: ${date}`,
    stale: 'Yeniden doğrulanacak',
    reportIssue: 'Hata bildir',
    registered: 'Coğrafi işaretli',
    registeredWithType: (type: string) => `Coğrafi işaretli (${type})`,
    notFoundTitle: 'Kayıt bulunamadı',
    notFoundBody: 'Aradığın kayıt bu ilde yok.',
    backToProvince: 'İl sayfasına dön',
  },
  // Gittim ve yedim işareti.
  mark: {
    word: MARK_WORDS,
    // Durum dairesinin erişilebilir adları: işaretsiz, istekli, gidilmiş.
    markLabel: (name: string) => `${name}: işaretle ya da İstediklerine ekle`,
    wishedLabel: (name: string) => `${name}: İstediklerinde, seçenekleri aç`,
    markedLabel: (name: string, type: RecordType) => `${name}: ${MARK_VERBS[type]} olarak işaretli, seçenekleri aç`,
    dateLabel: 'TARİH',
    // Tarihi olmayan ziyarette tarihin yerine yazılır.
    unknownDate: UNKNOWN_DATE,
    // Formda tarih alanının altındaki çip: seçiliyken ziyaretin tarihi bilinmiyordur.
    noDate: 'Tarihini hatırlamıyorum',
    // Ziyaretin gezisi; yalnızca gezi varken. İlk seçenek tarihin verdiği gezidir, yoksa undefined.
    tripLabel: 'GEZİ',
    tripByDate: (name: string | undefined) => `${name ?? 'Geziye bağlı değil'} (tarihe göre)`,
    noTrip: 'Hiçbiri',
    noteLabel: 'NOT',
    notePlaceholder: 'Kısa bir not düş',
    // İşaret sayfası.
    wish: { yer: 'Gitmek istiyorum', lezzet: 'Tatmak istiyorum', mekan: 'Gitmek istiyorum' } satisfies Record<
      RecordType,
      string
    >,
    wishedOn: (date: string) => `İstediklerinde${SEPARATOR}${date}`,
    unwish: 'İstekten çıkar',
    // "Son: 14.08.2026 · 4/5 · 2 kez"; puan yoksa ve tek ziyarette o parçalar yazılmaz. Tarihi olmayan ziyarette
    // "Tarihi bilinmiyor · 4/5 · 2 kez".
    lastVisit: (date: string | undefined, rating: number | undefined, count: number) =>
      [
        date === undefined ? UNKNOWN_DATE : `Son: ${date}`,
        ...(rating === undefined ? [] : [ratingOutOfFive(rating)]),
        ...(count > 1 ? [visitTimes(count)] : []),
      ].join(SEPARATOR),
    addAnotherVisit: 'Bir ziyaret daha ekle',
    openRecord: 'Kaydı aç',
    savedToday: 'Bugünün tarihiyle kaydedildi',
    ratingLabel: 'PUAN',
    ratingOption: (rating: number) => `${rating} puan`,
    // Yalnızca gösterilen puan dairelerinin erişilebilir adı.
    ratingValue: ratingOutOfFive,
    withLabel: 'KİMİNLE',
    whereLabel: 'NEREDE',
    markVenueToo: 'Mekânı da Gittim olarak işaretle',
    done: 'Bitti',
    deleteVisit: 'Ziyareti sil',
    deleteWarning: 'Puan ve not silinir.',
    deleteConfirm: 'Sil',
    deleteCancel: CANCEL,
    // Kayıt ayrıntısındaki Defter bölümü.
    sectionLabel: 'DEFTER',
    // "Gittim · 2 kez"; tek ziyarette yalnızca "Gittim".
    visited: (type: RecordType, count: number) =>
      count > 1 ? `${MARK_WORDS[type]}${SEPARATOR}${visitTimes(count)}` : MARK_WORDS[type],
    visitsListLabel: 'Ziyaretler',
    // Ziyaret satırında tarihin ardından yalnızca ekran okuyucuya okunur: "14.08.2026 ziyaretini düzenle".
    editVisitSpoken: 'ziyaretini düzenle',
    // Tarihi olmayan satırda: "Tarihi bilinmiyor, ziyareti düzenle".
    editUndatedVisitSpoken: ', ziyareti düzenle',
    addVisit: 'Yeni ziyaret ekle',
    again: {
      yer: 'Tekrar gider miyim?',
      lezzet: 'Tekrar yer miyim?',
      mekan: 'Tekrar gider miyim?',
    } satisfies Record<RecordType, string>,
    againYes: 'Evet',
    againNo: 'Hayır',
    tastingsLabel: 'BURADA YEDİKLERİN',
  },
  // Kutlama: işaret sayfası kapanınca ilin damgası tamamlandıysa.
  celebration: {
    title: (provinceName: string) => `${provinceName} tamam`,
    // Damga için gereken sayılar ve toplam damga: "5 yer ve 3 lezzete ulaştın. Bu, altıncı damgan."
    body: (places: number, foods: number, stamps: number) =>
      `${places} yer ve ${foods} lezzete ulaştın. Bu, ${ordinalWord(stamps)} damgan.`,
    openPassport: 'Pasaport sayfasını aç',
    close: 'Kapat',
  },
  // Geri al çubuğu.
  undo: {
    action: 'Geri al',
    visitFirst: (type: RecordType) => `${MARK_WORDS[type]} olarak işaretlendi`,
    labels: {
      'visit-added': 'Ziyaret eklendi',
      'wish-added': 'İstediklerine eklendi',
      'wish-removed': 'İstekten çıkarıldı',
      'visit-removed': 'Ziyaret silindi',
    } satisfies Record<Exclude<UndoLabel, 'visit-first'>, string>,
  },
  // İlk açılış tanıtımı.
  intro: {
    steps: [
      {
        title: '81 il cebinde',
        body: 'Gezilecek yerler, lezzetler ve mekânlar telefonunda durur; İnternet gerekmez.',
      },
      {
        title: 'Daireye dokun',
        body: 'Gittiğin yere Gittim, gitmek istediğine Gitmek istiyorum de; tarih, puan ve notun defterinde kalır.',
      },
      {
        title: 'Yedek almayı unutma',
        body: "Kayıtların yalnızca bu telefonda durur. Ayarlar'dan arada bir yedek al.",
      },
    ],
    // Görünen sayaç ve ekran okuyucuya söylenen biçimi.
    counter: (step: number) => `${step}/3`,
    counterSpoken: (step: number) => `Adım ${step} / 3`,
    skip: 'Atla',
    next: 'İleri',
    start: 'Başla',
  },
  // Boyanan Türkiye haritası.
  map: {
    title: 'Harita',
    // "12/81 İL".
    countLabel: (count: number) => `${count}/81 İL`,
    summary: (count: number) => `81 ilden ${count} tanesinde iz bıraktın.`,
    empty: 'Henüz işaretlediğin bir il yok. Gittiğin yeri ya da yediğin lezzeti işaretleyince il boyanır.',
    // İl şeklinin erişilebilir adı: "Elazığ, işaretli" ya da "Elazığ".
    provinceLabel: (name: string, visited: boolean) => (visited ? `${name}, işaretli` : name),
    source: 'Harita: Natural Earth (kamu malı)',
    prompt: 'Bir ile dokun, harita o ile yaklaşsın.',
    // Seçili il satırında ilerlemenin sonuna eklenir: " · haritada 37 kayıt".
    locatedCount: (count: number) => `${SEPARATOR}haritada ${count} kayıt`,
    openProvinceMap: 'İl haritasını aç',
    // İçeriği hazır olmayan ilde, il haritası yerine.
    openProvince: 'İl sayfasını aç',
    backToTurkey: "Türkiye'ye dön",
    // Çiplerin grup adı; üst etikette büyük harfle yazılır.
    neighbors: 'Komşu iller',
  },
  // Ana ekran widget'ının özetle giden metinleri (src/lib/widget/summary.ts); günün etiketi discover'dan, sayının okunuşu
  // map'ten gelir. Android'in kendi metinleri strings.xml'dedir.
  widget: {
    // Sayının yanında: "15 / 81", altında "ilde iz bıraktın"; küçük boyda "15 / 81 il".
    total: '/ 81',
    totalShort: '/ 81 il',
    caption: 'ilde iz bıraktın',
  },
  // Kayıtların haritası (harita bileşeni).
  mapView: {
    // Haritanın üstündeki satır: konumlu kayıtlar ve çizilen işaretler, "27 KAYIT · 6 İŞARET".
    countLabel: (records: number, marks: number) => `${records} KAYIT${SEPARATOR}${marks} İŞARET`,
    zoomOut: 'Uzaklaş',
    // Taban düğmesi: il sayfasında ve öteki haritalarda.
    wholeProvince: 'Tüm il',
    showAll: 'Tümünü göster',
    selectedLabel: 'SEÇİLİ KAYIT',
    // Seçili kaydın satırını taşıyan listenin erişilebilir adı.
    selectedListLabel: 'Seçili kayıt',
    hereLabel: (count: number) => `Bu noktada ${count} kayıt`,
    unlocated: (count: number) => `Haritada yeri yok (${count})`,
    empty: 'Bu seçimde haritada gösterilecek kayıt yok.',
    // İlçe çizimli altlığın kaynağı; il çokgenlerininki map.source'tur.
    districtSource: 'Sınırlar: © OpenStreetMap katkıda bulunanlar',
    states: { none: 'gitmedim', wished: 'istiyorum', visited: 'gittim' } satisfies Record<MarkState, string>,
    cluster: 'küme',
    mergedStops: 'birleşen duraklar',
    legendSpoken: LEGEND_SPOKEN,
    // Haritada yaklaşık konumlu kayıt varken: köşeli örneğin adı ve beş işaretli okunuş.
    approximateMark: APPROXIMATE_PLACE,
    approximateLegendSpoken: `${LEGEND_SPOKEN.slice(0, -1)}, köşeli işaret ${APPROXIMATE_PLACE}.`,
    stopLegendSpoken:
      'Boş daire gitmedim, köşesi noktalı daire istiyorum, dolu daire gittim, artı işaretli daire birleşen duraklar.',
    // İşaretlerin okunuşu: "Buzluk Mağarası, Mağara, gitmedim"; "14 kayıt, yaklaş"; "2. durak: Buzluk Mağarası";
    // "3 durak, ilki 1. durak, yaklaş".
    pinLabel: (name: string, kind: string, state: string, approximate = false) =>
      `${name}, ${kind}, ${state}${approximate ? `, ${APPROXIMATE_PLACE}` : ''}`,
    clusterActions: { zoom: 'yaklaş', list: 'listele' } satisfies Record<Exclude<MarkAction, 'select'>, string>,
    clusterLabel: (count: number, action: string) => `${count} kayıt, ${action}`,
    stopLabel: (stop: number, name: string) => `${stop}. durak: ${name}`,
    mergedStopsLabel: (count: number, first: number, action: string) => `${count} durak, ilki ${first}. durak, ${action}`,
    // Birleşen durakların işaretindeki yazı: en küçük numara ve artı.
    mergedStopsMark: (first: number) => `${first}+`,
    // Ölçek çubuğu: "500 m", "5 km".
    scale: (meters: number) => (meters < 1000 ? `${meters} m` : `${meters / 1000} km`),
  },
  // Rotam: isteklerden kurulan tek rota.
  itinerary: {
    title: 'Rotam',
    // "6 durak · kuş uçuşu 204 km"; ekranın üst etiketinde büyük harfle. Tek durakta uzaklık yoktur (null).
    summary: (stops: number, distance: string | null) =>
      `${stops} durak${distance === null ? '' : `${SEPARATOR}kuş uçuşu ${distance}`}`,
    // Harita sekmesindeki satırda, durak yokken.
    none: 'Boş',
    // Defterim'de İstediklerim'in başındaki bağlantı: "Rotam (6 durak)".
    journalLink: (stops: number) => (stops === 0 ? 'Rotam' : `Rotam (${stops} durak)`),
    startLabel: 'Başlangıç',
    starts: { here: 'Bulunduğum yer', first: 'İlk durak' } satisfies Record<RouteStart, string>,
    sort: 'Yeniden sırala',
    listLabel: 'Duraklar',
    // Durağın bir öncekine uzaklığı: "4,2 km sonra".
    leg: (distance: string) => `${distance} sonra`,
    moveUp: (name: string) => `${name}: yukarı taşı`,
    moveDown: (name: string) => `${name}: aşağı taşı`,
    openInMaps: "Google Haritalar'da aç",
    // "1. bölüm: 1 ile 10. duraklar", "2. bölüm: 11. durak".
    linkPart: (part: number, from: number, to: number) =>
      `${part}. bölüm: ${from === to ? `${to}. durak` : `${from} ile ${to}. duraklar`}`,
    addStops: 'İstediklerimden durak ekle',
    removeVisited: 'Gidilenleri çıkar',
    empty: 'Rotan boş. İstediklerinden durak ekle.',
    straightLine: 'Uzaklıklar kuş uçuşudur. Yolu ve süreyi Google Haritalar hesaplar.',
    lineNote: 'Kesikli çizgi durakları sırasıyla bağlar; yol değildir.',
    // Durak seçimi sayfası.
    sheetTitle: 'Durak seç',
    // Başlığı büyük harfle yazılır: "ROTADAKİLER".
    inRoute: 'Rotadakiler',
    add: 'Ekle',
    remove: 'Çıkar',
    addLabel: (name: string) => `${name}: rotaya ekle`,
    removeLabel: (name: string) => `${name}: rotadan çıkar`,
    close: 'Kapat',
    unlocated: 'Lezzetler ve kesin konumu olmayan mekânlar rotaya eklenemez.',
    full: (max: number) => `Rota en çok ${max} durak alır.`,
    noWishes:
      "İstediklerinde kesin konumu olan kayıt yok. Bir yerin ya da mekânın dairesine dokunup “Gitmek istiyorum”u seç.",
  },
  // Gezinin rotası (ekranın geri kalanı Rotam'la ortaktır) ve Rotam'dan geziye taşıma.
  tripRoute: {
    // Gezi sayfasındaki bağlantı; rota yoksa "Rota kur".
    open: (stops: number) => `Rotayı aç${SEPARATOR}${stops} durak`,
    create: 'Rota kur',
    empty: 'Bu gezinin rotası boş. İstediklerinden durak ekle.',
    // Kaydetme kapalıyken: durak eklenemez.
    emptyReadOnly: 'Bu gezinin rotası boş.',
    // Rotam'daki düğme ve açtığı sayfanın başlığı.
    move: MOVE_TO_TRIP,
    tooMany: (max: number) => `${max} duraktan fazla olur.`,
    close: 'Kapat',
  },
  // Yol üstü (iki il arasındaki güzergâha yakın kayıtlar). Çiplerin metinleri Yakınımda'dakilerle ortaktır.
  corridor: {
    title: 'Yol üstü',
    // Harita sekmesindeki giriş satırının ek bilgisi.
    entryMeta: 'İki il arasında, yol boyunca kayıtlar',
    // "74 KAYIT · YAKLAŞIK 636 KM".
    countLabel: (count: number, km: number) => `${count} KAYIT${SEPARATOR}YAKLAŞIK ${groupThousands(Math.round(km))} KM`,
    from: 'Nereden',
    to: 'Nereye',
    choose: 'İl seç',
    prompt: 'Nereden nereye gittiğini seç; yol boyunca atlastaki kayıtları göstereyim.',
    // Zincirdeki illerin listesinin erişilebilir adı.
    chainLabel: 'Güzergâhtaki iller',
    removeProvince: (name: string) => `${name}: güzergâhtan çıkar`,
    addProvince: 'İl ekle',
    backToSuggestion: 'Öneriye dön',
    nearLabel: 'Güzergâha yakınlık',
    nearOption: (km: number) => `${km} km`,
    // Grup başlığı "MALATYA · 8", listesinin okunuşu "Yol üstü, Malatya".
    groupLabel: (name: string, count: number) => `${toUpperTr(name)}${SEPARATOR}${count}`,
    groupListLabel: (name: string) => `Yol üstü, ${name}`,
    // "81. km · güzergâhtan 1,4 km · Tarihî alan ve yapı".
    rowMeta: (km: number, distance: string, kindName: string, approximate = false) =>
      `${km}. km${SEPARATOR}güzergâhtan ${distanceText(distance, approximate)}${SEPARATOR}${kindName}`,
    note: 'Güzergâh, il merkezlerini birleştiren çizgidir; gerçek yol değildir.',
    empty: 'Bu güzergâhta seçtiğin yakınlıkta kayıt yok.',
    widen: 'Yakınlığı 50 km yap',
  },
  journal: {
    title: 'Defterim',
    // "12 İŞARET · 4 İSTEK".
    countLabel: (marked: number, wished: number) => `${marked} İŞARET${SEPARATOR}${wished} İSTEK`,
    countersLabel: 'Sayaçlar',
    counters: {
      places: 'Yer',
      foods: 'Lezzet',
      venues: 'Mekân',
      provinces: 'İl',
      wishes: 'İstek',
    },
    // Sayaçların altındaki kutular: başlığın altındaki değer. Tarihli yıl yokken kayıt sayısı yazar (stats.recordCount);
    // geziler ve listeler yokken de "Boş".
    boxes: {
      stamps: (count: number) => `${count} damga`,
      years: (count: number) => `${count} yıl`,
      noRecords: 'Boş',
      newProvinces: (count: number) => `${count} yeni il`,
      trips: (count: number) => `${count} gezi`,
      lists: (count: number) => `${count} liste`,
      spoken: (title: string, value: string) => `${title}, ${value}`,
    },
    onThisDayLabel: 'BUGÜN GEÇMİŞTE',
    // "Bir yıl önce bugün · Elazığ", "3 yıl önce bugün · Rize".
    onThisDayMeta: (yearsAgo: number, provinceName: string) =>
      `${yearsAgo === 1 ? 'Bir' : yearsAgo} yıl önce bugün${SEPARATOR}${provinceName}`,
    // Bölüm seçicinin erişilebilir adı ve seçenekleri.
    listPickerLabel: 'Bölüm',
    lists: {
      visited: 'Gittiklerim',
      wished: 'İstediklerim',
    } satisfies Record<JournalList, string>,
    listLabel: 'İşaretlediklerin',
    // "Elazığ · Gezilecek · 14.08.2026 · 2 kez · 4/5"; tek ziyarette ve puan yoksa o parçalar yazılmaz.
    entryMeta: (provinceName: string, sectionName: string, date: string, count: number, rating: number | undefined) =>
      [
        provinceName,
        sectionName,
        date,
        ...(count > 1 ? [visitTimes(count)] : []),
        ...(rating === undefined ? [] : [ratingOutOfFive(rating)]),
      ].join(SEPARATOR),
    // "Elazığ · Gezilecek · eklendi 22.12.2026".
    wishMeta: (provinceName: string, sectionName: string, date: string) =>
      `${provinceName}${SEPARATOR}${sectionName}${SEPARATOR}eklendi ${date}`,
    wishesEmptyTitle: 'İstediklerin boş',
    wishesEmptyBody: 'Gitmek ya da tatmak istediğin kaydın dairesine dokunup listene ekle.',
    // Listede kayıt var ama seçili türde yok.
    emptyKind: 'Bu türde kayıt yok',
    emptyTitle: 'Defterin boş',
    emptyBody: 'Gittiğin yeri ya da yediğin lezzeti işaretlediğinde burada görünür.',
    goToProvinces: 'İllere git',
    notices: {
      'from-new': 'Son kayıt yarıda kesilmiş; yazılan son kopya yüklendi.',
      'from-previous': 'Kayıt dosyası son açılışta tam yazılamamış; bir önceki sağlam kopya yüklendi.',
      'corrupt-set-aside':
        'Kayıt dosyası okunamadı. Eski dosya silinmedi; Ayarlar’daki “Eski kopyalar” ekranında duruyor. Defter boş başlatıldı.',
      'load-failed': 'Kayıt dosyası okunamadı. Eski dosyaya dokunulmaması için değişiklikler kaydedilmiyor; bu sırada yaptığın işaretler kalmaz.',
      'migration-blocked':
        'Defter yeni biçime geçirilemedi: eski dosyanın kopyası yazılamadı. Kayıtların duruyor ama değişiklikler kaydedilmiyor. Uygulamayı kapatıp yeniden aç.',
    } satisfies Record<JournalNotice, string>,
    // Defterim'de, defter boşken ve okunamadığı için ayrılmış bir dosya duruyorken; altında "Eski kopyalar" bağlantısı.
    setAsideHint:
      'Daha önce okunamayan bir kayıt dosyası ayrılmıştı; defterin bu yüzden boş olabilir. Dosya “Eski kopyalar” ekranında duruyor.',
    // 'load-failed' uyarısındaki düğme ve sonuçsuz kalan denemenin durum satırı.
    retryLoad: 'Yeniden dene',
    retryLoadFailed: 'Dosya yine okunamadı.',
    saveFailed: 'Kaydedilemedi.',
    retrySave: 'Yeniden dene',
    // Kaydetme bir uyarı yüzünden kapalıyken çubuktaki düğmenin yerindeki bağlantı.
    blockedReason: "Nedeni Defterim'de",
    // Defterim'in altında Ayarlar'a giden küçük bağlantı.
    backupLink: 'Yedek al ve geri yükle',
  },
  // Pasaport ve ilin pasaport sayfası. Tarihsiz damganın altında "Tarihi bilinmiyor" yazar (mark.unknownDate).
  passport: {
    title: 'Pasaport',
    // "6/81 DAMGA".
    countLabel: (stamped: number, total: number) => `${stamped}/${total} DAMGA`,
    threshold: (places: number, foods: number) => `Damga için ${places} yer ve ${foods} lezzet.`,
    changeThreshold: 'Eşiği değiştir',
    // Bölge başlığı "İÇ ANADOLU · 2/13" ve okunuşu.
    regionLabel: (region: string, stamped: number, total: number) => `${toUpperTr(region)}${SEPARATOR}${stamped}/${total}`,
    regionSpoken: (region: string, stamped: number, total: number) =>
      `${region}: ${total} ilin ${numberPossessive(stamped)} damgalı`,
    // Başlanmış ilin hücresinde adın altı.
    placesPart: (count: number, need: number) => `Yer ${count}/${need}`,
    foodsPart: (count: number, need: number) => `Lezzet ${count}/${need}`,
    // Hücrenin okunuşu: damgalı, başlanmış, kaydı olmayan il.
    stampedSpoken: (name: string, date: string | undefined) => `${name}: damgalı, ${date ?? 'tarihi bilinmiyor'}`,
    startedSpoken: (name: string, places: string, foods: string) => `${name}: yer ${places}, lezzet ${foods}`,
    noneSpoken: (name: string) => `${name}: kaydın yok`,
    // Eşik sayfası; grup etiketi aynı zamanda grubun ekran okuyucu adıdır.
    sheet: {
      title: 'Damga eşiği',
      placesLabel: 'YER',
      foodsLabel: 'LEZZET',
      fewRecords: 'Bir ilde o kadar kayıt yoksa hepsi yeter.',
      effect: 'Eşiği yükseltirsen bazı damgalar kalkar, düşürürsen aynı tarihle geri gelir.',
      close: 'Kapat',
    },
    // İlin pasaport sayfası.
    neededLabel: 'DAMGA İÇİN',
    places: 'Yer',
    foods: 'Lezzet',
    // "6, gereken 5".
    needed: (count: number, need: number) => `${count}, gereken ${need}`,
    firstVisitLabel: 'İLK GİDİŞİN',
    // "14.11.2026 · 2 gezi günü"; ilde tarihsiz ziyaret varsa "Tarihi bilinmiyor · bilinen ilk tarih 03.05.2025 ·
    // 3 gezi günü", hiç tarihli ziyaret yoksa yalnızca "Tarihi bilinmiyor".
    firstVisit: (earliest: string | undefined, undated: boolean, tripDays: number) =>
      [
        ...(undated || earliest === undefined ? [UNKNOWN_DATE] : [earliest]),
        ...(undated && earliest !== undefined ? [`bilinen ilk tarih ${earliest}`] : []),
        ...(tripDays > 0 ? [`${tripDays} gezi günü`] : []),
      ].join(SEPARATOR),
    recordsLabel: (count: number) => `BURADA ${count} KAYDIN`,
    // "Müze · 14.11.2026".
    rowMeta: (kindName: string, date: string) => `${kindName}${SEPARATOR}${date}`,
    empty: 'Bu ilde henüz kaydın yok.',
    openProvince: 'İl sayfasını aç',
  },
  // Yıl özeti. thisYear: açık olan yıl bu yıl mı; geçmiş ve gelecek yılda yıl adıyla yazılır.
  yearSummary: {
    // "1 OCAK – 23 ARALIK"; 1 Ocak'ta yalnızca "1 OCAK".
    period: (month: number, day: number) => {
      const end = `${day} ${toUpperTr(MONTH_FORMS[month - 1][0])}`;
      return end === '1 OCAK' ? end : `1 OCAK – ${end}`;
    },
    notStarted: 'HENÜZ BAŞLAMADI',
    // Yıl çiplerinin erişilebilir adı.
    yearsLabel: 'Yıl',
    mapSpoken: (year: number, provinces: number) => `${year} haritası: ${provinces} il`,
    // "Bu yıl 10 ile gittin; sekizine ilk kez."
    provinces: (year: number, thisYear: boolean, count: number, newCount: number) => {
      const visited = `${thisYear ? 'Bu yıl' : yearLocative(year)} ${count} ile gittin`;
      if (newCount === 0) {
        return `${visited}.`;
      }
      if (count === 1) {
        return `${visited}, ilk kez.`;
      }
      return `${visited}; ${newCount === count ? 'hepsine' : partitiveDativeWord(newCount)} ilk kez.`;
    },
    tripDays: 'Gezi günü',
    stampsLabel: (year: number, thisYear: boolean) => (thisYear ? 'BU YILIN DAMGALARI' : `${toUpperTr(yearGenitive(year))} DAMGALARI`),
    // Damga ızgarasının ekran okuyucu adı.
    stampsListLabel: 'Damgalar',
    firstLabel: 'YILIN İLK KAYDI',
    lastLabel: 'YILIN SON KAYDI',
    topRatedLabel: 'EN YÜKSEK PUANLARIN',
    // "Sivas · 22.04.2026"; puanlı satırda "5/5 · Sivas · 22.04.2026".
    rowMeta: (provinceName: string, date: string, rating?: number) =>
      [...(rating === undefined ? [] : [ratingOutOfFive(rating)]), provinceName, date].join(SEPARATOR),
    monthsLabel: 'AYLAR',
    monthName,
    monthCount: (count: number) => `${count} kayıt`,
    emptyThisYear: 'Bu yıl henüz kaydın yok.',
    emptyPastYear: 'Bu yılda kaydın yok.',
  },
  // Gezi kitabı ve yazdırma.
  book: {
    label: 'GEZİ KİTABIM',
    // Yıl kitabını yazdırma işinin adı; gezinin kitabında gezinin adıdır.
    jobName: (year: string) => `Türkiye Atlası ${year}`,
    credit: 'Türkiye Atlası uygulamasındaki defterimden',
    // Gezi kitabının kapağındaki haritanın okunuşu (yılınki: yearSummary.mapSpoken).
    tripMapSpoken: (name: string, provinces: number) => `${name} haritası: ${provinces} il`,
    // Gezi kitabının kapağındaki damgaların okunuşu: "Damgalar: Trabzon, Rize".
    tripStampsSpoken: (provinceNames: readonly string[]) => `Damgalar: ${provinceNames.join(', ')}`,
    // "12 – 16 TEMMUZ 2026": gezi kitabının kapağında ve bölümün üst etiketinde.
    dates: (start: string, end: string) => formatDateRangeLabelTr(start, end, monthName),
    // Yıl kitabının kapağında: hangi yılda olduğu bilinmeyen ziyaretler.
    undated: (visits: number) => `Tarihi bilinmeyen ${visits} ziyaret kitapta yok.`,
    // Bölümün üst etiketi: "GEZİ · 12 – 16 TEMMUZ 2026"; aralığı yazılmamış gezide "GEZİ". Geziye bağlı olmayan günler ay
    // ay toplanır.
    tripKicker: (dates: string | undefined) => (dates === undefined ? 'GEZİ' : `GEZİ${SEPARATOR}${dates}`),
    looseKicker: 'GEZİYE BAĞLI DEĞİL',
    // Gün başlığı: "12 Temmuz · Trabzon"; yılı kitabın başka yerinden anlaşılmıyorsa "12 Temmuz 2026 · Trabzon".
    day: (day: number, month: number, year: number | undefined, provinceName: string) =>
      `${day} ${monthName(month)}${year === undefined ? '' : ` ${year}`}${SEPARATOR}${provinceName}`,
    // Satırın ek bilgisi: "Yer · Maçka", "Lezzet"; kendi yerinde ilçe yerine etiketi, "Yer · Senin eklediğin".
    rowMeta: (type: RecordType, isOwn: boolean, district: string | undefined) =>
      [RECORD_TYPES[type], ...(isOwn ? [OWN_TAG] : district === undefined ? [] : [district])].join(SEPARATOR),
    // Kitabın sonundaki künye. narrative: atlasın anlatımı da basıldı.
    colophon: (narrative: boolean) =>
      [
        'Türkiye Atlası uygulamasından üretildi. Notlar ve puanlar bana aittir.',
        ...(narrative ? ["Yer ve lezzet anlatımları Türkiye Atlası'ndandır, CC BY-NC-SA 4.0 lisanslıdır."] : []),
        'İl sınırları: Natural Earth (kamu malı).',
      ].join(' '),
    // Yıl özetindeki ve gezi sayfasındaki düğme.
    fromSection: 'Kitabını hazırla',
    // Neyin basılacağını seçen anahtarlar; açıklama, anahtarın durumuna göre değişir.
    notes: 'Notlarım',
    notesOn: (count: number) => `${count} notun kitaba girer`,
    notesOff: 'Notların kitaba girmez',
    companions: 'Kiminle',
    companionsOn: (visits: number) => `${visits} ziyarette yazılı`,
    companionsOff: 'Kiminle bilgisi kitaba girmez',
    narrative: 'Atlasın anlatımı',
    narrativeOn: 'Kayıtların kısa anlatımı da basılır',
    narrativeOff: 'Yalnızca kendi yazdıkların basılır',
    print: 'Yazdır ya da PDF kaydet',
    hint: 'Yazdırma ekranında yazıcı yerine “PDF olarak kaydet”i seç.',
    opened: 'Yazdırma ekranı açıldı.',
    failed: 'Yazdırma ekranı açılamadı. Telefonunda yazdırma hizmeti kapalı olabilir.',
    // Ekranın kodu yüklenemedi.
    loadFailed: 'Dosya hazırlanamadı. Yeniden dene.',
  },
  // Yıllık hedef: yıl özetindeki bölüm ve hedef sayfası.
  goal: {
    label: 'HEDEFİN',
    set: 'Hedef koy',
    change: 'Hedefi değiştir',
    names: GOAL_NAMES,
    // "8/10"; hedef aşılırsa "12/10".
    progress: (value: number, goal: number) => `${value}/${goal}`,
    reached: 'Hedef tamam',
    sheet: {
      title: (year: number) => `${year} hedefin`,
      none: 'Yok',
      increase: (kind: GoalKind) => `${GOAL_NAMES[kind]} hedefini artır`,
      decrease: (kind: GoalKind) => `${GOAL_NAMES[kind]} hedefini azalt`,
      close: 'Kapat',
    },
  },
  trips: {
    title: 'Geziler',
    // "3 GEZİ · 19 GEZİ GÜNÜ"; sıfır olan parça yazılmaz.
    countLabel: (trips: number, days: number) =>
      [...(trips > 0 ? [`${trips} GEZİ`] : []), ...(days > 0 ? [`${days} GEZİ GÜNÜ`] : [])].join(SEPARATOR),
    empty: 'Henüz gezin yok. Bir ad ve tarih aralığı yaz; o günlerin kayıtları kendiliğinden gelir.',
    // Kaydetme kapalıyken: gezi eklenemez.
    emptyReadOnly: 'Henüz gezin yok.',
    create: 'Yeni gezi',
    limit: (max: number) => `En çok ${max} gezi eklenebilir.`,
    // Çizelgenin bölümleri (yıllar dışında) ve satırlarının parçaları: "12 – 16.07.2026 · 3 il · 18 kayıt",
    // "10 – 11.04.2027 · rotada 5 durak", "Gaziantep · 13 kayıt · geziye bağlı değil".
    plannedLabel: 'PLANLADIKLARIN',
    undatedLabel: 'TARİHİ YAZILMAMIŞ',
    provinceCount: (count: number) => `${count} il`,
    recordCount: (count: number) => `${count} kayıt`,
    noRecords: 'kayıt yok',
    routeStops: (count: number) => `rotada ${count} durak`,
    noRoute: 'rota yok',
    loose: 'geziye bağlı değil',
    // Bağlı olmayan gün satırının okunuşu.
    makeTrip: (dates: string, provinces: string, records: string) => `${dates}, ${provinces}, ${records}: gezi yap`,
    showMore: (count: number) => `${count} satır daha göster`,
    calendar: {
      // Görünüm düğmeleri.
      timeline: 'Çizelge',
      calendar: 'Takvim',
      monthTitle: (month: number, year: number) => `${monthName(month)} ${year}`,
      previousMonth: 'Önceki ay',
      nextMonth: 'Sonraki ay',
      year: 'Yıl',
      weekdays: ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'],
      legend: 'Dolu gün: kaydın var. Alt çizgi: gezi günü.',
      undated: (count: number) => `Tarihi bilinmeyen ${count} kaydın takvimde görünmez.`,
      // Gün düğmesinin okunuşu: "14 Temmuz 2026, 8 kayıt, Karadeniz 2026".
      daySpoken: (day: number, month: number, year: number, records: number, trips: readonly string[]) =>
        [`${day} ${monthName(month)} ${year}`, dayRecords(records), ...trips].join(', '),
      // Günün bölümü: "14 TEMMUZ · KARADENİZ 2026"; açılınca duyurulan "14 Temmuz, 8 kayıt".
      dayLabel: (day: number, month: number, trips: readonly string[]) =>
        toUpperTr([`${day} ${monthName(month)}`, ...(trips.length > 0 ? [trips.join(', ')] : [])].join(SEPARATOR)),
      dayAnnounced: (day: number, month: number, records: number) => `${day} ${monthName(month)}, ${dayRecords(records)}`,
      rowMeta: (provinceName: string, kindName: string) => `${provinceName}${SEPARATOR}${kindName}`,
      emptyDay: 'Bu gün kaydın yok.',
    },
    // Gezi sayfası.
    noDates: 'TARİHİ YOK',
    edit: 'Düzenle',
    // Yüklenirken ve kimliği bilinmeyen gezide başlık.
    unnamed: 'Gezi',
    notFound: 'Bu gezi bulunamadı.',
    openTrips: "Geziler'i aç",
    days: 'Gün',
    // Gün bölümünün başlığı: "1. GÜN · 12.07.2026 · TRABZON"; gezinin aralığı dışındaki günde "20.07.2026 · RİZE".
    // En çok üç il adı yazılır.
    dayLabel: (dayOfTrip: number | undefined, date: string, provinceNames: readonly string[]) => {
      const names = provinceNames.slice(0, 3).map(toUpperTr).join(', ');
      const rest = provinceNames.length - 3;
      return [
        ...(dayOfTrip === undefined ? [] : [`${dayOfTrip}. GÜN`]),
        date,
        rest > 0 ? `${names} ve ${rest} il daha` : names,
      ].join(SEPARATOR);
    },
    unknownDayLabel: 'TARİHİ BİLİNMEYEN',
    noVisits: 'Bu gezide henüz kaydın yok.',
    // Tarihsiz ziyaretleri bağlama: düğme ve açtığı sayfanın başlığı aynıdır.
    undatedTitle: 'Tarihsiz ziyaret ekle',
    // Başlığı büyük harfle yazılır: "BU GEZİDEKİLER".
    linked: 'Bu gezidekiler',
    link: 'Ekle',
    unlink: 'Çıkar',
    linkLabel: (name: string) => `${name}: geziye ekle`,
    unlinkLabel: (name: string) => `${name}: geziden çıkar`,
    // Aynı kaydın notsuz tarihsiz ziyaretlerini ayırır.
    visitNumber: (number: number) => `${number}. ziyaret`,
    noneToLink: 'Bağlanacak tarihsiz ziyaret kalmadı.',
    close: 'Kapat',
    form: {
      editTitle: 'Geziyi düzenle',
      name: 'AD',
      start: 'BAŞLANGIÇ',
      end: 'BİTİŞ',
      note: 'NOT',
      nameMissing: 'Geziye bir ad yaz.',
      clearDates: 'Tarihleri kaldır',
      datesProblems: {
        incomplete: 'İki tarihi de yaz ya da ikisini de boş bırak.',
        reversed: 'Bitiş, başlangıçtan önce olamaz.',
        'too-long': 'Bir gezi en çok 366 gün olabilir.',
        outside: 'Yıl 1900 ile 2100 arasında olmalı.',
      } satisfies Record<TripDatesProblem, string>,
      // Tarihlerin altında: kaydedilince geziye girecek ziyaretler ve başka gezilerle ortak günler.
      visits: (count: number) =>
        count === 0 ? 'Bu günlerde ziyaretin yok.' : `Bu günlerde ${count} ziyaretin var; geziye kendiliğinden girer.`,
      overlap: (name: string, days: number, winners: readonly (string | null)[]) =>
        `${name} ile ${days} ortak gün var; ${days === 1 ? 'o günün' : 'o günlerin'} ziyaretleri ${intoTrips(winners)} girer.`,
      delete: 'Geziyi sil',
      deleteWarning: 'Ziyaretlerin ve puanların durur; gezinin adı, notu ve rotası silinir.',
    },
  },
  // Listelerim, liste sayfası, liste formu ve kayıt sayfasındaki "LİSTELERİN" bölümü.
  lists: {
    title: 'Listelerim',
    countLabel: (count: number) => `${count} LİSTE`,
    empty: 'Henüz listen yok. Kayıtlarını “Çocuklarla” ya da “Kebaplarım” gibi adlarla topla.',
    // Kaydetme kapalıyken: liste ve öğesi eklenemez.
    emptyReadOnly: 'Henüz listen yok.',
    // Satırın ek bilgisi: "7 kayıt · 5 il", tek ilde "5 kayıt · Elazığ"; kaydı yoksa "Boş".
    summary: (count: number, provinces: number, firstProvince: string) =>
      `${count} kayıt${SEPARATOR}${provinces === 1 ? firstProvince : `${provinces} il`}`,
    // Sıralaması olan listenin satırı: "7 kayıt · 5 il · sıralı".
    rankedSummary: (summary: string) => `${summary}${SEPARATOR}sıralı`,
    againSummary: (count: number) => `${count} kayıt${SEPARATOR}“Evet” dediklerin`,
    noRecords: 'Boş',
    readyLabel: 'HAZIR LİSTELER',
    readyListLabel: 'Hazır listeler',
    // Tekrar sorusuna "Evet" denmiş kayıtların hazır listesi.
    again: 'Tekrar giderim',
    againEmpty: 'Bir ziyarette “Tekrar gider miyim?” sorusuna “Evet” deyince kayıt burada görünür.',
    // Kendi eklediğin yerlerin hazır listesi: "3 kayıt".
    ownPlaces: 'Kendi yerlerin',
    ownPlacesSummary: (count: number) => `${count} kayıt`,
    ownPlacesEmpty: 'Atlasta olmayan bir yeri kendin ekleyebilirsin.',
    create: 'Yeni liste',
    limit: (max: number) => `En çok ${max} liste eklenebilir.`,
    // Liste sayfası: "7 KAYIT · 4'Ü GİDİLMİŞ".
    recordsLabel: (count: number, visited: number) => `${count} KAYIT${SEPARATOR}${toUpperTr(numberPossessive(visited))} GİDİLMİŞ`,
    ownEmpty: 'Bu liste boş. Bir kaydın sayfasında “Listeye ekle”ye dokun.',
    ownEmptyReadOnly: 'Bu liste boş.',
    edit: 'Düzenle',
    // Yüklenirken ve kimliği bilinmeyen listede başlık.
    unnamed: 'Liste',
    notFound: 'Bu liste bulunamadı.',
    openLists: "Listelerim'i aç",
    form: {
      editTitle: 'Listeyi düzenle',
      name: 'AD',
      color: 'RENK',
      nameMissing: 'Listeye bir ad yaz.',
      nameTaken: 'Bu adda bir listen var.',
      delete: 'Listeyi sil',
      deleteWarning: 'Kayıtların ve ziyaretlerin durur; yalnızca liste silinir.',
      deleteRankedWarning: 'Kayıtların ve ziyaretlerin durur; liste ve sıralaması silinir.',
    },
    colors: {
      navy: 'Lacivert',
      pine: 'Çam yeşili',
      mustard: 'Hardal',
      purple: 'Mor',
      teal: 'Turkuaz',
      brown: 'Kahve',
    } satisfies Record<ListColor, string>,
    // Kayıt sayfasındaki bölüm ve seçim sayfası.
    sectionLabel: 'LİSTELERİN',
    sheetTitle: 'Listelerin',
    addToList: 'Listeye ekle',
    editLists: 'Listelerini düzenle',
    full: (max: number) => `Liste dolu (${max} kayıt).`,
    close: 'Kapat',
  },
  // Sıralama: soru ve sonuç ekranı, Listelerim'deki "SIRALAMALARIN" ve kapsam seçimi.
  ranking: {
    sectionLabel: 'SIRALAMALARIN',
    listLabel: 'Sıralamaların',
    // "8 kaydın 8'i sıralı".
    progress: (count: number, ranked: number) => `${count} kaydın ${numberPossessive(ranked)} sıralı`,
    create: 'Yeni sıralama',
    kindsLabel: 'Türler',
    recordCount: (count: number) => `${count} kayıt`,
    close: 'Kapat',
    // Liste sayfasında.
    open: 'Sırala',
    // "KEBAPLARIM · 2. SORU, EN ÇOK 3".
    questionLabel: (scope: string, question: number, max: number) => `${toUpperTr(scope)}${SEPARATOR}${question}. SORU, EN ÇOK ${max}`,
    question: 'Hangisi daha iyiydi?',
    // Kaydın ek bilgisi "Erzurum · 5/5 · 11.08.2025"; puan yoksa o parça yazılmaz. Düğmenin okunuşu:
    // "Oltu Cağ Kebabı, Erzurum, 5 puan, 11.08.2025"; kendi yerinde "Dedemin bağı, Senin eklediğin, Elazığ, …".
    recordMeta: (provinceName: string, rating: number | undefined, date: string) =>
      [provinceName, ...(rating === undefined ? [] : [ratingOutOfFive(rating)]), date].join(SEPARATOR),
    recordSpoken: (name: string, provinceName: string, rating: number | undefined, date: string, isOwn = false) =>
      [name, ...(isOwn ? [OWN_TAG] : []), provinceName, ...(rating === undefined ? [] : [`${rating} puan`]), date].join(', '),
    equal: 'Eşit',
    later: 'Sonra devam et',
    currentLabel: 'ŞİMDİKİ SIRA',
    topLabel: 'İLK 10',
    showAll: 'Hepsini göster',
    waiting: (count: number) => `${count} kayıt sırada değil`,
    resume: 'Sıralamaya devam et',
    askAgain: 'Yerini yeniden sor',
    askAgainSpoken: (name: string) => `${name}: Yerini yeniden sor`,
    delete: 'Sıralamayı sil',
    deleteWarning: 'Yalnızca sıra silinir; kayıtların ve puanların durur.',
    // Neden sıralanamadığı.
    obstacles: {
      mixed: 'Bu listede birden çok tür var.',
      few: 'Sıralamak için aynı türden en az iki kaydın olmalı.',
    },
    // Sıralamanın adı: türün çoğulu.
    places: {
      kale: 'Kaleler',
      cami: 'Camiler',
      kilise: 'Kiliseler ve sinagoglar',
      turbe: 'Türbeler',
      muze: 'Müzeler',
      magara: 'Mağaralar',
      gol: 'Göller',
      baraj: 'Barajlar',
      kopru: 'Köprüler',
      kaplica: 'Kaplıcalar',
      kayak: 'Kayak merkezleri',
      'tarihi-alan': 'Tarihî alanlar ve yapılar',
      doga: 'Doğa',
      kule: 'Kuleler ve fenerler',
      anit: 'Anıtlar ve şehitlikler',
      carsi: 'Çarşılar, hanlar ve pazarlar',
      koy: 'Köyler ve tarihî yerleşimler',
      park: 'Parklar ve bahçeler',
      seyir: 'Seyir noktaları',
    } satisfies Record<Extract<RankingKind, { kind: 'yer' }>['sub'], string>,
    foods: {
      yemek: 'Yemekler',
      corba: 'Çorbalar',
      ekmek: 'Ekmekler',
      tatli: 'Tatlılar',
      peynir: 'Peynir ve süt ürünleri',
      meyve: 'Meyveler',
      icecek: 'İçecekler',
      'sebze-bakliyat': 'Sebze, bakliyat ve tahıl',
      kiler: 'Kiler',
      bal: 'Ballar',
      kuruyemis: 'Kuruyemiş ve çerez',
      'et-balik': 'Et ve balık ürünleri',
    } satisfies Record<Extract<RankingKind, { kind: 'lezzet' }>['sub'], string>,
  },
  // Atlasta olmayan bir yeri kendi defterine ekleme.
  ownPlace: {
    label: 'KENDİ YERİN',
    create: 'Yeni yer',
    // Yüklenirken ve bilinmeyen kimlikte başlık.
    unnamed: 'Kendi yerin',
    notFound: 'Bu yer bulunamadı.',
    openJournal: "Defterim'i aç",
    resumed: 'Yarım kalan yerin duruyor.',
    limit: (max: number) => `En çok ${max} yer eklenebilir.`,
    typeLabel: 'Kaydın türü',
    types: { yer: 'Gezilecek yer', mekan: 'Mekân' } satisfies Record<OwnType, string>,
    name: 'AD',
    // "Kaydet" kapalıyken eksik olan ilk alan.
    nameMissing: { yer: 'Yere bir ad yaz.', mekan: 'Mekâna bir ad yaz.' } satisfies Record<OwnType, string>,
    provinceMissing: 'İlini seç.',
    sameName: 'Bu ilde bu adda bir kayıt var.',
    province: 'İL',
    district: 'İLÇE',
    // İl ve ilçe listelerinin boş seçeneği.
    notChosen: 'Seçilmedi',
    kind: 'TÜR',
    note: 'NOT',
    point: {
      label: 'HARİTADAKİ YERİ (İSTEĞE BAĞLI)',
      locate: 'Bulunduğum yeri yaz',
      storage: "Yalnızca bu yer için, Kaydet'e basınca defterine yazılır; yedeğe de girer.",
      permission: 'Bulunduğun noktayı yazmak için konum izni gerekir.',
      denied: 'Konum izni kapalı. Telefonun ayarlarından açabilir ya da koordinat yapıştırabilirsin.',
      paste: 'ya da koordinat yapıştır: 38.44512, 39.31240',
      // Telefonda konum servisi kapalıyken: form noktayı kendiliğinden yazmaz, düğmeye yeniden basılır.
      offOnPhone: "Konum ayarlarından Konum'u açıp geri dön, sonra “Bulunduğum yeri yaz”a dokun.",
      // Telefonun verdiği nokta: "38.44512, 39.31240 · yaklaşık 12 m".
      located: (coordinates: string, accuracy: number) => `${coordinates}${SEPARATOR}yaklaşık ${accuracyText(accuracy)}`,
      coarse: (accuracy: number) =>
        `Konum kaba (yaklaşık ${accuracyText(accuracy)}). Açık havada yeniden dene ya da böyle bırak.`,
      remove: 'Konumu sil',
      // Kayıtlı konumu olan yer düzenlenirken alan boşalınca.
      removed: 'Konumsuz yer haritada ve rotalarda görünmez; durağı olduğu rotadan da çıkar.',
      errors: {
        link: "Bağlantı açılamıyor: uygulamanın internet izni yok. Google Haritalar'da yere uzun bas, çıkan koordinatı yapıştır.",
        unreadable: 'Koordinat anlaşılmadı. Örnek: 38.44512, 39.31240',
        outside: "Bu nokta Türkiye'nin dışında.",
      } satisfies Record<CoordinateError, string>,
      otherProvince: (provinceName: string) => `Bu nokta haritada ${placeLocative(provinceName)} görünüyor.`,
      noProvince: 'Bu nokta haritada hiçbir ile düşmüyor.',
    },
    // Kayıt sayfasındaki etiket; liste satırlarında ek bilginin başı.
    tag: OWN_TAG,
    edit: 'Düzenle',
    // Giriş yerleri: il sayfası ve "Kendi yerlerin"; Ara.
    add: 'Kendi yerini ekle',
    addFromSearch: 'Kendi yerin olarak ekle',
    delete: 'Bu yeri sil',
    // Ziyaret yoksa ortadaki cümle yazılmaz.
    deleteQuestion: (name: string, visits: number) =>
      `${name} silinsin mi? ${visits > 0 ? `${visits} ziyaretin, puanın ve notun da silinir. ` : ''}Geri alınamaz.`,
  },
  // Başka bir uygulamanın GPX dosyasındaki noktaları kendi yerlerine ekleme: dışa aktarma ekranının bölümü ve ekranı.
  importPlaces: {
    // Dosyada adı yazmayan nokta.
    unnamed: 'Adsız nokta',
    section: {
      label: 'İÇE AL',
      intro: 'Başka bir harita uygulamasından aldığın GPX dosyasındaki noktaları kendi yerlerine ekle.',
      choose: 'GPX dosyası seç',
      reading: 'Dosya okunuyor…',
      // Kaydetme kapalıyken düğmenin yerinde.
      blocked: 'Değişiklikler şu an kaydedilemediği için yer eklenemiyor. Uygulamayı kapatıp yeniden aç.',
    },
    errors: {
      'too-large': 'Dosya çok büyük; en çok 2 MB olabilir.',
      'too-many-points': 'Dosyada çok fazla nokta var; en çok 2.000 olabilir.',
      'not-gpx': 'Bu bir GPX dosyası değil.',
      malformed: 'Dosya bozuk ya da yarım; okunamadı.',
      'no-points': 'Bu dosyada nokta yok.',
      'tracks-only': 'Bu dosyada yalnızca rota ya da iz var; tek tek nokta yok.',
    } satisfies Record<GpxError, string>,
    title: 'Yer ekle',
    // "KAYDETTİKLERİM.GPX · 12 NOKTA".
    fileLabel: (fileName: string, points: number) => `${fileName}${SEPARATOR}${points} NOKTA`,
    // Dosya seçilmemişken; altında dışa aktarma ekranına bağlantı.
    noFile: 'Önce bir dosya seç.',
    intro: 'Seçtiklerin “Kendi yerlerin”e eklenir.',
    // Çiplerin altında: “Gezilecek yer” mi “Mekân” mı olduğu, eklenen yerin formunda değişmez.
    typeHint: 'Hepsi bu türde eklenir; bunu sonra değiştiremezsin.',
    // Defterde hiç yer kalmadıysa ownPlace.limit yazılır.
    limit: (max: number, left: number) => `En çok ${max} yer eklenebilir; ${left} yer daha ekleyebilirsin.`,
    selectAll: 'Hepsini seç',
    selectNone: 'Hiçbirini seçme',
    listLabel: 'Dosyadaki noktalar',
    // Satırın ek bilgisi: "Elazığ, Sivrice", "Elazığ. Atlasta var".
    place: (provinceName: string, district: string) => `${provinceName}, ${district}`,
    noted: (provinceName: string, note: string) => `${provinceName}. ${note}`,
    inAtlas: 'Atlasta var',
    inOwn: 'Kendi yerlerinde var',
    near: (distance: string, name: string) => `${distance} yakınında: ${name}`,
    atBorder: 'Sınırda; ilini kontrol et',
    outside: "Türkiye'nin dışında, eklenemez",
    showMore: (points: number) => `${points} nokta daha göster`,
    add: (places: number) => (places === 0 ? 'Yer seç' : `${places} yeri ekle`),
    cancel: CANCEL,
    // Ekledikten sonra.
    added: (places: number) => `${places} yer eklendi.`,
    openOwn: "Kendi yerlerin'i aç",
    // Sonucun ekranından çıkınca, “GPX dosyası seç”in altında.
    showAdded: (places: number) => `Son eklediğin ${places} yeri gör`,
    undo: (places: number) => `Bu ${places} yeri geri al`,
    // "7 yer geri alındı. Bu arada kullandığın 2 yer kaldı."; kalan yoksa ikinci cümle yazılmaz.
    undone: (removed: number, kept: number) =>
      `${removed} yer geri alındı.${kept > 0 ? ` Bu arada kullandığın ${kept} yer kaldı.` : ''}`,
  },
  // İstatistik; tür adları placeKinds ve foodCategories'ten gelir.
  stats: {
    title: 'İstatistik',
    // "113 KAYIT · 15 İL".
    countLabel: (records: number, provinces: number) => `${records} KAYIT${SEPARATOR}${provinces} İL`,
    yearsLabel: 'YILLARA GÖRE',
    undated: 'Tarihi bilinmeyen',
    // "8 yeni il · 37 yer · 25 lezzet · 2 mekân"; sıfır olan parça yazılmaz.
    breakdown: ({ newProvinces = 0, places, foods, venues }: { newProvinces?: number; places: number; foods: number; venues: number }) =>
      [
        ...(newProvinces > 0 ? [`${newProvinces} yeni il`] : []),
        ...(places > 0 ? [`${places} yer`] : []),
        ...(foods > 0 ? [`${foods} lezzet`] : []),
        ...(venues > 0 ? [`${venues} mekân`] : []),
      ].join(SEPARATOR),
    regionsLabel: 'BÖLGELERE GÖRE GİTTİĞİN İL',
    placeKindsLabel: 'YER TÜRLERİ',
    foodCategoriesLabel: 'LEZZET TÜRLERİ',
    // "9/103"; satır "Kale, 9/103" okunur.
    share: (count: number, total: number) => `${count}/${total}`,
    spokenSeparator: ', ',
    topProvincesLabel: 'EN ÇOK KAYDIN OLAN İL',
    recordCount: (count: number) => `${count} kayıt`,
    empty: 'İşaretledikçe burada sayılar birikir.',
  },
  // Paylaşım kartı: görselin içindeki yazılar ve görselin okunuşu.
  card: {
    // "81 İLİN 15'İ".
    mapKicker: (provinces: number) => `81 İLİN ${toUpperTr(numberPossessive(provinces))}`,
    mapTitle: 'Haritam',
    mapNote: 'Boyalı iller: gittiklerim.',
    yearKicker: 'YILIM',
    yearNote: (year: number) => `Boyalı iller: ${yearLocative(year)} gittiklerim.`,
    tripKicker: 'GEZİM',
    tripNote: 'Boyalı iller: bu gezide gittiklerim.',
    // Sayıların adları; kitabın kapağı da bunları kullanır.
    stats: {
      days: 'gün',
      provinces: 'il',
      newProvinces: 'yeni il',
      places: 'yer',
      foods: 'lezzet',
      venues: 'mekân',
      stamps: 'damga',
    },
    // "Haritam kartı: 15 il, 65 yer, 44 lezzet, 4 mekân, 6 damga."
    spoken: (title: string, stats: readonly { value: number; label: string }[]) =>
      `${title} kartı: ${stats.map(({ value, label }) => `${value} ${label}`).join(', ')}.`,
    // Kart ekranı: başlığı, kart seçimi, önizleme ve paylaşma.
    screenTitle: 'PAYLAŞIM KARTI',
    // Çiplerin erişilebilir adı.
    kindsLabel: 'Kart',
    kinds: { map: 'Haritam', year: 'Yılım', trip: 'Gezim' },
    yearLabel: 'YIL',
    tripLabel: 'GEZİ',
    drawing: 'Kart hazırlanıyor…',
    failed: 'Kart çizilemedi.',
    retry: 'Yeniden dene',
    // Kartta ne olduğu; kartın içeriği (cardContent.ts) değişirse bu cümleler de değişir.
    carries: {
      map: 'Kartta yer adı, not, tarih ve konum yok. Gördüğün görsel gider.',
      year: 'Kartta yıl dışında tarih yok; yer adı, not ve konum da yok. Gördüğün görsel gider.',
      trip: 'Kartta gezinin adı, illeri ve gün sayısı var; yer adı, not, tarih ve konum yok. Gördüğün görsel gider.',
    },
    share: 'Paylaş',
    // Kart ekranına götüren düğmeler: Harita sekmesinde, yıl özetinin ve gezi sayfasının “PAYLAŞ” bölümünde.
    fromMap: 'Haritamı paylaş',
    fromSection: 'Kartını paylaş',
  },
  // Yarışma: giriş, soru, yanıt ve bitiş.
  quiz: {
    title: 'Yarışma',
    // Defterim'deki kutunun değeri; best: en iyi sonuç, hiç oynanmadıysa undefined.
    boxValue: (best: number | undefined) => (best === undefined ? `${QUIZ_LENGTH} soru` : `en iyi ${best}/${QUIZ_LENGTH}`),
    intro: `Atlasın kayıtlarından ${QUIZ_LENGTH} soru. Süre yok.`,
    scopeLabel: 'Sorulacak iller',
    scopes: { all: 'Bütün Türkiye', visited: 'Gittiğim iller' } satisfies Record<QuizScope, string>,
    visitedLocked: `Gittiğin il ${QUIZ_MIN_PROVINCES} olunca açılır.`,
    best: (score: number) => `En iyi sonucun: ${score}/${QUIZ_LENGTH}`,
    newBest: 'Yeni en iyi sonucun.',
    start: 'Başla',
    // "4/10 · 3 DOĞRU".
    progress: (number: number, correct: number) => `${number}/${QUIZ_LENGTH}${SEPARATOR}${correct} DOĞRU`,
    questions: {
      lezzet: 'Bu lezzet hangi ilin?',
      yer: 'Bu yer hangi ilde?',
      il: 'Bu biçim hangi il?',
    } satisfies Record<QuizKind, string>,
    // "Tescilli tatlı"; tek başına söylenmeyen iki tür adı değişir.
    foodMeta: (category: FoodCategory, categoryName: string) =>
      `Tescilli ${category === 'diger' ? 'lezzet' : category === 'kiler' ? 'kiler ürünü' : toLowerTr(categoryName)}`,
    shapeLabel: 'İl biçimi çizimi',
    skip: 'Bu soruyu geç',
    correctOption: (name: string) => `${name}${SEPARATOR}doğrusu bu`,
    wrongOption: (name: string) => `${name}${SEPARATOR}senin yanıtın`,
    // Yanıttan sonra ekran okuyucuya okunan sonuç.
    resultSpoken: (correct: boolean, name: string) => (correct ? `Doğru: ${name}.` : `Yanlış. Doğrusu: ${name}.`),
    next: 'Sonraki soru',
    finish: 'Sonucu gör',
    score: (score: number) => `${score}/${QUIZ_LENGTH}`,
    recordsLabel: 'BU TURDA SORULANLAR',
    // Bitişte il biçimi sorusunun satırındaki ek bilgi.
    shapeMeta: 'İl biçimi',
    replay: 'Yeniden oyna',
  },
  // Dosya paylaşma (kart, tablo, harita noktaları): paylaşma menüsünün başlıkları ve sonuç metinleri.
  share: {
    // Yıl özetinin ve gezi sayfasının sonundaki bölüm.
    sectionLabel: 'PAYLAŞ',
    // Kayıt yokken: kartın, tablonun ya da harita noktalarının yerinde.
    empty: 'Paylaşılacak kaydın yok.',
    // Paylaşma başlığı; e-postada konu olabilir. name: kartın, kümenin ya da “Defterim”in adı.
    title: (name: string) => `Türkiye Atlası: ${name}`,
    cardDialogTitle: 'Kartı nereye göndereceğini seç',
    fileDialogTitle: 'Dosyayı nereye göndereceğini seç',
    shared: 'Dosya, seçtiğin uygulamaya verildi.',
    // Yalnızca geliştirmede, tarayıcıda.
    downloaded: 'Dosya indirildi.',
    failed: 'Dosya hazırlanamadı. Yeniden dene.',
    // Dosya hazır ama paylaşma menüsü onu alamadı (menü dosyasız açılmış olabilir). Yedek alma da bunu yazar.
    menuFailed: 'Dosya paylaşma menüsüne verilemedi. Yeniden dene.',
  },
  // Eski kopyalar: uygulamanın ayrı adla sakladığı defter dosyaları (Ayarlar'dan açılır).
  copies: {
    title: 'Eski kopyalar',
    // Ayarlar'daki bağlantı; yalnızca kopya varken görünür.
    link: (count: number) => `Eski kopyalar (${count})`,
    intro:
      'Geri yüklemeden önceki kayıtların, okunamadığı için ayrılan dosyalar ve eski biçimin kopyaları burada durur. Uygulama bunları kendiliğinden silmez. Yedek yerine geçmezler: uygulama kaldırılınca onlar da silinir.',
    kinds: {
      kept: 'Geri yüklemeden önceki kayıt',
      corrupt: 'Okunamadığı için ayrılan dosya',
      older: 'Eski biçim kopyası',
    } satisfies Record<CopyKind, string>,
    // Yalnızca okunamadığı için ayrılan dosyanın içeriği bugün okunuyorsa.
    readableNow: 'Uygulamanın bu sürümü bu dosyayı okuyabiliyor.',
    records: (count: number) => `${count} kayıt`,
    loading: 'Kopyalar okunuyor…',
    // Satırın içeriği henüz okunurken.
    reading: 'Okunuyor…',
    // Geri yüklenemeyen kopyanın nedeni.
    unreadable: 'Bu kopya şu an okunamadı. Sorun geçici olabilir.',
    tooLarge: `Bu kopya ${MAX_BACKUP_BYTES / 1024 / 1024} MB sınırından büyük; uygulamadan geri yüklenemez. Paylaşıp saklayabilirsin.`,
    invalid: 'Bu kopyanın içeriğini uygulamanın bu sürümü okuyamıyor; geri yüklenemez.',
    // Onay panelinin kopyaya özel metinleri (Ayarlar'dakiler yedek dosyası içindir).
    panel: {
      confirmTitle: 'Kopyayı geri yükle',
      confirmSummary: (records: number, visits: number, wishes: number, latestDate: string | null) =>
        `Kopyada: ${records} kayıt, ${visits} ziyaret, ${wishes} istek${latestDate === null ? '' : `; en son ${latestDate}`}`,
      confirmBody: (current: number, copy: number) => `Defterindeki ${current} kaydın yerine kopyadaki ${copy} kayıt gelir.`,
      confirmGoals: 'Hedeflerin ve damga eşiğin de kopyadakiyle değişir.',
      confirmSections: (withOwn: boolean) =>
        withOwn
          ? 'Gezilerin, listelerin ve kendi yerlerin de kopyadakiyle değişir.'
          : 'Gezilerin ve listelerin de kopyadakiyle değişir.',
      confirmOldFormat: 'Bu kopya eski biçimde; yeni biçime çevrilerek yüklenir.',
      confirmFutureDates: (records: number, latestDate: string) =>
        `Kopyadaki ${records} kayıtta bugünden sonraki bir tarih var; en ileri tarih ${latestDate}. Bu, geri yüklemeyi engellemez. Yükledikten sonra ziyaretin tarihini kaydı açıp düzeltebilirsin; isteği kaldırıp yeniden eklersen bugünün tarihini alır.`,
      confirmSafety: 'Şimdiki defterin yeni bir kopya olarak bu listeye eklenir.',
      confirm: 'Geri yükle',
      cancel: CANCEL,
      restoreWorking: 'Geri yükleniyor…',
    },
    restored: (count: number) => `Kopyadaki ${count} kayıt geri yüklendi. Önceki kaydın listenin başına eklendi.`,
    restoredUnsaved: (count: number) =>
      `Kopyadaki ${count} kayıt yüklendi ama dosyaya kaydedilemedi; alttaki Yeniden dene düğmesine bas.`,
    empty: 'Saklanan eski kopya yok.',
    loadFailed: 'Kopyalar listelenemedi.',
    retry: 'Yeniden dene',
    share: 'Paylaş',
    delete: 'Sil',
    deleteWarning: 'Bu kopya silinir ve geri getirilemez. Defterin değişmez.',
    deleted: 'Kopya silindi.',
    deleteFailed: 'Kopya silinemedi. Yeniden dene.',
  },
  // Ayarlar (F1-08): yedek, geri yükleme, kaynaklar, sürüm.
  settings: {
    title: 'Ayarlar',
    backupLabel: 'YEDEK',
    // İçine girenleri sayan cümlenin hemen ardından girmeyen gelir.
    backupIntro: `Yedek; bütün ziyaret, istek ve notlarını, gezilerini, listelerini, kendi yerlerini, hedeflerini ve damga eşiğini tek bir dosyaya koyar. Rotam yedeğe girmez; saklamak için Rotam'daki “${MOVE_TO_TRIP}” ile bir geziye geçir. Dosyayı Drive'a ya da Dosyalar'a kaydet; uygulamayı yeniden kurunca buradan geri yükleyebilirsin.`,
    backupUnencrypted:
      'Yedek dosyası şifresizdir; notların ve kendi eklediğin yerler içinde açık metin olarak durur. Kaydedeceğin yeri buna göre seç.',
    backup: 'Yedek al',
    backupWorking: 'Yedek hazırlanıyor…',
    backupEmpty: 'Yedeklenecek kayıt yok.',
    // Son yedek satırı: Ayarlar'da düğmenin, Defterim'de listenin altında; gecikmişse ve defter boş değilse Defterim'de sayaçların üstünde.
    lastBackup: {
      never: 'Henüz yedek almadın.',
      neverMany: (records: number) =>
        `${records} kaydın var ve hiç yedek almadın. Telefon değişir ya da uygulama silinirse kayıtlar geri gelmez.`,
      same: (date: string) => `Son yedek: ${date}. Defterin yedekle aynı.`,
      // "Son yedek 12 gün önce. …"; 0 gün "bugün", 1 gün "dün".
      changed: (days: number) =>
        `Son yedek ${days === 0 ? 'bugün' : days === 1 ? 'dün' : `${days} gün önce`}. Sonrasında değişiklik var.`,
    },
    // Paylaşma menüsünün başlığı ve paylaşılan dosyanın konusu.
    shareTitle: 'Türkiye Atlası yedeği',
    shareDialogTitle: 'Yedeği nereye kaydedeceğini seç',
    backupShared: 'Yedek hazırlandı. Kaydettiğin yeri unutma.',
    backupDownloaded: 'Yedek dosyası indirildi.',
    backupFailed: 'Yedek hazırlanamadı. Yeniden dene.',
    // Yedek verildikten sonra, dosya geri yükleme sınırını aşıyorsa başarı metninin ardına eklenir.
    backupTooLarge: 'Bu yedek dosyası çok büyük; uygulamanın bu sürümünde geri yüklenemeyebilir.',
    // Dışa ve içe aktarma bölümü; bağlantısı ekranın başlığıdır (exports.title).
    exportLabel: 'DIŞA VE İÇE AKTAR',
    restore: 'Geri yükle',
    restoreWorking: 'Geri yükleniyor…',
    restoreHint: 'Daha önce aldığın yedek dosyasını (.json) seç. Seçince önce ne değişeceğini gösteririm; onaylamadan hiçbir şey değişmez.',
    restoreErrors: {
      'too-large': `Dosya çok büyük; en çok ${MAX_BACKUP_BYTES / 1024 / 1024} MB'lık yedek geri yüklenebilir.`,
      'read-failed': 'Dosya okunamadı.',
      'not-json': 'Bu dosya bir Türkiye Atlası yedeği değil.',
      'not-backup': 'Bu dosya bir Türkiye Atlası yedeği değil.',
      'unsupported-version': 'Bu yedek, uygulamanın bu sürümünün tanımadığı bir biçimde.',
      'invalid-key': 'Yedek bozuk: geçersiz kayıt.',
      'invalid-mark': 'Yedek bozuk: geçersiz kayıt.',
      'invalid-date': 'Yedek bozuk: geçersiz tarih.',
      'invalid-note': 'Yedek bozuk: geçersiz not.',
      'invalid-field': 'Yedek bozuk: geçersiz ziyaret bilgisi.',
      'invalid-goals': 'Yedek bozuk: geçersiz hedef ya da damga eşiği.',
      'invalid-section': 'Yedek bozuk: gezi ya da liste bilgisi geçersiz.',
    } satisfies Record<BackupError, string>,
    restoreRejected: 'Hiçbir şey değişmedi.',
    confirmTitle: 'Yedeği geri yükle',
    // "Yedekte: 12 kayıt, 14 ziyaret, 2 istek; en son 03.11.2026"; boş yedekte tarih yok.
    confirmSummary: (records: number, visits: number, wishes: number, latestDate: string | null) =>
      `Yedekte: ${records} kayıt, ${visits} ziyaret, ${wishes} istek${latestDate === null ? '' : `; en son ${latestDate}`}`,
    // "Defterindeki 3 kaydın yerine yedekteki 12 kayıt gelir."
    confirmBody: (current: number, backup: number) =>
      `Defterindeki ${current} kaydın yerine yedekteki ${backup} kayıt gelir.`,
    // Yalnızca şimdiki defterde ya da yedekte hedef veya damga eşiği varken.
    confirmGoals: 'Hedeflerin ve damga eşiğin de yedektekiyle değişir.',
    // Yalnızca birinde gezi, liste ya da kökteki öteki bölümlerden biri varken; withOwn: birinde kendi yerin de var.
    confirmSections: (withOwn: boolean) =>
      withOwn
        ? 'Gezilerin, listelerin ve kendi yerlerin de yedektekiyle değişir.'
        : 'Gezilerin ve listelerin de yedektekiyle değişir.',
    // Yalnızca önceki biçimlerde yazılmış yedekte.
    confirmOldFormat: 'Bu yedek eski biçimde; yeni biçime çevrilerek yüklenir.',
    // Yalnızca yedekte bugünden sonraki tarih taşıyan kayıt varken; geri yüklemeyi engellemez.
    confirmFutureDates: (records: number, latestDate: string) =>
      `Yedekteki ${records} kayıtta bugünden sonraki bir tarih var; en ileri tarih ${latestDate}. Bu, geri yüklemeyi engellemez. Yükledikten sonra ziyaretin tarihini kaydı açıp düzeltebilirsin; isteği kaldırıp yeniden eklersen bugünün tarihini alır.`,
    confirmSafety: 'Şimdiki defterin ayrı bir kopya olarak uygulamada saklanır.',
    confirm: 'Geri yükle',
    cancel: CANCEL,
    restored: (count: number) => `Yedekten ${count} kayıt geri yüklendi. Önceki kaydın “Eski kopyalar” ekranında.`,
    restoredUnsaved: (count: number) =>
      `Yedekteki ${count} kayıt yüklendi ama dosyaya kaydedilemedi; alttaki Yeniden dene düğmesine bas.`,
    copyFailed: 'Şimdiki defterin kopyası yazılamadı; geri yükleme yapılmadı.',
    restoreBlocked: 'Değişiklikler şu an kaydedilemediği için geri yükleme yapılamıyor. Uygulamayı kapatıp yeniden aç.',
    // Görünüm çipleri; grup etiketi aynı zamanda grubun ekran okuyucu adıdır.
    appearance: {
      label: 'GÖRÜNÜM',
      themeLabel: 'TEMA',
      themes: { light: 'Açık', dark: 'Koyu', system: 'Telefonla aynı' },
      textSizeLabel: 'YAZI BOYU',
      textSizes: { normal: 'Normal', large: 'Büyük', largest: 'En büyük' },
      contrastLabel: 'YÜKSEK KONTRAST',
      contrasts: { normal: 'Kapalı', high: 'Açık' },
      motionLabel: 'HAREKET',
      motions: { normal: 'Olağan', reduced: 'Azalt' },
    },
    // Ana ekran widget'ını ekleme; yalnızca telefonda. Android soruya ne yanıt verildiğini bildirmez: hiçbir cümle
    // eklendiğini söylemez, added ekrandaki widget sayısına dayanır.
    homeScreen: {
      label: 'ANA EKRAN',
      intro: 'Gittiğin illerin haritası ve günün kaydı telefonunun ana ekranında durur. Ana ekranı gören herkes bunları görebilir.',
      add: 'Ana ekrana ekle',
      added: 'Widget ana ekranında.',
      working: 'Widget hazırlanıyor…',
      asked: 'Eklemek için telefonunun sorusunu onayla.',
      failed: 'Widget hazırlanamadı. Yeniden dene.',
      // Telefonun ana ekranı uygulamadan eklemeyi desteklemiyorsa düğmenin yerinde.
      manual: "Ana ekranda boş bir yere basılı tut, widget listesinden Türkiye Atlası'nı seç.",
    },
    help: {
      label: 'YARDIM',
      guideLink: 'Nasıl kullanılır',
      faqLink: 'Sık sorulanlar',
      introButton: 'Tanıtımı göster',
    },
    sourcesLabel: 'KAYNAKLAR',
    sourcesLink: 'Kaynaklar ve lisanslar',
    // SÜRÜM satırının üstündeki bağlantı.
    whatsNewLink: 'Yenilikler',
    versionLabel: 'SÜRÜM',
    // Sürüm adının altındaki satır: derleme tarihi, sürüm eskidiyse yaşı.
    buildDate: (date: string) => `Derleme tarihi ${date}`,
    staleBuild: (days: number) => `Bu sürüm ${days} günlük. Yenisi çıkmış olabilir.`,
    // Sürüm satırının altındaki dış bağlantı ve açıklaması.
    newVersion: {
      link: 'Yeni sürüme bak',
      hint: 'Sürüm sayfası tarayıcıda açılır. Oradaki numara buradakinden büyükse yenisini indirip kurabilirsin.',
    },
  },
  // Dışa verilen dosyalar.
  // Dışa aktarma: ekranı, girişleri ve dosyalara yazılan metinler.
  exports: {
    title: 'Dışa ve içe aktar',
    // Yedekle karıştırılmasın.
    notBackup: 'Bu dosyalar yedek değildir; defterini yalnızca yedekten geri yükleyebilirsin.',
    // Ekrandaki tablo bölümü.
    tableSection: {
      label: 'TABLO (EXCEL)',
      intro: 'Ziyaretlerin ve isteklerin; tablo uygulamalarında açılır.',
      // Yalnızca bunlardan biri dosyaya giriyorsa.
      namedText: 'Gezi ve liste adların, “Nerede” yazdıkların da girer.',
      notes: 'Notlarım',
      notesOn: (count: number) => `${count} notun dosyaya girer`,
      notesOff: 'Notların dosyaya girmez',
      companions: 'Kiminle',
      companionsOn: (visits: number) => `${visits} ziyarette yazılı`,
      companionsOff: 'Kiminle bilgisi dosyaya girmez',
      // "113 ziyaret, 12 istek. Konum girmez."; sıfır olan parça yazılmaz.
      summary: (visits: number, wishes: number) =>
        `${[...(visits > 0 ? [`${visits} ziyaret`] : []), ...(wishes > 0 ? [`${wishes} istek`] : [])].join(', ')}. Konum girmez.`,
      share: 'Tabloyu paylaş',
      // Paylaşma başlığında dosyanın adı.
      shareName: 'Defterim',
    },
    // Ekrandaki harita noktaları bölümü; share öteki ekranlardaki girişlerin de adıdır.
    pointsSection: {
      label: 'HARİTA NOKTALARI (GPX)',
      setLabel: 'NE GİTSİN',
      own: 'Kendi yerlerimin konumu',
      ownOn: (points: number) => `${points} noktan dosyaya girer`,
      ownOff: (points: number) => `${points} noktan var; açmazsan girmez`,
      // Anahtarın altında, açıkken de kapalıyken de.
      ownWarning: "Evin gibi bir yerin noktası da gider. Google Haritalar'dan yapıştırdığın noktalar varsa açma.",
      share: 'Noktaları paylaş',
    },
    // Tablonun içi: sayfanın adı, sütun adları ve hücrelere yazılan sözcükler.
    table: {
      // Excel'in kuralı: en çok 31 harf, []:*?/\ yok.
      sheetName: 'Defterim',
      columns: {
        type: 'Tür',
        kind: 'Alt tür',
        name: 'Ad',
        province: 'İl',
        district: 'İlçe',
        own: OWN_TAG,
        status: 'Durum',
        date: 'Tarih',
        rating: 'Puan',
        again: 'Tekrar gider miyim',
        companions: 'Kiminle',
        where: 'Nerede',
        trip: 'Gezi',
        lists: 'Listeler',
        note: 'Not',
      } satisfies Record<TableColumn, string>,
      types: { ...RECORD_TYPES, alinir: 'Ne alınır' } satisfies Record<JournalKeyType, string>,
      visited: { ...MARK_WORDS, alinir: 'Aldım' } satisfies Record<JournalKeyType, string>,
      wished: 'İstiyorum',
      yes: 'Evet',
      no: 'Hayır',
    },
    // Harita noktalarının kümeleri ve özeti, dosyanın içine yazılan metinler.
    points: {
      // Kümelerin adları, seçim listesinde ve dosyanın içinde. Öteki kümelerin adı ekranınki (Gittiklerim, Rotam) ya da
      // listenin kendi adıdır.
      yearSet: (year: number) => `${yearLocative(year)} gittiklerim`,
      tripSet: (name: string) => `${name}: gidilenler`,
      tripRouteSet: (name: string) => `${name}: rota`,
      // Özet satırı: önce dosyaya giren nokta sayısı, sonra girmeyenler; sayısı sıfır olan neden yazılmaz.
      count: (points: number) => (points === 0 ? 'Girecek nokta yok.' : `${points} nokta.`),
      skipped: {
        dropped: (count: number) => `Atlastan çıkmış ${count} kayıt girmez.`,
        closed: (count: number) => `Kapandı dediğin ${count} durak girmez.`,
        foods: (count: number) => `Konumu olmayan ${count} lezzet girmez.`,
        unlocated: (count: number) => `Kesin konumu olmayan ${count} kayıt girmez.`,
        own: (count: number) => `Kendi eklediğin ${count} yer girmez.`,
      } satisfies Record<SkipReason, (count: number) => string>,
    },
    gpx: {
      // Dosyanın açıklaması; atıfın sözü NOTICE.md'dekidir. withOwn: kendi yerin noktası da girdi.
      description: (withOwn: boolean) =>
        `Türkiye Atlası'ndan. Konumlar: © ${OSM_CONTRIBUTORS} (ODbL 1.0), Wikidata ve Vikipedi. Bir kısmı tam yeri göstermez.${
          withOwn ? ' Kendi eklediğim yerlerin konumu bu kaynaklardan değildir.' : ''
        }`,
      // Yalnızca kendi yerlerin girdiyse.
      ownDescription: "Türkiye Atlası'nda kendi eklediğim yerler.",
      copyrightAuthor: OSM_CONTRIBUTORS,
      // "Trabzon, Maçka"; ilçesi yazılmamış kendi yerinde yalnızca il.
      place: (provinceName: string, district: string | undefined) => (district === undefined ? provinceName : `${provinceName}, ${district}`),
      types: { yer: 'Yer', mekan: 'Mekân' } satisfies Record<OwnType, string>,
      // Rotada: "1. Sümela Manastırı".
      stopName: (number: number, name: string) => `${number}. ${name}`,
    },
  },
  // Yenilikler ekranı: sürüm geçmişi.
  whatsNew: {
    title: 'Yenilikler',
    listLabel: 'Sürümler',
    // "1.8.0 · veri tarihi 25.12.2026 · 4 yeni, 56 güncellenen kayıt".
    releaseLine: (version: string, date: string, added: number, updated: number) =>
      `${version}${SEPARATOR}veri tarihi ${date}${SEPARATOR}${added} yeni, ${updated} güncellenen kayıt`,
  },
  // Nasıl kullanılır ekranı; metni docs/KULLANIM.md'den gelir, burada yinelenmez.
  help: {
    title: 'Nasıl kullanılır',
  },
  // Sık sorulanlar ekranı. Yanıtlar uygulamanın bugünkü davranışını anlatır; davranış değişirse metin de değişir.
  faq: {
    title: 'Sık sorulanlar',
    items: [
      {
        question: 'İnternet olmadan çalışır mı?',
        answer:
          'Evet. Atlasın tamamı, içindeki haritalar da telefondadır; yalnızca dışarı açılan bağlantılar İnternet ister: Google Haritalar, yol tarifi, “Başka harita uygulamasında aç”, kaynak ve kayıt bağlantıları, “Hata bildir” ve “Yeni sürüme bak”.',
      },
      {
        question: 'Kayıtlarım nerede duruyor?',
        answer: 'Yalnızca bu telefonda, uygulamanın kendi klasöründe. Hiçbir yere gönderilmez; Google yedeğine de girmez.',
      },
      {
        question: 'Telefon değiştirirsem ne olur?',
        answer:
          "Önce Ayarlar'dan yedek al ve dosyayı Drive'a ya da Dosyalar'a kaydet; yeni telefonda “Geri yükle” ile aç.",
      },
      {
        question: 'Tabloyu geri yükleyebilir miyim?',
        answer:
          "Hayır. Tablo, harita noktaları ve PDF yedek değildir; uygulama tabloyu ve PDF'i geri okumaz. Harita noktaları dosyasından yalnızca noktalar alınabilir: kendi yerin olarak eklenir; ziyaret, puan ve not gelmez. Defterini, Ayarlar'daki “Yedek al” ile aldığın dosyadan ya da “Eski kopyalar” ekranındaki okunabilen bir kopyadan geri getirebilirsin. Eski kopyalar telefonda durur ve uygulamayı kaldırınca gider; yedeğin yerini tutmaz.",
      },
      {
        question: 'Paylaştığım kartta ne görünüyor?',
        answer:
          'Gittiğin illerin haritası, sayıların ve damgaların. Yıl kartında yıl, gezi kartında gezinin adı da yazar. Gezide en çok altı il varsa haritada sığan il adları da görünür. Yer adı, not, puan ve konum yoktur; önizlemede ne görüyorsan o gider.',
      },
      {
        question: 'Gezi kitabına ne giriyor?',
        answer:
          'O yılın ya da gezinin kayıtları, gün gün; puanların ve notların. Kiminle gittiğin yalnızca “Kiminle” anahtarını açarsan girer; “Notlarım”ı kapatırsan notların kitaba hiç girmez. Kendi yerinin konumu ve formuna yazdığın not girmez. Tarihi bilinmeyen ziyaret yalnızca gezisinin kitabındadır, yılın kitabında yoktur.',
      },
      {
        question: "Google Haritalar'daki yerlerimi alabilir miyim?",
        answer:
          "Hayır, topluca alınamaz. Uygulama yalnızca GPX dosyası açar; Google My Maps ise haritaları KML ve KMZ olarak verir, GPX vermez. Google'ın koordinatları topluca saklanmasın diye bu ikisi bilerek açılmaz. Yerlerini tek tek ekleyebilirsin: Google Haritalar'da yere uzun bas, çıkan koordinatı kopyala, “Kendi yerini ekle” formuna yapıştır. Bağlantı yapıştırırsan açılamaz.",
      },
      {
        question: 'Yanlışlıkla işaretledim, nasıl geri alırım?',
        answer:
          'Altta 6 saniye duran “Geri al”a dokun. Süre geçtiyse kayıt sayfasındaki DEFTER bölümünden ziyareti sil. İstediklerine yanlışlıkla eklediysen kaydın dairesine dokunup “İstekten çıkar”ı seç.',
      },
      {
        question: 'Eski gezilerimi nasıl işaretlerim?',
        answer:
          'Kaydın dairesine, sonra “Gittim”e dokun; açılan formda tarihi seç. Tarihi bilmiyorsan “Tarihini hatırlamıyorum”a dokun: ziyaret damgaya ve toplamlara sayılır, yıllara ve hedefe sayılmaz.',
      },
      {
        question: 'Damgam neden kayboldu?',
        answer:
          'Damga saklanmaz, her seferinde defterinden hesaplanır. Eşiği yükselttiysen damga kalkabilir; eşiği eski sayısına döndürünce aynı tarihle geri gelir. O ilde bir ziyareti sildiysen de kalkabilir.',
      },
      {
        question: 'Eklediğim yer neden damgaya sayılmıyor?',
        answer:
          "Damga yalnızca atlastaki yer ve lezzetlerle kazanılır. “Gittim” dediğin kendi yerin Defterim'deki sayılara, haritaya, yıl özetine ve gezilerine girer; damgaya ve ilin ilerlemesine girmez.",
      },
      {
        question: 'Konumum saklanıyor mu?',
        answer: `${LOCATION_EXCEPTION} O nokta ancak formda “Kaydet”e ya da içe alırken “ekle”ye basınca defterine yazılır ve yedeğe de girer.`,
      },
      {
        question: 'Yarışmadaki doğru yanıt neye göre?',
        answer:
          'Atlastaki kayıtlara göre: kayıt atlasta hangi ildeyse doğru yanıt odur, lezzetler tescilli olanlardan sorulur. Aynı lezzet başka illerde de bilinebilir.',
      },
      {
        question: 'Mesafeler neden yoldakinden kısa?',
        answer: 'Mesafeler kuş uçuşudur. Yol için kayıt sayfasındaki “Yol tarifi”ni kullan.',
      },
      {
        question: 'Haritada neden sokaklar ve yollar yok?',
        answer:
          "Uygulamanın içinde sokak haritası yoktur; il ve ilçe sınırlarının çizimi ve üstünde kayıtlar vardır, bu yüzden internetsiz çalışır. Sokakları görmek için kayıt sayfasındaki “Haritalar'da aç” ya da “Başka harita uygulamasında aç”ı kullan.",
      },
      {
        question: 'Rotam yedeğe giriyor mu?',
        answer:
          `Hayır. Rotam yalnızca bu telefonda durur; yedek almak ya da geri yüklemek onu değiştirmez, uygulamayı silersen gider. Bir gezinin rotası ise yedeğe girer: Rotam'daki “${MOVE_TO_TRIP}” durakları geziye geçirir.`,
      },
      {
        question: 'Ziyaretim neden yanlış gezide?',
        answer:
          'Ziyaret, tarihi hangi gezinin günlerine düşüyorsa o geziye girer; iki gezi çakışıyorsa geç başlayana. Kayıt sayfasında ziyarete dokunup “GEZİ” alanından başka bir gezi seçebilirsin. Ziyaretin tarihi bir geziye düşüyorsa “Hiçbiri” onu geziden çıkarır. Elle bağladığın ziyaretin tarihi hiçbir geziye düşmüyorsa “Geziye bağlı değil (tarihe göre)” seçeneğiyle ayırırsın.',
      },
      {
        question: 'Geziyi silersem kayıtlarım gider mi?',
        answer:
          'Hayır. Gezinin adı, notu ve rotası silinir; ziyaretlerin puanları ve notlarıyla yerinde kalır. Listeyi silince de yalnızca liste ve varsa sıralaması gider.',
      },
      {
        question: 'Hedefim yedeğe giriyor mu?',
        answer:
          'Evet, damga eşiğin de girer. Geri yükleyince ikisi de yedektekiyle değişir; eski sürümde alınmış yedekte hedef yoktur.',
      },
      {
        question: 'Yol üstü gerçek yolu mu gösteriyor?',
        answer:
          'Hayır. Güzergâh il merkezlerini düz çizgiyle birleştirir; senin yolun başka illerden geçebilir. Geçmediğin ili çıkar, “İl ekle” ile geçtiğin ili ekle. Yolu ve süreyi Google Haritalar gösterir.',
      },
      {
        question: 'Bir bilgi yanlışsa ne yaparım?',
        answer: 'Kayıt sayfasının altındaki “Hata bildir”e dokun; bildirim için GitHub hesabı gerekir.',
      },
      {
        question: 'Koyu tema ve yazı boyu nereden değişir?',
        answer: "Ayarlar'daki GÖRÜNÜM bölümünden.",
      },
      {
        question: 'Widget neden hemen değişmedi?',
        answer:
          'Widget uygulamayı açınca hemen yenilenir. Uygulama kapalıyken yaklaşık üç saatte bir kendini yeniler; gün değişince yeni kaydın görünmesi bu yüzden birkaç saat sürebilir. Beklemek istemezsen uygulamayı aç.',
      },
      {
        question: 'Yeni sürümü nasıl kurarım?',
        answer:
          "Ayarlar'ın sonundaki “Yeni sürüme bak” sürüm sayfasını tarayıcıda açar. Oradan yeni APK dosyasını indir ve “Güncelle”ye dokun; kayıtların yerinde kalır.",
      },
      {
        question: 'Telefonum güncellemeyi engellerse ne yapayım?',
        answer:
          "Uygulamayı silme, kayıtların da silinir. Önce Ayarlar'dan yedek al, sonra çıkan uyarıyı ekran görüntüsüyle bildir. Nedeni Android'in yeni kurulum kuralı olabilir; Türkiye için gün açıklanmadı. Ayrıntısı kılavuzun “Kurma ve güncelleme” bölümünde.",
      },
    ],
  },
  // Kaynaklar ekranı: veri kaynakları ve lisans atıfları.
  sources: {
    title: 'Kaynaklar',
    dataLabel: 'VERİ',
    data: [
      {
        name: 'Natural Earth',
        text: "Türkiye haritasında ve geniş görünümlerde il sınırlarının çizimi; Yol üstü'nün kullandığı il komşulukları. Kamu malı.",
      },
      {
        name: 'OpenStreetMap',
        text: 'Yer ve mekânların bir kısmının koordinatı ve adresi; yakın görünümlerde il ve ilçe sınırlarının çizimi; yaklaşık konumlar sokak çizgilerinden hesaplanır. © OpenStreetMap katkıda bulunanlar, ODbL 1.0.',
      },
      {
        name: 'Wikidata',
        text: "Haritalardaki il merkezlerinin koordinatı; Yol üstü'nün güzergâhı bu noktalardan geçer. CC0 1.0.",
      },
      {
        name: 'Meteoroloji Genel Müdürlüğü',
        text: 'İllerin “Ne zaman gidilir” ayları; kurumun il istatistik sayfalarındaki aylık ortalama en yüksek sıcaklık ve yağışlı gün sayısından çıkarıldı.',
      },
    ],
    contentLabel: 'İÇERİK',
    content: [
      'Yer, lezzet ve mekân notları başka bir yerden kopyalanmadı; derlenen bilgiler kendi cümlelerimizle yazıldı.',
      'Atlastaki her kaydın kaynakları, kaydın ayrıntısında “Kaynaklar” satırında yazar.',
      'Uygulamanın içinde sokak haritası yoktur; haritalar sınır çizimi ile kayıtların koordinatlarından ve yaklaşık konumlarından oluşur.',
      "Google Haritalar uygulamanın içinde kullanılmaz; “Haritalar'da aç”, “Yol tarifi” ve Rotam'daki “Google Haritalar'da aç” yalnızca dış bağlantıdır ve Haritalar uygulamasında açılır. “Başka harita uygulamasında aç” da dış bağlantıdır; telefondaki harita uygulamana yalnızca kaydın adını ve koordinatını verir.",
    ],
    componentsLabel: 'AÇIK KAYNAK BİLEŞENLER',
    componentsListLabel: 'Açık kaynak bileşenler',
    // package.json'daki çalışma zamanı bağımlılıkları (dependencies) ve lisansları; src/screens/settings.test.tsx eksik ya da yanlış olanı yakalar.
    components: [
      { name: '@capacitor/android', license: 'MIT' },
      { name: '@capacitor/app', license: 'MIT' },
      { name: '@capacitor/core', license: 'MIT' },
      { name: '@capacitor/filesystem', license: 'MIT' },
      { name: '@capacitor/geolocation', license: 'MIT' },
      { name: '@capacitor/share', license: 'MIT' },
      { name: '@fontsource-variable/inter', license: 'OFL-1.1' },
      { name: '@fontsource-variable/source-serif-4', license: 'OFL-1.1' },
      { name: 'react', license: 'MIT' },
      { name: 'react-dom', license: 'MIT' },
    ],
    // "react · MIT".
    componentLine: (name: string, license: string) => `${name}${SEPARATOR}${license}`,
    playServices:
      "Konumu, Android'de çoğunlukla Google Play hizmetlerinin konum kitaplığı hesaplar; o kullanılamadığında Android'in kendi konum servisi hesaplar. Uygulama konumu hiçbir sunucuya göndermez; Google Play hizmetleri ise telefonun konum ayarlarına göre Google ile veri alışverişi yapabilir.",
  },
  // Arama ve süzgeç (F1-07).
  search: {
    title: 'Ara',
    inputLabel: 'Atlasta ara',
    placeholder: 'Ad, ilçe ya da bir sözcük',
    clear: 'Aramayı temizle',
    // Araç satırındaki düğme ve açtığı sayfanın başlığı; etkin süzgeç varsa sayısıyla: "Süzgeçler (2)".
    filtersLabel: 'Süzgeçler',
    filtersWithCount: (count: number) => `Süzgeçler (${count})`,
    // Süzgeç gruplarının adları; ekranda büyük harfle yazılır.
    areaLabel: 'İl ve ilçe',
    provinceLabel: 'İl',
    allProvinces: 'Tüm iller',
    kindLabel: 'Tür',
    allKinds: 'Hepsi',
    statusLabel: 'Durum',
    // Ürün ölçütündeki sözcükler: gittim ya da gitmedim (lezzette "yedim" işareti de "Gittim" sayılır).
    statuses: {
      all: 'Hepsi',
      marked: 'Gittim',
      unmarked: 'Gitmedim',
      wished: 'İstiyorum',
    } satisfies Record<StatusFilter, string>,
    listLabel: 'Liste',
    placeKindLabel: 'Yer türü',
    foodCategoryLabel: 'Lezzet türü',
    registrationLabel: 'Tescil',
    registrations: {
      menşe: 'Menşe adı',
      mahreç: 'Mahreç işareti',
      geleneksel: 'Geleneksel ürün adı',
      unregistered: 'Tescilsiz',
    } satisfies Record<RegistrationType | 'unregistered', string>,
    practicalLabel: 'Mevsim ve pratik bilgi',
    thisMonth: 'Bu ay',
    withKids: 'Çocukla',
    practicalNote: (count: number) => `Bu bilgiler ${count} kayıtta yazılı.`,
    // Süzgeç sayfasındaki çip: "Çocukla · 14"; ekran okuyucu sonuna "kayıt" ekleyerek okur.
    practicalChip: (name: string, count: number) => `${name}${SEPARATOR}${count}`,
    practicalChipSpokenUnit: ' kayıt',
    districtNote: 'İlçe seçilince lezzetler listelenmez.',
    reset: 'Sıfırla',
    showResults: (count: number) => `${count} sonucu göster`,
    // Seçili süzgeç çipinin erişilebilir adı.
    removeFilter: (value: string) => `${value} süzgecini kaldır`,
    // Listenin çipi: listenin adı bir ilin ya da türün adıyla aynı olabilir.
    removeListFilter: (name: string) => `${name} listesinin süzgecini kaldır`,
    // "12 SONUÇ".
    countLabel: (count: number) => `${count} SONUÇ`,
    provincesGroup: 'İLLER',
    recordsGroup: 'KAYITLAR',
    provincesListLabel: 'İl sonuçları',
    recordsListLabel: 'Kayıt sonuçları',
    // Eşleşme basamağına göre gruplar: listenin adı; başlığı büyük harfle yazılır.
    tierLists: {
      1: 'Adında geçenler',
      2: 'İlçesi tutanlar',
      3: 'Metninde geçenler',
      4: 'Kaynağı tutanlar',
    } satisfies Record<MatchTier, string>,
    // Kaydın neden bulunduğunu söyleyen ek satır.
    districtLine: (district: string) => `İlçe: ${district}`,
    textLine: (excerpt: string) => `Metninde: ${excerpt}`,
    sourceLine: (source: string) => `Kaynak: ${source}`,
    showMore: (count: number) => `${count} kayıt daha göster`,
    // "Gezilecek · Elazığ".
    rowMeta: (sectionName: string, provinceName: string) => `${sectionName}${SEPARATOR}${provinceName}`,
    hint: 'Ad, ilçe, kayıt metni ya da kaynak adı yaz. Türkçe harfleri yazmasan da bulunur.',
    // Bölümün ve düğme grubunun adı; başlığı büyük harfle yazılır: "SON ARAMALAR".
    recentLabel: 'Son aramalar',
    clearRecent: 'Temizle',
    emptyTitle: 'Sonuç yok',
    emptyBody: 'Başka bir yazımla dene.',
    emptyBodyWithFilters: 'Başka bir yazımla dene ya da süzgeçleri sıfırla.',
    resetFilters: 'Süzgeçleri sıfırla',
  },
  // Gezilecek yer türleri; types.ts'e eklenen türün etiketi yoksa derleme hata verir.
  placeKinds: {
    kale: 'Kale',
    cami: 'Cami',
    kilise: 'Kilise ve sinagog',
    turbe: 'Türbe',
    muze: 'Müze',
    magara: 'Mağara',
    gol: 'Göl',
    baraj: 'Baraj',
    kopru: 'Köprü',
    kaplica: 'Kaplıca',
    kayak: 'Kayak merkezi',
    'tarihi-alan': 'Tarihî alan ve yapı',
    doga: 'Doğa',
    diger: 'Diğer',
    kule: 'Kule ve fener',
    anit: 'Anıt ve şehitlik',
    carsi: 'Çarşı, han ve pazar',
    koy: 'Köy ve tarihî yerleşim',
    park: 'Park ve bahçe',
    seyir: 'Seyir noktası',
  } satisfies Record<PlaceKind, string>,
  // Lezzet kategorileri; aynı biçimde eksiksiz olmalı.
  foodCategories: {
    yemek: 'Yemek',
    corba: 'Çorba',
    ekmek: 'Ekmek',
    tatli: 'Tatlı',
    peynir: 'Peynir ve süt ürünleri',
    meyve: 'Meyve',
    icecek: 'İçecek',
    diger: 'Diğer',
    'sebze-bakliyat': 'Sebze, bakliyat ve tahıl',
    kiler: 'Kiler',
    bal: 'Bal',
    kuruyemis: 'Kuruyemiş ve çerez',
    'et-balik': 'Et ve balık ürünleri',
  } satisfies Record<FoodCategory, string>,
  // Ne alınır kayıtlarının türleri; aynı biçimde eksiksiz olmalı.
  buyKinds: {
    'el-sanati': 'El sanatı',
    hediyelik: 'Hediyelik',
  } satisfies Record<BuyKind, string>,
  // Mekân rollerinin adı: simgenin ekran okuyucu adı; türü yazılmamış mekânda tür adının yerine geçer.
  venueRoles: {
    'yeme-icme': 'Yeme içme',
    satis: 'Satış',
  } satisfies Record<VenueRole, string>,
  // Mekân türleri; aynı biçimde eksiksiz olmalı. "Türe göre" sıralamasında başlıklar bu sıradadır.
  venueKinds: {
    kebap: 'Kebapçı',
    lokanta: 'Lokanta',
    kofte: 'Köfteci',
    doner: 'Dönerci',
    pide: 'Pide ve börek',
    corba: 'Çorbacı',
    balik: 'Balık lokantası',
    tatli: 'Tatlıcı',
    firin: 'Fırın',
    kahvalti: 'Kahvaltı salonu',
    meyhane: 'Meyhane',
    icecek: 'Kahve ve çay',
    urun: 'Yöresel ürün',
  } satisfies Record<VenueKind, string>,
  // Coğrafi işaret tescil türlerinin okunuşu.
  registrationTypes: {
    menşe: 'menşe adı',
    mahreç: 'mahreç işareti',
    geleneksel: 'geleneksel ürün adı',
  } satisfies Record<RegistrationType, string>,
  // Hata kurtarma ekranları (D0-07): ekran sınırı ve uygulamanın kök sınırı.
  errorScreen: {
    title: 'Bu ekran açılamadı',
    body: 'Bir şeyler ters gitti. Yeniden deneyebilir ya da uygulamanın başka bir bölümüne geçebilirsin.',
    retry: 'Yeniden dene',
    goNearby: "Yakınımda'ya dön",
    appTitle: 'Uygulama açılamadı',
    appBody: 'Bir şeyler ters gitti. Uygulamayı yeniden başlatmayı dene; istersen önce yedeğini al.',
    restart: 'Uygulamayı yeniden başlat',
    backupReadFailed: 'Defter okunamadı; yedek alınamadı.',
    backupCancelled: 'Yedek alma iptal edildi.',
    backupSavedOnly: 'Yedek, defterin son kaydedilen hâlinden alınır.',
    backupFromCopy: 'Asıl defter dosyası açılamadı; yedek son sağlam kopyadan alındı. Son değişikliklerin eksik olabilir.',
    details: 'Hata ayrıntısı',
    copy: 'Kopyala',
    copied: 'Hata ayrıntısı kopyalandı.',
    copyFailed: 'Kopyalanamadı. Ayrıntıyı açıp metni elle seçebilirsin.',
    // Kopyalanan metnin satır başları.
    report: {
      version: 'Uygulama sürümü',
      name: 'Hata adı',
      message: 'Hata iletisi',
      componentStack: 'Bileşen yığını',
      background: 'Son arka plan hatası',
    },
  },
  // Telefonun WebView'i uygulama için eskiyse açılan sayfa (src/lib/updatePage.ts). Uygulama o anda çalışmaz.
  webViewUpdate: {
    title: 'Telefonunun sayfa göstericisi eski',
    reason:
      'Türkiye Atlası ekranlarını telefonundaki sayfa göstericisiyle (WebView) çizer. Bu telefondaki sürüm eski olduğu için uygulama açılamıyor.',
    which: 'Telefonunda şunu güncelle:',
    newerAndroid: 'Android 10 ve üstünde: “Android System WebView”',
    olderAndroid: 'Android 8 ve 9’da: çoğu telefonda “Google Chrome”',
    how: 'Play Store’da uygulamanın adını arayıp “Güncelle”ye dokun. Sonra Türkiye Atlası’nı kapatıp yeniden aç.',
    records: 'Kayıtların silinmedi, telefonunda duruyor. Güncellemeden sonra uygulama eskisi gibi açılır.',
    help: 'Güncelleme çıkmıyorsa ya da güncellediğin hâlde bu yazı yine açılıyorsa uygulamayı silme, kayıtların da silinir; uygulamayı indirdiğin sayfadan durumu bildir.',
  },
  app: {
    // Sürüm bilgisi verilmeden yapılan yerel derlemelerde görünen sürüm adı.
    localVersion: 'yerel',
    versionLabel: (version: string) => `Sürüm ${version}`,
  },
} as const;
