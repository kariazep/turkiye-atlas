# Türkiye Atlası

81 il için gezi ve lezzet atlası. Kaynağı açık, ticari olmayan proje; Android uygulaması (APK); sunucu, hesap ve ücretli servis yok. Lisanslar: kod `LICENSE.md`, kayıt metinleri ve belgeler `LICENSE-CONTENT.txt`, atıflar `NOTICE.md`.

## Önce oku
Süreç belgeleri bu depoda tutulmaz. Katkı kuralları `CONTRIBUTING.md`'dedir.

## Yığın
Capacitor 9 + React + Vite + TypeScript + Tailwind CSS. Sürümler kurulumdan önce resmî belgeden doğrulanır.

## Komutlar
Node.js 24 gerekir. `npm run dev` (tarayıcıda aç), `npm run lint`, `npm test`, `npm run build`, `npm run android:sync` (derle ve Android'e aktar). APK, GitHub Actions'taki “APK derle” iş akışında derlenir; ayrıntı `docs/GELISTIRME.md`'de.

## Kurallar
- Tasarım değerleri yalnızca tema dosyasından (`src/theme.css`) okunur.
- Kod içi adlar İngilizce, yorumlar Türkçe; kullanıcıya görünen metinler tek yerde.
- Kişisel kayıt tarayıcı depolamasında tutulmaz; uygulamanın özel klasöründeki dosyada tutulur.
- Uygulama hiçbir sunucuya veri göndermez.
- İçerik metni başka kaynaktan kopyalanmaz; notlar kendi cümlelerimizle yazılır.
- Her iş kendi dalında yürür.

## Model kadrosu
- Planlama ve kontrol: Fable. Geliştirme oturumunun ana modeli: Opus; danışman: Fable.
- Ürün kodunu yalnızca `kod-yazari` alt ajanı (Sonnet) yazar; `denetci` (Opus) salt okunur denetler; `yardimci` (Haiku) arama ve özet yapar.

## Onaysız yapılmayacaklar
commit ve push (kart izin vermedikçe), bağımlılık ekleme, dosya silme, gizli değişken ekleme, ana dala birleştirme, sürüm etiketi, imza anahtarına dokunma.
