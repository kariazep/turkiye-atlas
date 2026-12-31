# Geliştirme rehberi

Uygulamayı bilgisayarda çalıştırmak, APK'yı derlemek ve kayıtları güncel tutmak için gerekenler. Kod ve kayıt gönderme kuralları [CONTRIBUTING.md](../CONTRIBUTING.md) dosyasındadır.

## Klasörler

| Yol | İçinde ne var |
|---|---|
| `src/` | Uygulama: ekranlar, bileşenler, defter ve harita hesabı |
| `src/data/atlas/` | 81 ilin kayıtları, il başına bir JSON dosyası |
| `android/` | Android projesi; widget, yazdırma, ayar ve diske zorlama eklentileri |
| `scripts/` | Doğrulama, veri çekme, föy ve aylık kontrol betikleri |
| `data-raw/` | Kayıt hazırlarken başvurulan açık veri; uygulamaya paketlenmez ([ayrıntı](../data-raw/README.md)) |
| `docs/` | Kullanım kılavuzu (uygulamada da görünür), içerik kuralları, kapsam tablosu |

## Komutlar
Node.js 24 ya da üstü gerekir.

Uygulamanın açıldığı en eski WebView sürümü `capacitor.config.ts` dosyasındaki `MIN_WEBVIEW_VERSION` değeridir; derleme hedefi de ondan kurulur. Derlemede `index.html`'in başına küçük bir denetim betiği eklenir: tarayıcı kimliğindeki `Chrome/` sayısı bu değerden küçükse `dist/update-webview.html` sayfasına yönlendirir, sayıyı okuyamazsa uygulamayı açar. Betik ve sayfa `src/lib/updatePage.ts` dosyasından üretilir; sayfanın metni `src/strings.ts`, renkleri `src/theme.css`'tendir. `npm run dev` ikisini de eklemez. Capacitor'ın `server.errorPath` ayarı bilerek kullanılmaz: sürümü WebView paketinin adından okur, bazı telefonlarda bu ad Chromium sürümü değildir ([ionic-team/capacitor#8811](https://github.com/ionic-team/capacitor/issues/8811)).

Derlenen iki sayfa (`index.html` ve `update-webview.html`) birer içerik güvenlik politikası (CSP) meta etiketi taşır; `npm run dev` taşımaz. Politika metinleri `src/lib/csp.ts`'tedir, `vite.config.ts` derlemede ekler; satır içi denetim betiğinin ve sayfanın stilinin `sha256` özetleri de derlemede hesaplanır, elle yazılmaz. Yeni bir kaynak türü gerekiyorsa yönergeyi `csp.ts`'te değiştirip `scripts/webview.test.mjs`'teki beklenen listeyi güncelle. `'unsafe-inline'` ve `'unsafe-eval'` eklenmez: engellenen şeyin ne olduğuna bakılır (tarayıcı konsolu, telefonda logcat).

