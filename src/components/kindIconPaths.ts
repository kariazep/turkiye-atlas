// Tür simgelerinin çizim verisi: 20×20 alan, 1,5 çizgi, dolgusuz. Hepsi kendi çizimimizdir; hazır setten alınmaz.
// Dinî ve millî simge kullanılmaz: yapı kendi biçimiyle anlatılır. Eksik tür derlemeyi düşürür.
// scripts/icon-sheet.ts bu dosyayı Node ile açar; bu yüzden yalnızca tür, `.ts` uzantısıyla içe aktarılır.
import type { BuyKind, FoodCategory, PlaceKind, VenueRole } from '../data/atlas/types.ts';

export const PLACE_ICON_PATHS = {
  // Burçlu sur ve kapı
  kale: 'M3 17V7h2.5v2h2V7h5v2h2V7H17v10zM8.5 17v-4a1.5 1.5 0 013 0v4',
  // Kubbe ve minare
  cami: 'M2.5 17v-5.5h10V17zM3.5 11.5a4 4 0 018 0M6 17v-1.5a1.5 1.5 0 013 0V17M15 17V6.5L16.25 3l1.25 3.5V17zM15 9.5h2.5',
  // Beşik çatılı yapı (yanları alçak) ve kemerli kapı
  kilise: 'M6 17V7.5L10 3l4 4.5V17M6 11l-3.5 2v4h15v-4L14 11M8.5 17v-2.5a1.5 1.5 0 013 0V17M10 8.5V9',
  // Külahlı kümbet: yuvarlak gövde, sivri külah
  turbe: 'M10 2.5l5 6.5q-5 2-10 0zM6.5 9.75V17h7V9.75M9 17v-2.5a1 1 0 012 0V17M4.5 17h11',
  // Sütunlu cephe
  muze: 'M2.5 7.5L10 3l7.5 4.5zM4.5 7.5v7M8.25 7.5v7M11.75 7.5v7M15.5 7.5v7M3.5 14.5h13M2.5 17h15',
  // Kemerli mağara ağzı
  magara: 'M2.5 17c1-7 4-11 7.5-11s6.5 4 7.5 11zM8 17v-3a2 2 0 014 0v3',
  // İki dalga çizgisi
  gol: 'M3 8c1.6-1.5 3.2-1.5 4.7 0s3.1 1.5 4.6 0 3.1-1.5 4.7 0M3 13c1.6-1.5 3.2-1.5 4.7 0s3.1 1.5 4.6 0 3.1-1.5 4.7 0',
  // Eğik baraj gövdesi ve su çizgisi
  baraj: 'M10.5 17V4h2l5 13zM2.5 8c.95-1.1 1.9-1.1 2.75 0s1.8 1.1 2.75 0M2.5 12.5c.95-1.1 1.9-1.1 2.75 0s1.8 1.1 2.75 0',
  // Kemerli köprü
  kopru: 'M2.5 15.5v-5Q10 4.5 17.5 10.5v5h-3a4.5 4.5 0 00-9 0z',
  // Su çizgisi ve üç buhar
  kaplica: 'M2.5 15.5c1.7-1.6 3.4-1.6 5 0s3.3 1.6 5 0 3.3-1.6 5 0M6 11.5c-1.5-2 1.5-3.5 0-6M10 11.5c-1.5-2.5 1.5-5 0-8M14 11.5c-1.5-2 1.5-3.5 0-6',
  // Dağ yamacı ve kayak izi
  kayak: 'M2.5 11L7.5 3.5l3.5 5L13 6l4.5 5M6 17.5c0-3.5 5-1.5 5-5.5M10.5 17.5c0-3.5 4.5-1.5 4.5-5',
  // Üç sütun ve alınlık: sağdaki sütun yarım, alınlık kırık (müzeden böyle ayrılır)
  'tarihi-alan': 'M2.5 7L8 3.5 12 6v1zM4 7v10M9.5 7v10M15 11v6M13.5 11h3M2.5 17h15',
  // Çam ağacı
  doga: 'M10 2.5l3.75 5h-7.5zM10 7.5l5 6H5zM10 13.5v4',
  // Harita iğnesi
  diger: 'M10 17.5C6.5 13.75 4.5 11 4.5 8.25a5.5 5.5 0 0111 0c0 2.75-2 5.5-5.5 9.25zM8 8.25a2 2 0 104 0 2 2 0 10-4 0',
  // Dar kule ve ışık
  kule: 'M7.5 17l1-9h3l1 9zM7.5 8h5M8.5 8V5L10 3l1.5 2v3M6 5.5L3 4.5M6 7.5l-3 1M14 5.5l3-1M14 7.5l3 1',
  // Kaide üstünde dikilitaş
  anit: 'M8 13L8.75 5 10 2.5 11.25 5 12 13M6 13h8v4H6zM3.5 17h13',
  // Tenteli dükkân
  carsi: 'M2.5 8L4 3h12l1.5 5a2.5 2.5 0 01-5 0 2.5 2.5 0 01-5 0 2.5 2.5 0 01-5 0zM4 10.5V17h12v-6.5M8 17v-3h4v3',
  // İki ev
  koy: 'M2.5 17v-5L6 9l3.5 3v5zM8.5 8L13 4l4.5 4v9h-8M13.5 17v-3.5',
  // Yuvarlak taçlı ağaç ve bank
  park: 'M2.5 7a4 4 0 108 0 4 4 0 10-8 0M6.5 8v9M11.5 11h6M11.5 14h6M12.5 14v3M16.5 14v3',
  // Dürbün
  seyir: 'M2.5 13.25a3.25 3.25 0 106.5 0 3.25 3.25 0 10-6.5 0M11 13.25a3.25 3.25 0 106.5 0 3.25 3.25 0 10-6.5 0M2.75 12L4.5 4.5h3V8h5V4.5h3L17.25 12M9 12.5q1-.75 2 0',
} satisfies Record<PlaceKind, string>;

