// Ana ekran widget'ının ortak biçimleri. Özet dosyasını uygulama yazar, Android tarafı yalnızca okur
// (android/…/AtlasWidgetProvider.java): alan adları iki tarafın sözleşmesidir, tek tarafta değiştirilmez.
import type { Journal } from '../journal/model';
import type { ThemeChoice } from '../prefs/prefs';

// Günün kaydı, bir gün için.
export interface WidgetDay {
  // Yerel gün (YYYY-AA-GG).
  readonly date: string;
  readonly name: string;
  // Tür ve il ("Tatlı · Gümüşhane"); türü "diğer" olan kayıtta yalnızca il.
  readonly meta: string;
  // Kaydın adresi, "#/" olmadan ("il/29/lezzet/<kimlik>").
  readonly route: string;
}

// ozet.json'un içeriği. Metinler hazırdır; Android tarafı hesap yapmaz, cümle kurmaz.
export interface WidgetSummary {
  readonly v: 1;
  readonly theme: ThemeChoice;
  // "15", "/ 81", "ilde iz bıraktın", "/ 81 il"
  readonly count: string;
  readonly total: string;
  readonly caption: string;
  readonly totalShort: string;
  // Haritanın ve sayının okunuşu.
  readonly countSpoken: string;
  // Aynı klasördeki PNG'lerin adları.
  readonly mapLight: string;
  readonly mapDark: string;
  readonly dayLabel: string;
  // Bugünden başlayan 60 gün.
  readonly days: readonly WidgetDay[];
}

// Özetin yazılacağı an: okunabilen defter, seçili tema ve yerel bugün.
export interface WidgetRequest {
  readonly journal: Journal;
  readonly theme: ThemeChoice;
  readonly today: string;
}

// Özeti yazan. Aynı anda tek yazım yürür; hata, isteği yapana fırlatılır.
export interface WidgetWriter {
  // Özet yazılınca (ya da içerik zaten aynıysa) çözülür; yazıldıysa ana ekrandaki widget'lar da yenilenmiştir.
  write(request: WidgetRequest): Promise<void>;
  // Klasörü içindekilerle siler; klasör yoksa bir şey yapmaz.
  clear(): Promise<void>;
}

export interface WidgetStatus {
  // Ana ekrandaki widget sayısı.
  readonly count: number;
  // Telefonun ana ekran uygulaması, uygulamadan eklemeyi destekliyor mu.
  readonly canPin: boolean;
}

// Eklentinin yüzü (android/…/AtlasWidgetPlugin.java).
export interface WidgetApi {
  status(): Promise<WidgetStatus>;
  // Ana ekrandaki widget'ları özetten yeniden çizer.
  refresh(): Promise<void>;
  // Android'in ekleme sorusunu açar; açılamazsa hata fırlatır. Kullanıcının ne yanıt verdiği bilinmez.
  pin(): Promise<void>;
}