Bilinen ve beklenen tek ihlal: Android'de `@capacitor/geolocation` 9.0.0 (`dist/esm/location-button.js`) yüklenirken `<head>`'e `<style data-os-location-button>` eklemeye çalışır; `style-src 'self'` bunu bilerek engeller ve logcat'te her açılışta bir `style-src-elem` satırı görülür. Stil yalnız `os-location-button` öğesi içindir ve uygulama o öğeyi kullanmaz; konum bundan etkilenmez. Politikaya bu stilin özeti eklenmez. Eklenti güncellendiğinde yeniden bakılır.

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
| `npm run find:osm` | Koordinatı olmayan kayıtlar için çekimde ada göre OpenStreetMap adayı arar ve yazdırır; dosya yazmaz (`-- --plates 35,34`, `-- --json`) |
| `npm run fetch:streets` | Adreslerdeki sokakların çizgilerini OpenStreetMap'ten çeker (`data-raw/sokak/`); ağ ister. `-- --plates 6,35`, `-- --force`; `-- --reverse [--sinama]` hesaplanan noktaların mahallesini Nominatim'e sorar ([ayrıntı](../data-raw/README.md#sokak-çizgileri-ve-ters-arama)) |
| `npm run find:street` | Koordinatı olmayan mekânlar için sokaktan yaklaşık konum adayı hesaplar ve yazdırır; ağa çıkmaz, dosya yazmaz (`-- --plates 35,34`, `-- --json`, `-- --sinama`) |
| `npm run build:map -- <geojson>` | Natural Earth dosyasından Türkiye haritasını (`src/data/turkey-map.json`) yeniden üretir; kaynak dosya depoda yoktur |
| `npm run build:graph` | İl komşuluklarını ve il merkezlerini yeniden üretir |

Gözle bakmak için föy üreten betikler `out/` klasörüne ya da ekrana yazar, depoya bir şey eklemez: `node scripts/map-sheet.ts <plaka>` (il haritası), `node scripts/stamp-sheet.ts` (81 damga), `node scripts/icon-sheet.ts` (tür simgeleri). `node scripts/release-stats.ts <eski klasör> <yeni klasör>` bir sürümün yeni ve güncellenen kayıt sayısını verir.

## Denetim iş akışı
Pull request açıldığında ya da güncellendiğinde ve `main` dışındaki bir dala gönderimde “Denetim” iş akışı çalışır (`.github/workflows/denetim.yml`). Bağımlılıkları `npm ci` ile kurar, sonra sırayla `npm run lint`, `npm test`, `npm run validate:atlas`, `npm run coverage -- --check`, `npm run build` ve `npm run check:offline` komutlarını çalıştırır. Aynı iş akışındaki ikinci iş (`android`) web derlemesini Android projesine aktarır, APK'yı imzasız derler ve izinlerini denetler (`npm run check:apk`). İki iş de gizli değişken kullanmaz ve hiçbir şey yayımlamaz. Gönderimin son kaydının iletisinde `[skip ci]` yazıyorsa bu iş akışı da başlamaz; bu yüzden ibareyi ne dal kayıtlarında ne de `main` dalına birleştirme kaydında kullan. `main` dalına açılan pull request'te bu ibare zorunlu denetimleri beklemede bırakır ve pull request birleşemez; ibaresiz yeni bir kayıt göndermek engeli kaldırır ([Ana dal koruması](#ana-dal-koruması)). İbare hiçbir kayıt iletisinde kullanılmaz; “Harita verisi çek” iş akışı da veri kayıtlarına eklemez. Birleştirme çakışması olan pull request'te `pull_request` çalışması başlamaz; dala gönderim çalışması yine başlar. İlk işin denetimini elde yapmak için o komutları depo klasöründe aynı sırayla çalıştır; APK izin denetimi ayrıca Android SDK ister.

`android` işi Gradle önbelleğini okur ama yazmaz: yazsaydı, aynı daldan başlatılan yayın derlemesi o önbelleği geri yükleyebilirdi. Diğer dalların ve pull request'lerin okuyabildiği önbelleği `main` dalındaki `derle` işi (`apk.yml`) yazar; bunun için `main` dalına birleştirme iletisinde `[skip ci]` kullanılmaz (kullanılırsa `derle` çalışmaz, önbellek oluşmaz). Yalnızca `docs/` ya da `.md` dosyası değiştiren gönderimler `derle` işini zaten başlatmaz. Önbellek yoksa `android` işi soğuk derler; bu hata değildir. Derleme sırasında Maven Central `429 Too Many Requests` dönerse adım 90 saniye bekleyip bir kez yeniden dener; yine kırmızı biterse yalnızca başarısız iş yeniden çalıştırılır.

APK izin denetimi, derlenen APK'nın kullandığı her iznin `android/izin-listesi.txt` dosyasında yazmasını ister; `aapt2`'nin izin dökümünde görünmeyen etiketler kaçmasın diye birleşik manifest de okunur. Yeni bir izin gerekiyorsa bu dosyaya eklenir ve gerekçesi pull request'te yazılır; `INTERNET` eklenemez. Listedeki `ACCESS_NETWORK_STATE` konum eklentisinin kitaplığından gelir; yalnızca bağlantı durumunu okur, `INTERNET` olmadan veri gönderilemez.

İş akışlarındaki eylemler etiketle değil tam commit SHA'sıyla sabitlidir ve yanındaki yorum sürümü gösterir; sürüm yükseltirken SHA (`gh api repos/actions/<eylem>/git/ref/tags/<sürüm>` ile bulunur) ve yorum birlikte değiştirilir.

Yükseltme önerileri Dependabot'tan gelir (`.github/dependabot.yml`); yukarıdaki elle yükseltme yolu yedek olarak durur. Dependabot her ayın ilk günü, ayrıca yapılandırma dosyası ilk eklendiğinde ve her değiştiğinde bakar; yükseltilecek eylemleri tek pull request'te toplar, SHA'yı ve aynı satırdaki sürüm yorumunu birlikte değiştirir. Yeni çıkan bir sürümü yayımlanmasının üzerinden 7 gün geçmeden önermez. Yalnızca eylemleri izler; npm ve Gradle sürümleri bu yolla değişmez. Buna gerek vardır, çünkü GitHub SHA ile sabitlenmiş eylemler için güvenlik uyarısı üretmez; bu depoda yeni sürümü haber veren tek otomatik düzenek budur. Dependabot'un tetiklediği çalışmalar salt okunur belirteç alır ve Actions gizli değişkenlerini göremez; “Denetim” iş akışı zaten gizli değişken kullanmadığı için olduğu gibi çalışır.

Dependabot pull request'i şöyle incelenir:
- Pull request kendiliğinden birleştirilmez; otomatik birleştirme açılmaz.
- Her eylemin sürüm notu okunur; ana sürüm değişiyorsa girdi adlarının değişip değişmediğine bakılır. Bir commit'in etiketi yoksa Dependabot en son commit'i önerebilir; bu en son sürümle aynı olmayabilir, sürüm notu adımı bunu yakalar.
- Beş eylemden (`actions/checkout`, `actions/setup-node`, `actions/setup-java`, `actions/upload-artifact`, `actions/download-artifact`) hangisi yükselirse yükselsin, eski ve yeni SHA arasındaki fark GitHub'da gözden geçirilmeden birleştirilmez. İlk üçü imzalanacak APK'yı üreten işte (`derle`) çalışır, yani çıktıyı değiştirebilir; `upload-artifact` aynı işte o dosyayı imzalamaya taşır; `download-artifact` ise imza anahtarının bulunduğu işte (`imzala-yayimla`) çalışır.
- “Denetim” iş akışının iki işi de yeşil olmalıdır. “Denetim” `upload-artifact` ve `download-artifact` eylemlerini çalıştırmaz; biri yükseldiyse birleştirmeden sonraki ilk yayın `taslak` ile denenir.
- Dependabot dalından “APK derle” elle başlatılmaz: o çalışmayı başlatan kişi sayılır ve `yayin` onayı verilirse henüz birleştirilmemiş eylem imza anahtarının bulunduğu işte çalışır.

Gradle sürümü yükseltilirken `android/gradle/wrapper/gradle-wrapper.properties` dosyasında `distributionUrl` ile birlikte `distributionSha256Sum` da değiştirilir; yeni değer, Gradle'ın resmî sayfasından (`https://gradle.org/release-checksums/`) okunan `-all` dağıtımının özetidir. Sarmalayıcı özeti yalnızca dağıtımı ilk indirirken denetler; o sırada tutmazsa dağıtımı kullanmaz ve derleme başlamaz.

## Ana dal koruması
`main` dalı korumalıdır. Kurallar:

- Değişiklik yalnızca pull request ile girer; pull request'ten geçmemiş kayıt `main`'e gönderilemez.
- “Denetim” iş akışının iki işi yeşil bitmeden birleştirme yapılamaz: “Kodu ve atlası denetle” ve “Android derlemesi ve APK izin denetimi”.
- Zorunlu onay sayısı 0'dır, çünkü depo tek kişiliktir. Depo sahibi birleştirmeden önce yine inceler.
- Kurallar depo sahibini de bağlar.
- Zorla gönderim ve dalı silme kapalıdır.
- Pull request'in `main` ile güncel olması aranmaz.
- Dependabot pull request'leri de aynı kurallara tabidir.
- Yayın (`imzala-yayimla`) ve “Aylık kontrol” `main` dalına yazmaz; korumadan etkilenmez.

**Birleştirme:** yerelde değil, pull request üzerinden yapılır: sayfada **Create a merge commit** seçilir ya da `gh pr merge <no> --merge` çalıştırılır. Birleştirme kaydı (merge commit) kullanmak bir alışkanlıktır; depo ayarı squash ve rebase'e de izin verir.

**Acil durum:** pull request beklenemiyorsa Settings → Branches altında `main` kuralını düzenle, “Do not allow bypassing the above settings” kutusunu kaldır ve **Save changes** ile kaydet. Bu, korumayı kapatmaz; yalnızca yönetici yetkisi olan kişiyi kurallardan muaf tutar, çünkü GitHub'da kurallar varsayılan olarak yöneticilere uygulanmaz. Bu yol 28.12.2026'da bu depoda denendi: istisna açıkken depo sahibinin doğrudan gönderimi kabul edildi (bu cümleyi getiren kayıt öyle gönderildi). Deneme arayüzden değil, aynı ayarı değiştiren komutla yapıldı: istisnayı `gh api -X DELETE repos/kariazep/turkiye-atlas/branches/main/protection/enforce_admins` açar, `gh api -X POST repos/kariazep/turkiye-atlas/branches/main/protection/enforce_admins` ise kuralları yöneticiye yeniden uygular. Arayüzdeki kutu aynı ayardır ama arayüz yolu ayrıca denenmedi. Denenen yalnızca doğrudan gönderimdir; zorla gönderim ve dal silme denenmedi, onlar için aynı sonucu varsayma. “Denetim” `main` gönderiminde çalışmaz; `docs/` ve `.md` dışında bir dosya değiştiyse “APK derle” çalışır, ama gönderimden sonra ve gönderimi engellemeden. Bu yüzden acil gönderimden önce `npm run lint` ve `npm test` komutlarını yerelde çalıştır. İş bitince kutuyu yeniden işaretle ya da `POST` komutunu çalıştır; sonra aşağıdaki okuma komutunda `enforce_admins` değerinin açık (`"enabled": true`) olduğuna bak.

**Kuralları okuma:** `gh api repos/kariazep/turkiye-atlas/branches/main/protection`

**Yeniden kurma:** Settings → Branches → **Add classic branch protection rule**, “Branch name pattern” alanına `main` yaz. Sonra:

- **Require a pull request before merging** açık, altındaki **Require approvals** kapalı.
- **Require status checks to pass before merging** açık; yukarıdaki iki denetimi adıyla ekle, kaynak GitHub Actions olsun. **Require branches to be up to date before merging** kapalı.
- **Do not allow bypassing the above settings** açık.
- **Allow force pushes** ve **Allow deletions** kapalı.
- En sonda **Create** düğmesiyle kaydet.

İş akışındaki bir işin adı değişirse zorunlu denetim listesi de güncellenir; yoksa eski adlı denetim beklemede kalır ve hiçbir pull request birleşemez.

## Veri iş akışı
“Harita verisi çek” (`.github/workflows/osm-veri.yml`) yalnızca elle başlatılır ve bir daldan başlatılmalıdır. Çektiği dosyaları o dala yazmaz: tek kayıtla `veri/<kip>-<çalışma kimliği>-<deneme no>` dalına gönderir ve başlatıldığı dala pull request açar. Dosya değişmediyse dal da pull request de oluşmaz. Veri dalının adı ve pull request adresi çalışma özetinde yazar.

Pull request'i iş akışının kendi belirteci açtığı için “Denetim” kendiliğinden başlamaz, onay bekler: yazma yetkisi olan kişi pull request sayfasındaki **Approve workflows to run** düğmesiyle başlatır. Veri dalına kendi gönderimin ise denetimi düğmesiz başlatır. `main` dalına açılan veri pull request'i de [ana dal korumasına](#ana-dal-koruması) tabidir; düğmeyle başlatılan çalışma zorunlu denetimi karşılar.

Veri pull request'inin elle işlem isteyip istemediği kipe göre değişir:

- **İlgi noktası (`poi`):** türetilen dosyalar iş akışında üretilir: `npm run match:osm`, `npm run apply:lists`, `npm run coverage` sırayla çalışır, değişenler (`data-raw/kimlik/osm-adaylari.json`, `src/data/atlas`, `docs/KAPSAM.md`) ham veriyle aynı kayda girer. `src/data/atlas` uygulama verisidir: pull request'i inceleyen atlas farkına da bakar. İş akışı `npm test` çalıştırmaz; testleri “Denetim” yapar. Elle adım şu üç durumda gerekir:
  - **Çekim tamamlanmadıysa** (süre sınırı ya da kesilme): türetme atlanır, yalnız biten çekimlerin ham verisi kaydedilir; çalışmada uyarı görünür, çalışma özeti ve pull request metni bunu söyler. Veri dalını al, sırayla yukarıdaki üç komutu ve `npm test` çalıştır, değişiklikleri kaydedip veri dalına gönder. Çekilemeyen illeri ayrıca yeniden çek. Bir ilin OSM ya da Wikidata hatası kesilme sayılmaz.
  - **Komutlardan biri hata verdiyse:** türetilen hiçbir dosya kaydedilmez, ham veri yine gönderilir ve pull request yine açılır. İş kırmızıya dönmez; çalışmada uyarı görünür, hata veren komut çalışma özetinde ve pull request metninde yazar, ayrıntı “Türetilen dosyaları üret” adımının günlüğündedir. Nedeni gider; veri dalını al, sırayla yukarıdaki üç komutu ve `npm test` çalıştır, değişiklikleri kaydedip veri dalına gönder.
  - **“Denetim” yine de kırmızı çıktıysa:** atlasta kimliği yazılı bir öğe OpenStreetMap'ten silinmişse komutlar yetmez: kaydın `ids.osm` alanını elle düzelt, sonra komutları yeniden çalıştır ([Kimlik adayları](../data-raw/README.md#kimlik-adayları)).

- **İlçe sınırları (`ilce`):** sınır değişmediyse “Denetim” geçer. Komşu illerin ortak sınırı değiştiyse kırmızı çıkar: ili ve ortak sınırı değişen komşularını tek çalışmada birlikte çek, ilk pull request'i kapat ([İlçe sınırları](../data-raw/README.md#i̇lçe-sınırları)).

`poi` veri pull request'leri sırayla birleştirilir: aynı anda açık ikisi `osm-adaylari.json` ve `KAPSAM.md` dosyalarında çakışabilir, koruma pull request'in güncel olmasını aramadığı için çakışmadan birleşen ikincisi de `main` dalında eskimiş türetme bırakabilir. İkinciyi birleştirmeden önce ana dalı veri dalına al, üç komutu yeniden çalıştır ve gönder (ya da çekimi yeniden başlat).

İş akışının pull request açabilmesi için depoda Settings → Actions → General → “Allow GitHub Actions to create and approve pull requests” ayarı açık olmalıdır. Ayar kapalıysa veri dalı yine gönderilir, iş kırmızı biter; hata iletisinde ve çalışma özetinde ayarın yeri ve pull request'i elle açmak için karşılaştırma adresi yazar. Elle açarken çalışmayı yeniden başlatmak gerekmez. Yeniden başlatmak yeni adla ikinci bir veri dalı açar; bu yüzden ya pull request'i karşılaştırma adresinden elle aç ya da kalan veri dalını GitHub arayüzünden sil.

Ayrıntı (girdiler, çekilen dosyalar): [data-raw/README.md](../data-raw/README.md).

## APK nasıl derlenir
APK'yı GitHub Actions derler (`.github/workflows/apk.yml`, “APK derle”). İş akışında iki iş vardır; imza anahtarı yalnızca ikincisinde açılır:

| | `derle` | `imzala-yayimla` |
|---|---|---|
| Ne zaman çalışır | `main` dalına gönderimde ve elle başlatmada | yalnızca elle başlatmada, `derle` başarılı olunca |
| Yetkisi | kodu okuma (`contents: read`) | sürüm yayımlama (`contents: write`) |
| Gizli değişken | yok | imza anahtarı ve parolası (`yayin` ortamından, onaydan sonra) |
| Ne yapar | lint, test, web derlemesi, çevrimdışı denetimi (`npm run check:offline`), imzasız Android derlemesi, APK izin denetimi (`npm run check:apk`), APK'yı çalışma yapıtı olarak yükleme | yapıtı indirme, özet ve hizalama denetimi, `apksigner` ile imzalama, sertifika parmak izi denetimi, sürüm yayımlama |

`imzala-yayimla` depo kodunu indirmez ve çalıştırmaz, paket kurmaz; böylece bir npm paketi ya da depodaki bir betik anahtarı okuyamaz. APK'nın içeriğini yine `derle` işi üretir: bu ayrım anahtarı korur, derlemenin kendisini denetlemez. İmzalanan dosyanın `derle` işinin ürettiği dosya olduğu SHA-256 özetiyle denetlenir.

- `main` dalına gönderim yalnızca derler ve denetler; **sürüm yayımlamaz**. Sürüm adı `deneme-<çalışma no>` olur; yayımlanan bir sürümle karışmasın diye `X.Y.Z` biçiminde değildir. Yalnızca `docs/` ya da `.md` dosyaları değiştiyse ya da gönderimin son kaydının iletisinde `[skip ci]` yazıyorsa başlamaz.
- Çevrimdışı ya da izin denetimi ihlal bulursa `derle` durur; imzalama başlamaz, sürüm yayımlanmaz.
- `package.json` sürümü `0.0.0` olarak durur: paket yayımlanmaz (`private`), dosya bir sürüm iddia etmez. Yayımlanan sürümün adı yalnızca “APK derle” başlatılırken girilen `version_name`'den gelir; yerel derlemede uygulama ve APK “yerel” adını taşır.
- Derleme tarihi (`VITE_APP_BUILD_DATE`, `YYYY-AA-GG`) derlenen commit'in committer tarihidir (UTC); çalışma saati değildir, böylece yeniden çalıştırılan iş aynı tarihi verir. Ayarlar bu tarihi yazar; 90. günden başlayarak onun yerine sürümün yaşını yazar. Yerel derlemede ve “Denetim”de verilmez, satır görünmez.

### Sürüm yayımlama
Yayın elle başlatılır: Actions → “APK derle” → Run workflow. Çalışmanın hangi daldan başlayacağı Run workflow penceresinde seçilir; `yayin` ortamında dal kısıtı varsa `main` seçilmelidir ([kurulum](#bir-kerelik-kurulum-depo-sahibi)). `derle` bitince çalışma onay bekler; onaycı çalışma sayfasında **Review deployments** ile `yayin` ortamını onaylar.

- **`version_name`** zorunludur, ör. `1.0.0`. Yalnızca `X.Y.Z` biçimi kabul edilir; başka bir biçimde ya da bu adla bir sürüm zaten yayımlanmışsa iş ilk adımda durur. Sürüm adı, sürüm etiketi (`v1.0.0`), yayın adı ve APK dosyasının adı (`turkiye-atlasi-1.0.0.apk`) bu değeri alır.
- **`taslak`** işaretlenirse sürüm taslak olarak oluşturulur: herkese görünmez, etiketi de henüz oluşmaz. GitHub'da Releases sayfasından APK'yı indirip telefonda dene; sonra taslağı oradan yayımla (Publish release) ya da sil. Taslağı yayımlamak için işi yeniden çalıştırma. Yeni yayın yapısının ilk denemesini bu seçenekle yap.
- Sürüm kodu (versionCode) her durumda çalışma numarası + 1000'dir; bu yüzden her yeni APK öncekinin üzerine kurulur.
- Onayı 3 gün içinde ver: imzasız APK yapıtı bundan sonra silinir ve bütün işlerin yeniden çalıştırılması gerekir. Onay bekleyen çalışma bitmiş sayılmaz; aynı daldaki sonraki çalışmalar (derlemeler dahil) onun arkasında bekleyebilir. Sırada yalnızca en son gelen çalışma bekler; daha önce bekleyen iptal edilir. Yayımlamayacaksan onayı reddet ya da çalışmayı iptal et.

Yayın adımı APK'nın SHA-256 özetini çalışma özetine yazar ve sürüme `turkiye-atlasi-<sürüm>.apk.sha256` dosyası olarak ekler (`sha256sum -c` ile denetlenir). Sürümü adım kendisi oluşturuyorsa özet sürüm notunda da yazar.

Yayımlanmış bir APK'nın üzerine yazılmaz. Aynı etikette yayımlanmış sürüm zaten varsa (ör. çalışma yeniden başlatıldığında) üç durum vardır:
- Sürümdeki APK indirilir; özeti yeni imzalananla aynıysa adım başarıyla geçer, yalnızca eksikse `.sha256` dosyası eklenir.
- Özet farklıysa adım hata verir ve hiçbir şey değişmez; yeni bir sürüm adıyla ya da yeni bir çalışmayla yayımlanır.
- Sürümde ne APK ne `.sha256` dosyası varsa (ilk deneme yarıda kalmışsa) ikisi de yüklenir.

Adım şu durumlarda da hiçbir şeye dokunmadan durur; depo sahibi GitHub'da Releases sayfasında gerekeni yapar:
- `taslak` seçiliyken aynı etikette APK'sı ve `.sha256` dosyası olmayan yayımlanmış bir sürüm varsa (herkese açık sürüme dosya yüklenmez): yeni bir sürüm adı kullanılır ya da o sürüm ve etiketi silinip iş yeniden çalıştırılır.
- Sürüm taslak durumdaysa. `taslak` ile bilerek oluşturulmuş deneme taslağıysa: yayımlanır ya da silinir. Yarım kalmış bir oluşturmaysa: silinir ve iş yeniden çalıştırılır.
- Sürümde APK yok ama `.sha256` dosyası varsa: o dosya silinir ve iş yeniden çalıştırılır.
- APK aynı ama `.sha256` dosyasının içeriği farklıysa: o dosya silinir ve iş yeniden çalıştırılır.

Sürüm sorgusu hata verirse adım durur; yalnızca `gh` “release not found” derse sürüm yok sayılır. `gh` bu iletiyi seyrek olarak ağ hatasında da verebilir; o durumda `gh release create` var olan sürümü kendisi reddeder, yayımlanmış dosya yine değişmez.

### İmza anahtarı
`yayin` ortamında iki gizli değişken gerekir; yalnızca depo sahibi tanımlar:

| Gizli değişken | İçeriği |
|---|---|
| `ATLAS_KEYSTORE_PASSWORD` | Anahtar dosyasının parolası; en az 12 karakter |
| `ATLAS_KEYSTORE_BASE64` | Parola korumalı PKCS12 anahtar dosyasının base64 hâli |

- Anahtar dosyası depoda durmaz ve iş akışı hiçbir zaman yeni anahtar üretmez. Parola tanımlı, anahtar tanımsızsa iş hata vererek durur.
- Parola tanımlı değilse `imzala-yayimla` bunu bildirip başarıyla biter; APK yayımlanmaz. Çatallanmış kopyalarda (fork) durum budur.
- Resmî sürümler hep aynı anahtarla imzalanır; iş akışı yayımdan önce sertifikanın parmak izini denetler. Bu yüzden yeni sürüm eskisinin üzerine kurulur ve kayıtlar yerinde kalır. Başka bir anahtarla imzalanan APK resmî sürümün üzerine kurulmaz.

### Bir kerelik kurulum (depo sahibi)
Sıra önemlidir. İş akışı olmayan bir ortama başvurursa GitHub o ortamı korumasız olarak kendisi oluşturur; depo düzeyindeki gizli değişkenler de ona açık olur ve imzalama onaysız yapılır.

1. **Ortamı oluştur:** Settings → Environments → New environment, ad `yayin`. **Required reviewers**'ı aç, kendini ekle ve **Save protection rules** düğmesine bas. **Prevent self-review** kapalı kalsın; açılırsa başlattığın yayını onaylayamazsın. Dal kısıtı (“Deployment branches and tags” → “Selected branches and tags” → `main`) senin seçimindir:
   - Açarsan yayın yalnızca `main` dalından başlatılabilir: iş önce `main`'e birleşmiş olmalı ve Run workflow'da dal olarak `main` seçilmeli. Başka daldan başlatılan çalışmada `derle` çalışır, `imzala-yayimla` ortam kuralına takılıp reddedilir.
   - Açmazsan bugünkü gibi iş dalından da yayımlayabilirsin. O durumda başka bir daldaki değiştirilmiş bir iş akışına karşı tek engel onaydır; onaylamadan önce çalışmanın hangi daldan ve hangi kayıttan başladığına bak.
2. **Gizli değişkenleri ortama taşı:** GitHub kayıtlı bir gizli değişkenin değerini göstermez; anahtar dosyasının ve parolanın kendi yedeğin elinde olmalı. Aynı iki adı `yayin` ortamında “Environment secrets” altına ekle, sonra Settings → Secrets and variables → Actions altındaki depo düzeyi kopyalarını sil. Bundan sonra, bu değişiklik birleşene kadar (ve birleşmeden önce açılmış eski dallardan başlatılan çalışmalarda) eski iş akışı parolayı göremez: yalnızca hata ayıklama derlemesi yapar, yeşil biter ve APK yayımlamaz.
3. **Denetle, sonra pull request'i birleştir.** `gh api repos/kariazep/turkiye-atlas/environments/yayin --jq '.protection_rules'` çıktısında `required_reviewers` görünmeli; görünmüyorsa birleştirme.
4. İlk yayını `taslak` işaretli başlat ve telefonda dene.

**Geri alma:** iş akışı dosyasını önceki hâline döndür (değişikliği getiren kaydı kendi dalında `git revert` ile geri al; o da `main`'e pull request ile girer) ve iki gizli değişkeni depo düzeyine (Settings → Secrets and variables → Actions) yeniden yaz.

## Aylık kontrol
Atlasın hangi kayıtlarına yeniden bakmak gerektiğini “Aylık kontrol” iş akışı söyler (`.github/workflows/aylik-kontrol.yml`). Üç şeyi denetler:
- OpenStreetMap'te silinen, kullanım dışı etiketi olan, yeri kayan ya da adı değişen öğeler,
- iki ayrı ayda “sayfa yok” diyen ya da sunucusu bulunamayan kaynak adresleri,
- raf ömrü dolan kayıtlar.

Sonuç, `aylik-kontrol` etiketli tek konuya (Issues) yazılır; konuyu herkes okuyabilir. Bulgular betiğin çıktısıdır, denetlenmemiştir; kaydı insan düzeltir. İş akışı hiçbir dosyayı ya da dalı değiştirmez. Konuda bir satırın kutusu işaretlenirse o bulgu, nedeni değişene kadar yeniden listelenmez.

- **Başlatma:** her ayın 3'ünde, sabah 8 sularında kendiliğinden başlar ve konuyu günceller. Elle başlatmak için: Actions → “Aylık kontrol” → Run workflow. Kipte `deneme` yalnızca çalışmanın özet sayfasına ve günlüğüne yazar, konuya dokunmaz; `yaz` konuyu günceller. Özet sayfası ve günlük de herkese açıktır.
- **Kırmızı biterse:** neden, çalışmanın sayfasında yazar. Aynı ay yeniden başlatılabilir: konu güncellenir, ayın yorumu yalnızca eksikse yazılır. Çalışma sürerken konu kapatılırsa hiçbir şey yazılmaz ve çalışma kırmızı biter; yeniden başlatmak yeter.
- **Durdurma:** süren çalışma kendi sayfasında Cancel workflow ile durur. İş akışını kapatmak için Actions → “Aylık kontrol” → sağ üstteki “…” → Disable workflow; yeniden açmak için Enable workflow. Depoda 60 gün hiçbir hareket olmazsa GitHub takvimi kendisi kapatır; aynı yerden açılır. Konuyu kapatmak kontrolü durdurmaz: sonraki çalışma yeni bir konu açar, işaretler kaybolmaz.
