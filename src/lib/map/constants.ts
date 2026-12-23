// Harita hesabının sabitleri. "Piksel" 312 genişlikteki hesap çerçevesinin pikselidir: harita her telefonda bu
// çerçevede hesaplanır, çizim kapsayıcıya oranlanır.
export const FRAME_WIDTH = 312;
// Çerçeve yüksekliğinin genişliğe oranı bu iki değer arasında kalır.
export const MIN_FRAME_RATIO = 0.8;
export const MAX_FRAME_RATIO = 1.1;
// Sığdırılan kutunun dört yanındaki boşluk; kenardaki işaretin tamamı görünsün.
export const FRAME_MARGIN = 22;

// İğne ve kümenin çapı.
export const PIN_SIZE = 28;
export const CLUSTER_SIZE = 32;
// Konum noktasının ve bir işaretin altında kalınca çevresine çizilen halkanın çapı. Halka, seçili kümenin halkasının (40)
// da dışında kalır.
export const POSITION_DOT_SIZE = 14;
export const POSITION_RING_SIZE = 48;
// Yazı boyu ayarının katsayıları (theme.css, --text-scale): haritadaki adların yeri yazının boyuna göre hesaplanır.
export const TEXT_SCALES = { normal: 1, large: 1.15, largest: 1.3 } as const;
// İki işaretin merkezleri arasındaki en az uzaklık (dokunma hedefi).
export const MIN_MARK_DISTANCE = 44;

// Üyeleri birbirine bundan yakın kümeye yaklaşılmaz, üyeler listelenir (km).
export const LIST_SPREAD_KM = 0.3;
// Çizimi olmayan ilçenin haritası en az bu kadar geniştir (km).
export const MIN_DISTRICT_KM = 5;
// Görünüme sığdırılan kutunun en küçük kenarı (harita birimi; 1 birim yaklaşık 1,7 km).
export const MIN_BOX_UNITS = 0.2;