export const FOOD_ICON_PATHS = {
  // Buharı tüten kâse
  yemek: 'M3 10h14a7 7 0 01-14 0zM7 7c0-1 1-1 1-2M10 7c0-1 1-1 1-2M13 7c0-1 1-1 1-2',
  // Kâse ve üstünde kaşık
  corba: 'M2.5 10.5h15c0 3-2 5.5-4.5 6.5H7c-2.5-1-4.5-3.5-4.5-6.5zM3 5.75h5.5a2.75 2 0 01-5.5 0zM8.5 5.75l8-2.75',
  // Üstü çizikli somun
  ekmek: 'M2.5 12C2.5 8 6 6 10 6s7.5 2 7.5 6c0 2-1 3-3 3h-9c-2 0-3-1-3-3zM6 8.5L7.5 11M9.5 8l1.5 2.5M13 8.5l1.5 2.5',
  // Kâğıt kalıpta kek
  tatli: 'M5.5 11.5h9l-1 5.5h-7zM5 11.5a5 4.5 0 0110 0M10 7V5',
  // Delikli peynir dilimi
  peynir: 'M2.5 9L12.5 4c3 0 5 2 5 5v7.5h-15zM2.5 9h15M5.5 12.75a1.5 1.5 0 103 0 1.5 1.5 0 10-3 0M13 12v.01',
  // Saplı, yapraklı meyve
  meyve: 'M10 8c-3-1.75-6.5-.25-6.5 3.75 0 3.25 2.5 5.75 4.75 5.75.75 0 1-.25 1.75-.25s1 .25 1.75.25c2.25 0 4.75-2.5 4.75-5.75C16.5 7.75 13 6.25 10 8zM10 8c0-2-.5-3.5-2-5M10 6c.5-2.5 2.5-3.5 5-3-.25 2.5-2.5 3.5-5 3z',
  // İnce belli bardak ve tabağı
  icecek: 'M5.5 2.5h9c0 3-2 4.25-2 6s1.75 2.5 1.75 4.5c0 1.25-.75 2-2 2h-4.5c-1.25 0-2-.75-2-2 0-2 1.75-2.75 1.75-4.5s-2-3-2-6zM6.25 5.5h7.5M3.5 16q6.5 3 13 0',
  // Boş tabak: iç içe iki halka
  diger: 'M2.5 10a7.5 7.5 0 1015 0 7.5 7.5 0 10-15 0M6 10a4 4 0 108 0 4 4 0 10-8 0',
  // Başak
  'sebze-bakliyat':
    'M10 17.5V6.5M10 6.5c-1.5-1.5-1.5-2.75 0-4 1.5 1.25 1.5 2.5 0 4zM10 10.5c-2.5 0-4-1.25-4-3.5 2.5 0 4 1.25 4 3.5zM10 10.5c2.5 0 4-1.25 4-3.5-2.5 0-4 1.25-4 3.5zM10 15c-2.5 0-4-1.25-4-3.5 2.5 0 4 1.25 4 3.5zM10 15c2.5 0 4-1.25 4-3.5-2.5 0-4 1.25-4 3.5z',
  // Kapaklı kavanoz
  kiler: 'M6 2.5h8v3H6zM6.5 5.5c0 1.5-2 1.75-2 4V16c0 1 .5 1.5 1.5 1.5h8c1 0 1.5-.5 1.5-1.5V9.5c0-2.25-2-2.5-2-4M4.5 10h11M4.5 14h11',
  // Petek gözü: birbirine yaslanmış üç göz
  bal: 'M7 3.5l3 1.75v3.5L7 10.5 4 8.75v-3.5zM13 3.5l3 1.75v3.5l-3 1.75-3-1.75M10 5.25l3-1.75M7 10.5V14l3 1.75L13 14v-3.5',
  // Fındık: sivri uçlu yemiş ve dibindeki açık renkli taban
  kuruyemis: 'M10 2.5c1.25 2 6.5 3 6.5 8.25 0 4-3 6.75-6.5 6.75s-6.5-2.75-6.5-6.75C3.5 5.5 8.75 4.5 10 2.5zM4.25 13.5q5.75-4 11.5 0',
  // Balık
  'et-balik': 'M2.5 10c3-5 8-5.5 11.5 0-3.5 5.5-8.5 5-11.5 0zM14 10l3.5-3.5v7zM6 9.25h.01M9 7.5q1.25 2.5 0 5',
} satisfies Record<FoodCategory, string>;

