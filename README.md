# Türkiye Atlası

81 il için gezi ve lezzet atlası: gezilecek yerler, yöresel lezzetler ve mekânlar tek bir Android uygulamasında (APK). Gittiğin yeri ve yediğin lezzeti işaretleyip not düşebilirsin; kayıtlar telefonunda kalır.

- Sunucu, hesap ve reklam yok; uygulama hiçbir yere veri göndermez ve İnternet izni istemez.
- Kaynağı açık, ticari olmayan bir projedir: kod ve içerik herkese açıktır, herkes katkı verebilir, ticari kullanım yasaktır.
- Capacitor 9 + React + Vite + TypeScript + Tailwind CSS ile yazılır.

Uygulamanın ekranları, paylaşma, gezi kitabı, dışa ve içe aktarma ile yedek alma `docs/KULLANIM.md` dosyasında anlatılır.

## Telefona kurulum
1. Telefonda bu deponun Releases sayfasını aç ve en yeni APK dosyasını indir.
2. Android sorarsa, indirdiğin uygulama (tarayıcı ya da Dosyalar) için “bilinmeyen uygulamaları yükle” iznini ver.
3. İndirilen APK'ya dokun ve kur. Güncellemede aynı adımlar; yeni sürüm eskisinin üzerine kurulur.

## Geliştirme komutları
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
| `npm run check:monthly -- --out <klasör> --state <dosya>` | Eskiyen kayıtları arar ve sonucu `<klasör>/sonuc.json` dosyasına yazar; ağ ister, depoyu değiştirmez (aşağıda “Aylık kontrol”) |
| `npm run apply:lists` | Resmî listelerden okunan alanları (`data-raw/liste/*.json`) atlasa yazar; `-- --check` yalnızca ayrılıkları gösterir |
| `npm run match:osm` | Yer ve mekânların OpenStreetMap kimlik adaylarını (`data-raw/kimlik/osm-adaylari.json`) yeniden üretir |

## APK nasıl derlenir
APK'yı GitHub Actions derler (`.github/workflows/apk.yml`, “APK derle”). `main` dalına gönderimde (yalnızca belge değişiklikleri dışında) ve elle başlatıldığında çalışır: lint, test, web derlemesi, Android derlemesi.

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

## Aylık kontrol
Atlasın hangi kayıtlarına yeniden bakmak gerektiğini “Aylık kontrol” iş akışı söyler (`.github/workflows/aylik-kontrol.yml`). Üç şeyi denetler:
- OpenStreetMap'te silinen, kullanım dışı etiketi olan, yeri kayan ya da adı değişen öğeler,
- iki ayrı ayda “sayfa yok” diyen ya da sunucusu bulunamayan kaynak adresleri,
- raf ömrü dolan kayıtlar.

Sonuç, `aylik-kontrol` etiketli tek konuya (Issues) yazılır; konuyu herkes okuyabilir. Bulgular betiğin çıktısıdır, denetlenmemiştir; kaydı insan düzeltir. İş akışı hiçbir dosyayı ya da dalı değiştirmez. Konuda bir satırın kutusu işaretlenirse o bulgu, nedeni değişene kadar yeniden listelenmez.

- **Başlatma:** her ayın 3'ünde, sabah 8 sularında kendiliğinden başlar ve konuyu günceller. Elle başlatmak için: Actions → “Aylık kontrol” → Run workflow. Kipte `deneme` yalnızca çalışmanın özet sayfasına ve günlüğüne yazar, konuya dokunmaz; `yaz` konuyu günceller. Özet sayfası ve günlük de herkese açıktır.
- **Kırmızı biterse:** neden, çalışmanın sayfasında yazar. Aynı ay yeniden başlatılabilir: konu güncellenir, ayın yorumu yalnızca eksikse yazılır. Çalışma sürerken konu kapatılırsa hiçbir şey yazılmaz ve çalışma kırmızı biter; yeniden başlatmak yeter.
- **Durdurma:** süren çalışma kendi sayfasında Cancel workflow ile durur. İş akışını kapatmak için Actions → “Aylık kontrol” → sağ üstteki “…” → Disable workflow; yeniden açmak için Enable workflow. Depoda 60 gün hiçbir hareket olmazsa GitHub takvimi kendisi kapatır; aynı yerden açılır. Konuyu kapatmak kontrolü durdurmaz: sonraki çalışma yeni bir konu açar, işaretler kaybolmaz.

## Katkı
Yanlış ya da eskimiş kayıt bildirimi, yeni kayıt önerisi ve kod düzeltmesi gönderebilirsin. Kurallar ve adımlar `CONTRIBUTING.md` dosyasındadır.

Kayıtların alanları, kaynak kuralları ve yazım üslubu `docs/ICERIK.md` dosyasında anlatılır.

## Lisans
- Kod: PolyForm Noncommercial 1.0.0 (`LICENSE.md`).
- Atlas kayıt metinleri ve belgeler: Creative Commons BY-NC-SA 4.0 (`LICENSE-CONTENT.txt`).
- OpenStreetMap kaynaklı veri ODbL 1.0, Wikidata verisi CC0 olarak kendi lisanslarında kalır.

Ayrıntı ve atıflar `NOTICE.md` dosyasındadır. Ticari kullanım için depo sahibinden ayrıca izin gerekir.
