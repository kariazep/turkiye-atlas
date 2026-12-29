// Android'in paylaşma menüsü ve tarayıcıda (geliştirme) indirme. Yedek (backup/exporter.ts) ve paylaşılan dosyalar
// (shareFile.ts) aynı yolu kullanır: iptal, hata ve başarı ikisinde de aynı biçimde ayrılır. Yalnızca tanınan iptal
// iletisi iptaldir; menüden dönen başka her ret hatadır.
import { Capacitor } from '@capacitor/core';

// shared: paylaşım sayfasında bir hedef seçildi; downloaded: tarayıcıda indirildi; cancelled: paylaşım kapatıldı.
export type ExportOutcome = 'shared' | 'downloaded' | 'cancelled';

// Paylaşım sayfasına verilen seçenekler (eklentinin ShareOptions'ının kullandığımız kısmı).
export interface ShareRequest {
  title: string;
  files: string[];
  dialogTitle: string;
}

// Eklenti yüzü: düz nesne (eklenti Proxy'si değil; aşağıdaki TUZAK notuna bakın).
export interface ShareApi {
  share(request: ShareRequest): Promise<unknown>;
}

// file: dosya menüden önce hazırlanamadı ya da yazılamadı; menu: hazır dosya paylaşma menüsüne verilemedi.
// Kullanıcıya görünen cümle aşamaya göre seçilir.
export type ExportStage = 'file' | 'menu';

// Dosya yazılamadı ya da menüye verilemedi; iptal hata değildir.
export class ExportError extends Error {
  readonly stage: ExportStage;

  constructor(message: string, stage: ExportStage, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ExportError';
    this.stage = stage;
  }
}

// Eklentinin iptal iletisi (Android SharePlugin: "Share canceled"; iOS: "Share canceled"). Kalıp iletinin başına
// bağlıdır: dosya sağlayıcısının hata iletisi dosya yolunu taşır; yolda "cancel" geçmesi hatayı sessiz iptale
// çevirmemelidir. Eklentinin iletisi değişirse scripts/android-share.test.mjs kırılır.
const CANCEL_PATTERN = /^\s*share cancell?ed/i;

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (error !== null && typeof error === 'object' && 'message' in error) {
    const message = (error as { message: unknown }).message;
    return typeof message === 'string' ? message : '';
  }
  return typeof error === 'string' ? error : '';
}

// Paylaşımın reddedilmesini sınıflandırır: iptal mi, hata mı. Yalnızca tanınan iptal iletisi iptaldir (sessiz
// kalınır); tanınmayan ve boş ileti de hatadır. Android eklentisi (9.0.2) dosya sağlayıcısı dosyayı veremezse
// sağlayıcının kendi iletisiyle, ileti yoksa boş iletiyle reddeder ve menüyü yine de dosyasız açar; bu yüzden
// bilinen hata iletileri listesine güvenilmez.
export function classifyShareError(error: unknown): 'cancelled' | 'failed' {
  return CANCEL_PATTERN.test(errorMessage(error)) ? 'cancelled' : 'failed';
}

// Paylaşma menüsünü açar ve kapanmasını bekler. Dosya menüye verilemezse 'menu' aşamasında ExportError fırlar.
export async function openShareMenu(request: ShareRequest, load: () => Promise<ShareApi>): Promise<'shared' | 'cancelled'> {
  let share: ShareApi;
  try {
    share = await load();
  } catch (error) {
    throw new ExportError('Paylaşım açılamadı', 'menu', { cause: error });
  }
  try {
    await share.share(request);
    return 'shared';
  } catch (error) {
    if (classifyShareError(error) === 'cancelled') {
      return 'cancelled';
    }
    throw new ExportError('Paylaşım açılamadı', 'menu', { cause: error });
  }
}

// TUZAK: Capacitor eklenti nesnesi (registerPlugin'in Proxy'si) her özellik adı için bir yöntem döndürür,
// "then" için de. Bu yüzden eklenti hiçbir zaman bir promise'in çözüm değeri olmamalı: JavaScript onu
// "thenable" sanıp proxy.then(...) çağırır ve promise sonsuza dek askıda kalır. Yükleyiciler, eklentinin
// yalnızca gereken yöntemlerini saran düz nesneler döndürür (src/lib/location/capacitor.ts ile aynı biçim).
let sharePromise: Promise<ShareApi> | undefined;

export function loadShare(): Promise<ShareApi> {
  sharePromise ??= import('@capacitor/share').then(
    ({ Share }): ShareApi => ({
      share: (request) => Share.share(request),
    }),
  );
  return sharePromise;
}

export function isPhone(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform();
}

// Tarayıcıda (geliştirme) indirme: geçici bağlantı. Tarayıcı depolamasına hiçbir şey yazılmaz.
export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // İndirme başladıktan sonra geçici adres bırakılır.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
