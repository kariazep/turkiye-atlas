import { useEffect } from 'react';
import { ScreenErrorBoundary } from './components/ErrorBoundary';
import { IntroProvider } from './components/Intro';
import { lazyScreen } from './components/lazyScreen';
import { MarkSheetProvider } from './components/MarkSheet';
import { WidgetSync } from './components/WidgetSync';
import { provinces } from './data/provinces';
import { registerBackButton } from './lib/backButton';
import { ImportProvider } from './lib/importState';
import { JournalProvider } from './lib/journal/react';
import { JournalViewProvider } from './lib/journalViewState';
import { LocationProvider } from './lib/location/react';
import { MapViewProvider } from './lib/mapViewState';
import { NavigationProvider, useNavigation } from './lib/navigation';
import { OwnDraftProvider } from './lib/ownDrafts';
import type { PrefsController } from './lib/prefs/controller';
import { PrefsProvider } from './lib/prefs/react';
import { ProvinceViewProvider } from './lib/provinceViewState';
import { QuizProvider } from './lib/quizState';
import { formatRoute } from './lib/route';
import { SearchProvider } from './lib/searchState';
import { BookHeading } from './screens/book/BookHeading';
import { CardTitle } from './screens/card/CardTitle';
import { CopiesScreen } from './screens/CopiesScreen';
import { CorridorScreen } from './screens/CorridorScreen';
import { ExportTitle } from './screens/export/ExportTitle';
import { FaqScreen } from './screens/FaqScreen';
import { HelpScreen } from './screens/HelpScreen';
import { ImportTitle } from './screens/import/ImportTitle';
import { ItineraryScreen } from './screens/ItineraryScreen';
import { JournalScreen } from './screens/JournalScreen';
import { ListScreen } from './screens/ListScreen';
import { ListsScreen } from './screens/ListsScreen';
import { MapScreen } from './screens/MapScreen';
import { NearbyScreen } from './screens/NearbyScreen';
import { OwnPlaceScreen } from './screens/OwnPlaceScreen';
import { PassportScreen } from './screens/PassportScreen';
import { ProvincePassportScreen } from './screens/ProvincePassportScreen';
import { ProvinceScreen } from './screens/ProvinceScreen';
import { ProvincesScreen } from './screens/ProvincesScreen';
import { ListRankingScreen, RankingScreen } from './screens/RankingScreen';
import { QuizScreen } from './screens/QuizScreen';
import { RecordScreen } from './screens/RecordScreen';
import { SearchScreen } from './screens/SearchScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SourcesScreen } from './screens/SourcesScreen';
import { StatsScreen } from './screens/StatsScreen';
import { TripRouteScreen } from './screens/TripRouteScreen';
import { TripScreen } from './screens/TripScreen';
import { TripsScreen } from './screens/TripsScreen';
import { WhatsNewScreen } from './screens/WhatsNewScreen';
import { YearScreen } from './screens/YearScreen';
import { strings } from './strings';

// Seyrek açılan ekranların kodu açılış parçasına girmez.
const BookScreen = lazyScreen(async () => (await import('./screens/BookScreen')).BookScreen, {
  title: ({ route }) => <BookHeading route={route} />,
  failed: strings.book.loadFailed,
});
const CardScreen = lazyScreen(async () => (await import('./screens/CardScreen')).CardScreen, {
  title: () => <CardTitle />,
  failed: strings.card.failed,
});
const ExportScreen = lazyScreen(async () => (await import('./screens/ExportScreen')).ExportScreen, {
  title: () => <ExportTitle />,
  failed: strings.share.failed,
});
const ImportScreen = lazyScreen(async () => (await import('./screens/ImportScreen')).ImportScreen, {
  title: () => <ImportTitle />,
  failed: strings.share.failed,
});

// Uygulama kabuğu: defter, cihaz ayarları, konum, arama, Defterim, il sayfası, harita ve yarışma durumu, kendi yerin taslakları, içe alınan dosya, gezinme, işaret sayfası ve tanıtım sağlayıcıları, ana ekran widget'ının ucu, durum çubuğu örtüsü ve geçerli ekran.
// prefsController: main.tsx'in açılışta okuduğu ayarlar; verilmezse (testler) sağlayıcı kendisi kurar.
export function App({ prefsController }: { prefsController?: PrefsController }) {
  // Android geri tuşu; etkiler sunucu tarafı çizimde çalışmaz, StrictMode'un çift çağrısını temizlik karşılar.
  useEffect(() => registerBackButton(), []);
  return (
    <JournalProvider>
      <PrefsProvider controller={prefsController}>
        <LocationProvider>
          <SearchProvider>
            <JournalViewProvider>
              <ProvinceViewProvider>
                <MapViewProvider>
                  <OwnDraftProvider>
                    <ImportProvider>
                      <NavigationProvider>
                        <WidgetSync />
                        <MarkSheetProvider>
                          <IntroProvider>
                            <StatusBarScrim />
                            <QuizProvider>
                              <ScreenErrorBoundary>
                                <CurrentScreen />
                              </ScreenErrorBoundary>
                            </QuizProvider>
                          </IntroProvider>
                        </MarkSheetProvider>
                      </NavigationProvider>
                    </ImportProvider>
                  </OwnDraftProvider>
                </MapViewProvider>
              </ProvinceViewProvider>
            </JournalViewProvider>
          </SearchProvider>
        </LocationProvider>
      </PrefsProvider>
    </JournalProvider>
  );
}

