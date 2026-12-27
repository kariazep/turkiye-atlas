# Geliştirme rehberi

Uygulamayı bilgisayarda çalıştırmak, APK'yı derlemek ve kayıtları güncel tutmak için gerekenler. Kod ve kayıt gönderme kuralları [CONTRIBUTING.md](../CONTRIBUTING.md) dosyasındadır.

## Klasörler

| Yol | İçinde ne var |
|---|---|
| `src/` | Uygulama: ekranlar, bileşenler, defter ve harita hesabı |
| `src/data/atlas/` | 81 ilin kayıtları, il başına bir JSON dosyası |
| `android/` | Android projesi, widget ve yazdırma eklentisi |
| `scripts/` | Doğrulama, veri çekme, föy ve aylık kontrol betikleri |
| `data-raw/` | Kayıt hazırlarken başvurulan açık veri; uygulamaya paketlenmez ([ayrıntı](../data-raw/README.md)) |
| `docs/` | Kullanım kılavuzu (uygulamada da görünür), içerik kuralları, kapsam tablosu |

## Komutlar
Node.js 24 ya da üstü gerekir.

| Komut | Ne yapar |
|---|---|
| `npm install` | Bağımlılıkları kurar |
| `npm run dev` | Uygulamayı tarayıcıda açar |
| `npm run lint` | Kod denetimi (uyarıya izin yok) |
| `npm test` | Testleri bir kez çalıştırır |
| `npm run validate:atlas` | Atlas içerik dosyalarını (`src/data/atlas/`) doğrular |
| `npm run coverage` | İl dosyalarından kapsam tablosunu (`docs/KAPSAM.md`) yeniden üretir; il dosyası değişince çalıştırılır, yoksa `npm test` hata verir |
| `npm run coverage -- --check` | Kapsam tablosunun güncel olduğunu denetler, dosyayı değiştirmez |
| `npm run build` | Tür denetimi ve üretim derlemesi (`dist/`) |
| `npm run preview` | Derlenmiş sürümü tarayıcıda gösterir |
| `npm run android:sync` | Derler ve Android projesine aktarır |
| `npm run check:offline` | Derlemeden sonra: `dist/` içinde izinsiz dış adres ya da ağ çağrısı olmadığını denetler |
| `npm run check:apk -- <apk>` | Derlenmiş APK'nın izinlerini `android/izin-listesi.txt` ile karşılaştırır; Android SDK'daki `aapt2` gerekir (`ANDROID_HOME`) |
| `npm run check:monthly -- --out <klasör> --state <dosya>` | Eskiyen kayıtları arar ve sonucu `<klasör>/sonuc.json` dosyasına yazar; ağ ister, depoyu değiştirmez ([Aylık kontrol](#aylık-kontrol)) |
| `npm run apply:lists` | Resmî listelerden okunan alanları (`data-raw/liste/*.json`) atlasa yazar; `-- --check` yalnızca ayrılıkları gösterir |
| `npm run match:osm` | Yer ve mekânların OpenStreetMap kimlik adaylarını (`data-raw/kimlik/osm-adaylari.json`) yeniden üretir |
| `npm run build:map -- <geojson>` | Natural Earth dosyasından Türkiye haritasını (`src/data/turkey-map.json`) yeniden üretir; kaynak dosya depoda yoktur |
| `npm run build:graph` | İl komşuluklarını ve il merkezlerini yeniden üretir |

Gözle bakmak için föy üreten betikler `out/` klasörüne ya da ekrana yazar, depoya bir şey eklemez: `node scripts/map-sheet.ts <plaka>` (il haritası), `node scripts/stamp-sheet.ts` (81 damga), `node scripts/icon-sheet.ts` (tür simgeleri). `node scripts/release-stats.ts <eski klasör> <yeni klasör>` bir sürümün yeni ve güncellenen kayıt sayısını verir.

## Denetim iş akışı
Pull request açıldığında ya da güncellendiğinde ve `main` dışındaki bir dala gönderimde “Denetim” iş akışı çalışır (`.github/workflows/denetim.yml`). Bağımlılıkları `npm ci` ile kurar, sonra sırayla `npm run lint`, `npm test`, `npm run validate:atlas`, `npm run coverage -- --check`, `npm run build` ve `npm run check:offline` komutlarını çalıştırır. Aynı iş akışındaki ikinci iş (`android`) web derlemesini Android projesine aktarır, APK'yı imzasız derler ve izinlerini denetler (`npm run check:apk`). İki iş de gizli değişken kullanmaz ve hiçbir şey yayımlamaz. Gönderimin son kaydının iletisinde `[skip ci]` yazıyorsa bu iş akışı da başlamaz; bu yüzden ibareyi dal kayıtlarında değil, yalnızca `main` dalına birleştirme kaydında kullan. Birleştirme çakışması olan pull request'te `pull_request` çalışması başlamaz; dala gönderim çalışması yine başlar. İlk işin denetimini elde yapmak için o komutları depo klasöründe aynı sırayla çalıştır; APK izin denetimi ayrıca Android SDK ister.

APK izin denetimi, derlenen APK'nın kullandığı her iznin `android/izin-listesi.txt` dosyasında yazmasını ister; `aapt2`'nin izin dökümünde görünmeyen etiketler kaçmasın diye birleşik manifest de okunur. Yeni bir izin gerekiyorsa bu dosyaya eklenir ve gerekçesi pull request'te yazılır; `INTERNET` eklenemez. Listedeki `ACCESS_NETWORK_STATE` konum eklentisinin kitaplığından gelir; yalnızca bağlantı durumunu okur, `INTERNET` olmadan veri gönderilemez.

İş akışlarındaki eylemler etiketle değil tam commit SHA'sıyla sabitlidir ve yanındaki yorum sürümü gösterir; sürüm yükseltirken SHA (`gh api repos/actions/<eylem>/git/ref/tags/<sürüm>` ile bulunur) ve yorum birlikte değiştirilir.

## APK nasıl derlenir
APK'yı GitHub Actions derler (`.github/workflows/apk.yml`, “APK derle”). `main` dalına gönderimde ve elle başlatıldığında sırayla lint, test, web derlemesi, çevrimdışı denetimi (`npm run check:offline`) ve Android derlemesi çalışır; imzalı derlemede ardından APK izin denetimi (`npm run check:apk`) gelir. Çevrimdışı denetimi ihlal bulursa APK derlenmez ve sürüm yayımlanmaz; izin denetimi ihlal bulursa sürüm yayımlanmaz. Yalnızca `docs/` ya da `.md` dosyaları değiştiyse ya da gönderimin son kaydının iletisinde `[skip ci]` yazıyorsa başlamaz.

İmza için iki gizli değişken gerekir. İkisini de yalnızca depo sahibi, GitHub'da Settings → Secrets and variables → Actions bölümünde tanımlar:

| Gizli değişken | İçeriği |
|---|---|
| `ATLAS_KEYSTORE_PASSWORD` | Anahtar dosyasının parolası; en az 12 karakter |
| `ATLAS_KEYSTORE_BASE64` | Parola korumalı PKCS12 anahtar dosyasının base64 hâli |

- Anahtar dosyası depoda durmaz ve iş akışı hiçbir zaman yeni anahtar üretmez. Parola tanımlı, anahtar tanımsızsa iş hata vererek durur.
- Parola tanımlı değilse yalnızca imzasız hata ayıklama derlemesi çalışır; APK yayımlanmaz. Çatallanmış kopyalarda (fork) durum budur.
- Resmî sürümler hep aynı anahtarla imzalanır; iş akışı yayımdan önce sertifikanın parmak izini denetler. Bu yüzden yeni sürüm eskisinin üzerine kurulur ve kayıtlar yerinde kalır. Başka bir anahtarla imzalanan APK resmî sürümün üzerine kurulmaz.
- Her başarılı imzalı çalışma bir GitHub sürümü (Releases) yayımlar: `turkiye-atlasi-0.1.<çalışma no>.apk`.
- Elle başlatırken (Actions → “APK derle” → Run workflow) isteğe bağlı **`version_name`** girilebilir, ör. `1.0.0`. Yalnızca `X.Y.Z` biçimi kabul edilir; başka bir biçimde ya da bu adla bir sürüm zaten yayımlanmışsa iş ilk adımda durur. Doluysa sürüm adı, sürüm etiketi (`v1.0.0`), yayın adı ve APK dosyasının adı bu değeri alır; boşsa sürüm adı `0.1.<çalışma no>` olur.
- Sürüm kodu (versionCode) her durumda çalışma numarası + 1000'dir; bu yüzden her yeni APK öncekinin üzerine kurulur.
- Yayın adımı APK'nın SHA-256 özetini çalışma özetine yazar ve sürüme `turkiye-atlasi-<sürüm>.apk.sha256` dosyası olarak ekler (`sha256sum -c` ile denetlenir). Sürümü adım kendisi oluşturuyorsa özet sürüm notunda da yazar.
- Yayımlanmış bir APK'nın üzerine yazılmaz. Aynı etikette sürüm zaten varsa (ör. çalışma yeniden başlatıldığında) üç durum vardır:
  - Sürümdeki APK indirilir; özeti yeni derlenenle aynıysa adım başarıyla geçer, yalnızca eksikse `.sha256` dosyası eklenir.
  - Özet farklıysa adım hata verir ve hiçbir şey değişmez; yeni bir sürüm adıyla ya da yeni bir çalışmayla yayımlanır.
  - Sürümde ne APK ne `.sha256` dosyası varsa (ilk deneme yarıda kalmışsa) ikisi de yüklenir.
- Adım şu durumlarda da hiçbir şeye dokunmadan durur; depo sahibi GitHub'da Releases sayfasında gerekeni yapıp işi yeniden çalıştırır:
  - Sürüm taslak kalmışsa: taslak silinir.
  - Sürümde APK yok ama `.sha256` dosyası varsa: o dosya silinir.
  - APK aynı ama `.sha256` dosyasının içeriği farklıysa: o dosya silinir.
- Sürüm sorgusu hata verirse adım durur; yalnızca `gh` “release not found” derse sürüm yok sayılır. `gh` bu iletiyi seyrek olarak ağ hatasında da verebilir; o durumda `gh release create` var olan sürümü kendisi reddeder, yayımlanmış dosya yine değişmez.

## Aylık kontrol
Atlasın hangi kayıtlarına yeniden bakmak gerektiğini “Aylık kontrol” iş akışı söyler (`.github/workflows/aylik-kontrol.yml`). Üç şeyi denetler:
- OpenStreetMap'te silinen, kullanım dışı etiketi olan, yeri kayan ya da adı değişen öğeler,
- iki ayrı ayda “sayfa yok” diyen ya da sunucusu bulunamayan kaynak adresleri,
- raf ömrü dolan kayıtlar.

Sonuç, `aylik-kontrol` etiketli tek konuya (Issues) yazılır; konuyu herkes okuyabilir. Bulgular betiğin çıktısıdır, denetlenmemiştir; kaydı insan düzeltir. İş akışı hiçbir dosyayı ya da dalı değiştirmez. Konuda bir satırın kutusu işaretlenirse o bulgu, nedeni değişene kadar yeniden listelenmez.

- **Başlatma:** her ayın 3'ünde, sabah 8 sularında kendiliğinden başlar ve konuyu günceller. Elle başlatmak için: Actions → “Aylık kontrol” → Run workflow. Kipte `deneme` yalnızca çalışmanın özet sayfasına ve günlüğüne yazar, konuya dokunmaz; `yaz` konuyu günceller. Özet sayfası ve günlük de herkese açıktır.
- **Kırmızı biterse:** neden, çalışmanın sayfasında yazar. Aynı ay yeniden başlatılabilir: konu güncellenir, ayın yorumu yalnızca eksikse yazılır. Çalışma sürerken konu kapatılırsa hiçbir şey yazılmaz ve çalışma kırmızı biter; yeniden başlatmak yeter.
- **Durdurma:** süren çalışma kendi sayfasında Cancel workflow ile durur. İş akışını kapatmak için Actions → “Aylık kontrol” → sağ üstteki “…” → Disable workflow; yeniden açmak için Enable workflow. Depoda 60 gün hiçbir hareket olmazsa GitHub takvimi kendisi kapatır; aynı yerden açılır. Konuyu kapatmak kontrolü durdurmaz: sonraki çalışma yeni bir konu açar, işaretler kaybolmaz.
