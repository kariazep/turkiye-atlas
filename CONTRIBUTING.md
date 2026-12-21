# Katkı rehberi

Türkiye Atlası'na katkı vermek istediğin için teşekkürler. Bu belge neyin nasıl gönderileceğini anlatır.

## Katkı türleri
- **Yanlış ya da eskimiş kayıt bildirimi:** kapanmış mekân, yanlış konum, hatalı bilgi. Bir issue (konu) aç; ilin ve kaydın adını, doğrusunu ve dayandığın kaynağı yaz.
- **Yeni kayıt önerisi:** yer, lezzet ya da mekân.
- **Kod düzeltmesi:** hata giderme, erişilebilirlik, test.

İçerik değişikliklerinde pull request'ten önce issue açman önerilir; böylece kaydın uygunluğu baştan konuşulur.

## İçerik kuralları
### Dosya ve şema
- Her ilin dosyası `src/data/atlas/<plaka>-<ad>.json` yolundadır (ör. `23-elazig.json`). Şema `src/data/atlas/types.ts`, denetim kuralları `src/data/atlas/validate.ts` dosyasındadır.
- Bir dosyada üç bölüm vardır: `places` (gezilecek yer), `foods` (lezzet), `venues` (mekân).
- `id` plakayla başlar, yalnızca küçük ASCII harf, rakam ve tire içerir; dosyada bir kez geçer.
- Yerlerde koordinat zorunludur. Mekânda koordinat bilinmiyorsa `lat` ve `lon` birlikte `null` yazılır; doğrulayıcı bunun için uyarı verir.
- Mekânın `foods` alanı, aynı dosyadaki en az bir lezzetin kimliğini içerir.
- `verifiedOn` bilgiyi son doğruladığın gündür (YYYY-AA-GG).

### Kaynak
- Her kayıt birbirinden bağımsız en az iki kaynağa dayanır. Kaynaklar `sources` alanına ad olarak yazılır.
- Mekân kayıtları için son iki yıl içinde yayımlanmış en az iki yazılı kaynak gerekir.
- Koordinat yalnızca OpenStreetMap, Wikidata ya da Vikipedi'den alınır. Google Haritalar'dan koordinat alınmaz.

### Metin
- Metinler kendi cümlelerimizle yazılır; başka kaynaktan kopyalanmaz.
- Kayıt metni (`why` ya da `description`) en çok 280 karakterdir.
- Emin olunamayan kaydın metni “Gitmeden bakılmalı.” cümlesiyle biter.

### Girmeyenler
- Puan ve yorum saklanmaz.
- Lezzet adı olarak marka adı yazılmaz.
- Askerî alanlar atlasa girmez.

Doğrulayıcı biçimi denetler; kaynakların bağımsızlığı ve güncelliği ile metnin özgünlüğü gibi kurallara incelemede bakılır.

## Kod kuralları
- Uygulama ağ çağrısı yapmaz ve İnternet izni istemez.
- Yeni bağımlılık önceden bir issue'da konuşulmadan eklenmez.
- Kod içi adlar İngilizce, yorumlar Türkçe yazılır.
- Tasarım değerleri (renk, boşluk, yazı) tema dosyasından, `src/theme.css`'ten okunur.

## Göndermeden önce
Node.js 24 ya da üstü gerekir. `npm install` ile bağımlılıkları kurduktan sonra şu komutları sırayla çalıştır; hepsi hatasız bitmeli:

```
npm run lint
npm test
npm run validate:atlas
npm run build
npm run check:offline
```

`check:offline` derlenmiş `dist/` klasörüne baktığı için `build`'den sonra çalışır.

## Süreç
- Değişiklik kendi dalında hazırlanır ve pull request ile gelir. Bir pull request tek konu taşısın.
- Her öneriyi birleştirmeden önce depo sahibi inceler.
- Dışarıdan gelen öneriler derleme başlatmaz ve imza anahtarına erişemez. Bu yüzden yukarıdaki komutları kendi bilgisayarında çalıştırman gerekir.

## Katkının lisansı
Katkı göndererek, katkının bu deponun lisanslarıyla yayımlanmasını kabul edersin: kod için PolyForm Noncommercial 1.0.0 (`LICENSE.md`), kayıt metinleri ve belgeler için Creative Commons BY-NC-SA 4.0 (`LICENSE-CONTENT.txt`). Başkasına ait metin ya da veri gönderme.

## Güvenlik
Gizli değer, anahtar ya da kişisel veri içeren hiçbir şey gönderme. Buna ekran görüntüleri, yedek dosyaları ve günlükler de dahildir.