export const VENUE_ICON_PATHS = {
  // Çatal ve kaşık
  'yeme-icme': 'M3.5 2.5V6a2.5 2.5 0 005 0V2.5M6 2.5v15M11.5 6a2.5 3.5 0 105 0 2.5 3.5 0 10-5 0M14 9.5v8',
  // Alışveriş torbası
  satis: 'M4 7h12l1 10.5H3zM7 10V5.5a3 3 0 016 0V10',
} satisfies Record<VenueRole, string>;

export const BUY_ICON_PATHS = {
  // Testi
  'el-sanati': 'M5.5 2.5h5M6 2.5V6C4 7 3 9 3 11.5c0 2.75 1.25 4.75 3 6h4c1.75-1.25 3-3.25 3-6C13 9 12 7 10 6V2.5M10 4h2.5c4.5 0 5.5 5 .25 6M3 12h10',
  // Kurdeleli paket
  hediyelik: 'M2.5 7h15v3.5h-15zM4 10.5v7h12v-7M10 7v10.5M10 7C8.5 3.5 7 2.5 5.75 2.5c-2.25 0-2 4 0 4.5M10 7c1.5-3.5 3-4.5 4.25-4.5 2.25 0 2 4 0 4.5',
} satisfies Record<BuyKind, string>;