// Uygulama kenardan kenara çalışır; kaydırılan içerik Android durum çubuğu simgelerinin altında görünmesin.
function StatusBarScrim() {
  return <div aria-hidden="true" className="fixed inset-x-0 top-0 z-20 h-[env(safe-area-inset-top)] bg-paper print:hidden" />;
}

function CurrentScreen() {
  const { route } = useNavigation();
  if (route.name === 'nearby') {
    return <NearbyScreen />;
  }
  if (route.name === 'provinces') {
    return <ProvincesScreen />;
  }
  if (route.name === 'map') {
    return <MapScreen />;
  }
  if (route.name === 'itinerary') {
    return <ItineraryScreen />;
  }
  if (route.name === 'corridor') {
    return <CorridorScreen />;
  }
  if (route.name === 'journal') {
    return <JournalScreen />;
  }
  if (route.name === 'passport') {
    return <PassportScreen />;
  }
  if (route.name === 'stats') {
    return <StatsScreen />;
  }
  if (route.name === 'year') {
    return <YearScreen year={route.year} />;
  }
  if (route.name === 'bookYear' || route.name === 'bookTrip') {
    // key: başka kitapta anahtarlar baştaki hâline döner.
    return <BookScreen key={formatRoute(route)} route={route} />;
  }
  if (route.name === 'cardMap' || route.name === 'cardYear' || route.name === 'cardTrip') {
    // key yok: kart değişince ekran sökülmez, odak seçimin yapıldığı yerde kalır.
    return <CardScreen route={route} />;
  }
  if (route.name === 'trips') {
    return <TripsScreen />;
  }
  if (route.name === 'trip') {
    return <TripScreen key={route.id} id={route.id} />;
  }
  if (route.name === 'tripRoute') {
    return <TripRouteScreen key={route.id} id={route.id} />;
  }
  if (route.name === 'lists') {
    return <ListsScreen />;
  }
  if (route.name === 'list') {
    return <ListScreen key={route.id} id={route.id} />;
  }
  if (route.name === 'ownNew') {
    return <OwnPlaceScreen key="new" />;
  }
  if (route.name === 'ownEdit') {
    return <OwnPlaceScreen key={`${route.type}/${route.id}`} target={{ type: route.type, id: route.id }} />;
  }
  if (route.name === 'ranking') {
    return <RankingScreen key={`${route.kind}/${route.sub}`} kind={route} />;
  }
  if (route.name === 'listRanking') {
    return <ListRankingScreen key={route.id} id={route.id} />;
  }
  if (route.name === 'quiz') {
    return <QuizScreen />;
  }
  if (route.name === 'search') {
    return <SearchScreen />;
  }
  if (route.name === 'settings') {
    return <SettingsScreen />;
  }
  if (route.name === 'copies') {
    return <CopiesScreen />;
  }
  if (route.name === 'export') {
    // Anahtarsız: küme değişince ekran yeniden kurulmaz.
    return <ExportScreen set={route.set} />;
  }
  if (route.name === 'import') {
    return <ImportScreen />;
  }
  if (route.name === 'sources') {
    return <SourcesScreen />;
  }
  if (route.name === 'whatsnew') {
    return <WhatsNewScreen />;
  }
  if (route.name === 'help') {
    return <HelpScreen />;
  }
  if (route.name === 'faq') {
    return <FaqScreen />;
  }
  // parseRoute plakayı 1..81 ile sınırlar; yine de bulunamazsa listeye düşülür.
  const province = provinces.find((item) => item.plate === route.plate);
  if (!province) {
    return <ProvincesScreen />;
  }
  if (route.name === 'passportProvince') {
    return <ProvincePassportScreen key={province.plate} province={province} />;
  }
  if (route.name === 'province') {
    return <ProvinceScreen province={province} section={route.section} />;
  }
  return <RecordScreen key={`${route.type}/${route.id}`} province={province} type={route.type} id={route.id} />;
}
