// Konum saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır (OWN_PLACE_SCREEN). Kaynak kodda tarayıcı depolaması yok, konum katmanı defter ya da dosya
// katmanına, gezinme geçmişine ve günlüğe dokunmaz; il sayfası, kayıt ekranı, Ara, Rotam ve Yol üstü konum istemez.
import { describe, expect, it } from 'vitest';

// Test dosyaları dışındaki bütün kaynak dosyaların metni (derleme sırasında okunur).
const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

// Yorumlar atılır: açıklamalarda bu adların geçmesi kullanım değildir.
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function importsOf(code: string): string[] {
  return [...code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
}

// Konum katmanını içe aktarmayan modüller ve ekranlar; konum gerekiyorsa işleve dışarıdan verilir.
const PURE_MODULES = [
  '/src/components/AddOwnLink.tsx',
  '/src/components/BarRow.tsx',
  '/src/components/BottomSheet.tsx',
  '/src/components/CelebrationSheet.tsx',
  '/src/components/CheckMark.tsx',
  '/src/components/ConfirmDelete.tsx',
  '/src/components/Counter.tsx',
  '/src/components/FormField.tsx',
  '/src/components/Status.tsx',
  '/src/components/buttonClasses.ts',
  '/src/components/FormSheet.tsx',
  '/src/components/JournalNotice.tsx',
  '/src/components/KindStatusChips.tsx',
  '/src/components/ListForm.tsx',
  '/src/components/ListSwatch.tsx',
  '/src/components/MapView.tsx',
  '/src/components/PaintedMap.tsx',
  '/src/components/PhoneSettingsButton.tsx',
  '/src/components/ShareSection.tsx',
  '/src/components/Stamp.tsx',
  '/src/components/StampGrid.tsx',
  '/src/components/Switch.tsx',
  '/src/components/TripForm.tsx',
  '/src/components/ViewToggle.tsx',
  '/src/components/WidgetSync.tsx',
  '/src/components/celebrationLogic.ts',
  '/src/components/fieldClasses.ts',
  '/src/components/filterText.ts',
  '/src/components/lazyScreen.tsx',
  '/src/components/map/MapGround.tsx',
  '/src/components/map/MapLegend.tsx',
  '/src/components/map/MapMark.tsx',
  '/src/components/map/useDistrictMaps.ts',
  '/src/components/map/useMapZoom.ts',
  '/src/components/sheetClasses.ts',
  '/src/components/useLostFocusRescue.ts',
  '/src/data/atlas/merged.ts',
  '/src/data/atlas/related.ts',
  '/src/data/atlas/stops.ts',
  '/src/data/districtMap.ts',
  '/src/data/districts.ts',
  '/src/data/provinceGeometry.ts',
  '/src/data/provinceGraph.ts',
  '/src/data/turkeyMap.ts',
  '/src/lib/book/book.ts',
  '/src/lib/book/jobName.ts',
  '/src/lib/book/title.ts',
  '/src/lib/coordinates.ts',
  '/src/lib/corridor.ts',
  '/src/lib/discover.ts',
  '/src/lib/excerpt.ts',
  '/src/lib/export/gpx.ts',
  '/src/lib/export/pointSets.ts',
  '/src/lib/export/setIds.ts',
  '/src/lib/export/table.ts',
  '/src/lib/export/xlsx.ts',
  '/src/lib/export/xml.ts',
  '/src/lib/export/zip.ts',
  '/src/lib/import/gpx.ts',
  '/src/lib/import/points.ts',
  '/src/lib/import/selection.ts',
  '/src/lib/import/undo.ts',
  '/src/lib/importState.tsx',
  '/src/lib/itinerary.ts',
  '/src/lib/journal/keys.ts',
  '/src/lib/journal/lists.ts',
  '/src/lib/journal/model.ts',
  '/src/lib/journal/model.v2.ts',
  '/src/lib/journal/model.v3.ts',
  '/src/lib/journal/sections.ts',
  '/src/lib/journal/rankedScopes.ts',
  '/src/lib/journal/ranking.ts',
  '/src/lib/journal/stamps.ts',
  '/src/lib/journal/stats.ts',
  '/src/lib/journal/tripCalendar.ts',
  '/src/lib/journal/tripForm.ts',
  '/src/lib/journal/trips.ts',
  '/src/lib/journal/years.ts',
  '/src/lib/map/cluster.ts',
  '/src/lib/map/constants.ts',
  '/src/lib/map/corridor.ts',
  '/src/lib/map/ground.ts',
  '/src/lib/map/items.ts',
  '/src/lib/map/names.ts',
  '/src/lib/map/nearby.ts',
  '/src/lib/map/neighborhood.ts',
  '/src/lib/map/scene.ts',
  '/src/lib/map/view.ts',
  '/src/lib/map/zoom.ts',
  '/src/lib/mapViewState.tsx',
  '/src/lib/maps.ts',
  '/src/lib/ownDrafts.tsx',
  '/src/lib/ownForm.ts',
  '/src/lib/phoneSettings/plugin.ts',
  '/src/lib/prefs/savedRoute.ts',
  '/src/lib/print/print.ts',
  '/src/lib/provinceSort.ts',
  '/src/lib/provinceViewState.tsx',
  '/src/lib/quiz.ts',
  '/src/lib/quizGame.ts',
  '/src/lib/quizState.tsx',
  '/src/lib/release.ts',
  '/src/lib/searchCore.ts',
  '/src/lib/searchFilters.ts',
  '/src/lib/share/cacheFiles.ts',
  '/src/lib/share/cleanup.ts',
  '/src/lib/share/fileName.ts',
  '/src/lib/share/shareFile.ts',
  '/src/lib/share/shareMenu.ts',
  '/src/lib/share/useShare.ts',
  '/src/lib/share/cardContent.ts',
  '/src/lib/share/cardPainter.ts',
  '/src/lib/share/cardScene.ts',
  '/src/lib/stampGeometry.ts',
  '/src/lib/useAtlas.ts',
  '/src/lib/useToday.ts',
  '/src/lib/visitDate.ts',
  '/src/lib/widget/files.ts',
  '/src/lib/widget/loadWriter.ts',
  '/src/lib/widget/mapImage.ts',
  '/src/lib/widget/openFromWidget.ts',
  '/src/lib/widget/platformWriter.ts',
  '/src/lib/widget/plugin.ts',
  '/src/lib/widget/summary.ts',
  '/src/lib/widget/sync.ts',
  '/src/lib/widget/types.ts',
  '/src/lib/widget/writer.ts',
  '/src/screens/BookScreen.tsx',
  '/src/screens/CardScreen.tsx',
  '/src/screens/ExportScreen.tsx',
  '/src/screens/ImportScreen.tsx',
  '/src/screens/ListScreen.tsx',
  '/src/screens/ListsScreen.tsx',
  '/src/screens/MapScreen.tsx',
  '/src/screens/PassportScreen.tsx',
  '/src/screens/ProvincePassportScreen.tsx',
  '/src/screens/RankingScreen.tsx',
  '/src/screens/QuizScreen.tsx',
  '/src/screens/StatsScreen.tsx',
  '/src/screens/TripScreen.tsx',
  '/src/screens/TripsScreen.tsx',
  '/src/screens/YearScreen.tsx',
  '/src/screens/book/BookCover.tsx',
  '/src/screens/book/BookHeading.tsx',
  '/src/screens/book/BookPages.tsx',
  '/src/screens/book/BookTitle.tsx',
  '/src/screens/book/PrintPanel.tsx',
  '/src/screens/card/CardTitle.tsx',
  '/src/screens/card/SharePanel.tsx',
  '/src/screens/card/useCardImage.ts',
  '/src/screens/export/ExportTitle.tsx',
  '/src/screens/export/ImportSection.tsx',
  '/src/screens/export/PointsLink.tsx',
  '/src/screens/export/PointsSection.tsx',
  '/src/screens/export/ShareButton.tsx',
  '/src/screens/export/TableSection.tsx',
  '/src/screens/import/AddedResult.tsx',
  '/src/screens/import/ImportTitle.tsx',
  '/src/screens/import/PointList.tsx',
  '/src/screens/import/PointRow.tsx',
  '/src/screens/import/ResultLink.tsx',
  '/src/screens/import/pointMeta.ts',
  '/src/screens/itinerary/ItineraryMap.tsx',
  '/src/screens/itinerary/MoveToTrip.tsx',
  '/src/screens/itinerary/RouteEditor.tsx',
  '/src/screens/itinerary/StopRow.tsx',
  '/src/screens/itinerary/StopSheet.tsx',
  '/src/screens/itinerary/TripSheet.tsx',
  '/src/screens/itinerary/buttonClasses.ts',
  '/src/screens/itinerary/routeContext.ts',
  '/src/screens/itinerary/routeText.ts',
  '/src/screens/journal/JournalBoxes.tsx',
  '/src/screens/journal/OnThisDay.tsx',
  '/src/screens/journal/SetAsideHint.tsx',
  '/src/screens/lists/RankingSheet.tsx',
  '/src/screens/passport/ThresholdSheet.tsx',
  '/src/screens/province/ProvinceMap.tsx',
  '/src/screens/record/ListSheet.tsx',
  '/src/screens/record/ListsSection.tsx',
  '/src/screens/settings/HomeScreenSection.tsx',
  '/src/screens/trips/Calendar.tsx',
  '/src/screens/trips/DayButton.tsx',
  '/src/screens/trips/Timeline.tsx',
  '/src/screens/trips/TripBody.tsx',
  '/src/screens/trips/TripDays.tsx',
  '/src/screens/trips/TripNotFound.tsx',
  '/src/screens/trips/UndatedSheet.tsx',
  '/src/screens/trips/TripRouteLink.tsx',
  '/src/screens/trips/tripText.ts',
  '/src/screens/record/ClosedNote.tsx',
  '/src/screens/record/MapsButtons.tsx',
  '/src/screens/record/OwnRecord.tsx',
  '/src/screens/quiz/ProvinceShape.tsx',
  '/src/screens/year/GoalSheet.tsx',
  '/src/screens/year/YearMap.tsx',
  '/src/screens/year/goalSteps.ts',
];

// Konumu deftere yazabilen tek dosya: kendi yerin formu. Kullanıcı "Bulunduğum yeri yaz"a basınca noktayı forma alır,
// "Kaydet"e basınca o yerin bilgisi olarak deftere geçirir. Konum katmanı yine deftere dokunmaz.
const OWN_PLACE_SCREEN = '/src/screens/OwnPlaceScreen.tsx';

// Konum katmanını içe aktaran ekranlar ve uygulama kabuğu.
const LOCATION_USERS = [
  '/src/App.tsx',
  '/src/screens/CorridorScreen.tsx',
  '/src/screens/ItineraryScreen.tsx',
  '/src/screens/NearbyScreen.tsx',
  OWN_PLACE_SCREEN,
  '/src/screens/ProvinceScreen.tsx',
  '/src/screens/RecordScreen.tsx',
  '/src/screens/SearchScreen.tsx',
  '/src/screens/TripRouteScreen.tsx',
];

const locationModules = Object.entries(sources).filter(([path]) => path.startsWith('/src/lib/location/'));

describe('konum saklanmaz', () => {
  it('kaynak dosyalar okundu', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    expect(Object.keys(sources).some((path) => path.endsWith('.test.ts') || path.endsWith('.test.tsx'))).toBe(false);
    expect(locationModules.map(([path]) => path).sort()).toEqual([
      '/src/lib/location/capacitor.ts',
      '/src/lib/location/controller.ts',
      '/src/lib/location/react.tsx',
      '/src/lib/location/source.ts',
    ]);
  });

  it('src altında (testler hariç) localStorage, sessionStorage, indexedDB kullanılmaz', () => {
    for (const [path, code] of Object.entries(sources)) {
      expect(stripComments(code), path).not.toMatch(/\b(localStorage|sessionStorage|indexedDB)\b/);
    }
  });

  it('konum modülleri defter, dosya ya da gezinme katmanını içe aktarmaz', () => {
    for (const [path, code] of locationModules) {
      for (const specifier of importsOf(code)) {
        expect(specifier, path).not.toMatch(/journal|filesystem|navigation|route|storage/i);
      }
    }
  });

  it('konum modülleri günlüğe, geçmişe ya da adrese yazmaz, ağa istek atmaz', () => {
    for (const [path, code] of locationModules) {
      const body = stripComments(code);
      expect(body, path).not.toMatch(/\bconsole\./);
      expect(body, path).not.toMatch(/\bhistory\b|location\.hash|\bfetch\(|XMLHttpRequest|sendBeacon/);
      expect(body, path).not.toMatch(/watchPosition|requestPermissions/);
    }
  });

  it('konum katmanını yalnızca ekranlar ve uygulama kabuğu kullanır; defter katmanı konuma dokunmaz', () => {
    const users = Object.entries(sources)
      .filter(([path, code]) => !path.startsWith('/src/lib/location/') && importsOf(code).some((specifier) => /location\//.test(specifier)))
      .map(([path]) => path);
    expect(users.sort()).toEqual([...LOCATION_USERS].sort());
  });

  it('nokta yazmak için konum isteyen ve defterin yer işlemlerini konumla aynı dosyada taşıyan tek ekran kendi yerin formudur', () => {
    const usersOf = (pattern: RegExp) =>
      Object.entries(sources)
        .filter(([path, code]) => !/^\/src\/lib\/(?:location|journal)\//.test(path) && pattern.test(stripComments(code)))
        .map(([path]) => path);
    expect(usersOf(/\brequestFresh\b/)).toEqual([OWN_PLACE_SCREEN]);
    expect(usersOf(/\b(?:createOwn|updateOwn)\b/)).toEqual([OWN_PLACE_SCREEN]);
  });

  it('yeni saf modüller konum katmanını içe aktarmaz', () => {
    for (const path of PURE_MODULES) {
      expect(sources[path], path).toBeDefined();
      for (const specifier of importsOf(sources[path])) {
        expect(specifier, path).not.toMatch(/(^|\/)location(\/|$)/);
      }
    }
  });

  it('pasaport, istatistik, yıl özeti, kitap, paylaşım kartı, dışa ve içe aktarma ve Defterim klasörlerindeki her dosya saf modüller listesindedir', () => {
    const paths = Object.keys(sources).filter((path) => /^\/src\/screens\/(?:book|card|export|import|journal|passport|year)\//.test(path));
    expect(paths.length).toBeGreaterThan(4);
    expect(paths.filter((path) => !PURE_MODULES.includes(path))).toEqual([]);
  });

  it('liste, gezi ve yarışma klasörlerindeki her dosya ile kayıt sayfasının kendi yerin ve kapandı notu parçaları saf modüller listesindedir', () => {
    const paths = Object.keys(sources).filter((path) => /^\/src\/screens\/(?:lists|quiz|trips)\/|^\/src\/screens\/record\/(?:Closed|List|Own)/.test(path));
    expect(paths.length).toBeGreaterThan(12);
    expect(paths.filter((path) => !PURE_MODULES.includes(path))).toEqual([]);
  });

  it('harita ve rota klasörlerindeki her dosya saf modüller listesindedir', () => {
    const paths = Object.keys(sources).filter((path) => /^\/src\/(?:components\/map|lib\/map|screens\/itinerary)\//.test(path));
    expect(paths.length).toBeGreaterThan(15);
    expect(paths.filter((path) => !PURE_MODULES.includes(path) && !/\.testHelper\./.test(path))).toEqual([]);
  });

  it('içe alma klasöründeki her dosya saf modüller listesindedir', () => {
    const paths = Object.keys(sources).filter((path) => path.startsWith('/src/lib/import/') && !/\.testHelper\./.test(path));
    expect(paths.length).toBeGreaterThan(2);
    expect(paths.filter((path) => !PURE_MODULES.includes(path))).toEqual([]);
  });

  it('pasaport, istatistik, yıl ve gezi hesapları ayarları ve ekranları içe aktarmaz', () => {
    for (const name of ['stamps', 'stats', 'years', 'trips', 'tripCalendar', 'tripForm']) {
      const path = `/src/lib/journal/${name}.ts`;
      for (const specifier of importsOf(sources[path])) {
        expect(specifier, path).not.toMatch(/prefs|appearance|screens|components|react|capacitor|storage|controller/i);
      }
    }
  });

  it('dışa aktarmanın ve kitabın çekirdeği saf modüller listesindedir; ayarları, ekranları ve cihaz katmanını içe aktarmaz', () => {
    const paths = Object.keys(sources).filter((path) => /^\/src\/lib\/(?:book|export)\//.test(path) && !/\.testHelper\./.test(path));
    expect(paths.length).toBeGreaterThan(2);
    expect(paths.filter((path) => !PURE_MODULES.includes(path))).toEqual([]);
    for (const path of paths) {
      for (const specifier of importsOf(sources[path])) {
        expect(specifier, path).not.toMatch(/prefs|location|screens|components|react|capacitor|storage|controller/i);
      }
    }
  });

  it('harita çekirdeği defteri, ayarları ve ekran metinlerini içe aktarmaz', () => {
    const paths = Object.keys(sources).filter((path) => path.startsWith('/src/lib/map/') || path === '/src/data/provinceGraph.ts');
    expect(paths.length).toBeGreaterThan(4);
    for (const path of paths) {
      for (const specifier of importsOf(sources[path])) {
        expect(specifier, path).not.toMatch(/journal|prefs|strings|react|capacitor/i);
      }
    }
  });

  it('il sayfası, kayıt ekranı, Ara, Rotam, gezi rotası ve Yol üstü konum istemez; yalnızca bellekteki konumu okur', () => {
    for (const name of ['Province', 'Record', 'Search', 'Itinerary', 'TripRoute', 'Corridor']) {
      const path = `/src/screens/${name}Screen.tsx`;
      const body = stripComments(sources[path] ?? '');
      expect(body, path).toContain('useLocation()');
      expect(body, path).not.toMatch(/\brequest(?:Fresh)?\b|\brefresh\b|handleVisible|\binit\(/);
    }
  });
});
