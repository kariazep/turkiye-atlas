# Katkı rehberi

Türkiye Atlası'na katkı vermek istediğin için teşekkürler. Bu belge neyin nasıl gönderileceğini anlatır.

## Katkı türleri
- **Yanlış ya da eskimiş kayıt bildirimi:** kapanmış mekân, yanlış konum, hatalı bilgi. [Bir issue (konu) aç](https://github.com/kariazep/turkiye-atlas/issues/new); ilin ve kaydın adını, doğrusunu ve dayandığın kaynağı yaz.
- **Yeni kayıt önerisi:** yer, lezzet ya da mekân.
- **Kod düzeltmesi:** hata giderme, erişilebilirlik, test.

İçerik değişikliklerinde pull request'ten önce issue açman önerilir; böylece kaydın uygunluğu baştan konuşulur.

## İçerik kuralları
Bütün içerik kuralları tek belgededir: [docs/ICERIK.md](docs/ICERIK.md). Kayıt yazmadan ya da düzeltmeden önce oku. Alanların anlamı ve sınırları, kaynak ve koordinat kuralları, metin üslubu, atlasa girmeyenler ve doğrulayıcının baktıkları orada yazar.

Yeni kayıt eklerken:
1. İlin dosyasını `src/data/atlas/` klasöründe bul (ör. `23-elazig.json`).
2. Kaydı doğru bölüme ekle: `places` (gezilecek yer), `foods` (lezzet), `venues` (mekân) ya da `buys` (ne alınır). İlk üç bölüm her dosyada vardır; `buys` isteğe bağlıdır, yoksa sen açarsın.
3. Kullandığın kaynak `src/data/sources.json` dosyasında yoksa onu da ekle.
4. `npm run validate:atlas` ile denetle.
5. `npm run coverage` ile `docs/KAPSAM.md` dosyasını yeniden üret ve değişikliğine ekle. İl dosyası değişip bu tablo eski kalırsa `npm test` hata verir.

Var olan bir kaydı düzeltirken alanın `data-raw/liste/` klasöründe satırı varsa listeyi de düzelt (`docs/ICERIK.md`, 3.3).

Şema `src/data/atlas/types.ts`, denetim kuralları `src/data/atlas/validate.ts` dosyasındadır.

## Kod kuralları
- Uygulama ağ çağrısı yapmaz ve İnternet izni istemez.
- Yeni bağımlılık önceden bir issue'da konuşulmadan eklenmez.
- Kod içi adlar İngilizce, yorumlar Türkçe yazılır.
- Tasarım değerleri (renk, boşluk, yazı) tema dosyasından, `src/theme.css`'ten okunur.

## Göndermeden önce
Node.js 24 ya da üstü gerekir; komutların hepsi [docs/GELISTIRME.md](docs/GELISTIRME.md) dosyasında anlatılır. `npm install` ile bağımlılıkları kurduktan sonra şu komutları sırayla çalıştır; hepsi hatasız bitmeli:

```
npm run lint
npm test
npm run validate:atlas
npm run coverage -- --check
npm run build
npm run check:offline
```

`coverage -- --check` dosyayı değiştirmez, yalnızca `docs/KAPSAM.md` güncel mi diye bakar; değilse önce `npm run coverage` çalıştır.

`check:offline` derlenmiş `dist/` klasörüne baktığı için `build`'den sonra çalışır.

## Süreç
- Değişiklik kendi dalında hazırlanır ve pull request ile gelir. Bir pull request tek konu taşısın.
- `main` dalı korumalıdır: pull request'ten geçmemiş kayıt gönderilemez ve “Denetim” iş akışının iki işi de yeşil olmadan pull request birleştirilemez ([ayrıntı](docs/GELISTIRME.md#ana-dal-koruması)).
- Her öneriyi birleştirmeden önce depo sahibi inceler.
- Dışarıdan gelen öneriler imza anahtarına erişemez ve APK yayımlamaz. Pull request'te “Denetim” iş akışı yukarıdaki komutları kendiliğinden çalıştırır, ayrıca APK'yı imzasız derleyip izinlerini denetler; ilk kez katkı veriyorsan çalışma depo sahibinin onayını bekleyebilir. Yine de göndermeden önce komutları kendi bilgisayarında çalıştırman önerilir.

## Katkının lisansı
Katkı göndererek, katkının bu deponun lisanslarıyla yayımlanmasını kabul edersin: kod için PolyForm Noncommercial 1.0.0 (`LICENSE.md`), kayıt metinleri ve belgeler için Creative Commons BY-NC-SA 4.0 (`LICENSE-CONTENT.txt`). Başkasına ait metin ya da veri gönderme.

## Güvenlik
Gizli değer, anahtar ya da kişisel veri içeren hiçbir şey gönderme. Buna ekran görüntüleri, yedek dosyaları ve günlükler de dahildir.

Güvenlik açığı bulduysan herkese açık issue ya da pull request açma; [güvenlik politikasındaki](SECURITY.md) özel yoldan bildir.
