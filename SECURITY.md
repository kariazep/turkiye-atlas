# Güvenlik politikası

## Desteklenen sürüm
Yalnızca [en son yayımlanan APK](https://github.com/kariazep/turkiye-atlas/releases/latest) desteklenir. Eski sürümlere düzeltme yapılmaz; düzeltme yeni sürümle gelir.

## Açık nasıl bildirilir
Güvenlik açığı için **herkese açık issue açma**. GitHub'ın özel açık bildirimini kullan (GitHub hesabı gerekir):

- Doğrudan bağlantı: <https://github.com/kariazep/turkiye-atlas/security/advisories/new>
- Ya da depo sayfasında **Security and quality** sekmesi → **Report a vulnerability**. Sekme görünmüyorsa üç noktalı menüdedir.

Bildirimde şunları yaz:

- Etkilenen sürüm (Ayarlar'ın en altındaki “Sürüm” satırı)
- Sorunu yeniden üretme adımları
- Etkisi: kim, ne yapabiliyor
- Varsa sorunu gösteren örnek dosya (yedek ya da içe aktarma dosyası gibi). Kendi gerçek yedeğini değil, kişisel bilgi içermeyen bir örnek gönder.

## Kapsam
- Uygulama kodu
- Yedek ve içe aktarma dosyalarının işlenmesi
- Yayın hattı (GitHub Actions iş akışları, imza anahtarı ve gizli değişkenler)
- İmzalı APK'nın bütünlüğü (ör. yayımlanan APK'nın bu depodan çıkmamış olması, imza ya da özet uyuşmazlığı)
- Uygulamaya giren bağımlılıklardaki, uygulamayı etkileyen açıklar
- Uygulamanın kendiliğinden hiçbir yere veri göndermemesi ve internet izni taşımaması sözünü bozan her şey

## Kapsam dışı
- Kayıtlardaki olgusal hatalar (yanlış bilgi, eksik yer). Bunlar için normal issue aç; yolu [katkı rehberinde](CONTRIBUTING.md) yazar.
- Telefonun kendisinin ele geçirilmiş olduğu durumlar (root'lu cihaz, kilidi açık telefona fiziksel erişim).
- Harita uygulaması ya da tarayıcı gibi dış uygulamaların kendi sorunları.

## İmzayı ve dosyayı denetleme
Sürümlerin imza sertifikasının SHA-256 özeti `32a5da5c2412cd9726849f7bc9eb1dcac1e1ff6c399da4fe351bf9cff75576ad`; indirdiğin APK'yı denetleme yolu README'deki [Telefona kurulum](README.md#telefona-kurulum) bölümünde anlatılır.

## Yanıt
Bu, gönüllü yürütülen, ticari olmayan bir proje; bildirimler elden geldiğince okunur ve yanıtlanır; süre sözü verilmez. Ödül programı yoktur.

## Reporting in English
Please report security issues privately through [GitHub's private vulnerability reporting](https://github.com/kariazep/turkiye-atlas/security/advisories/new), not in a public issue. Only the latest released APK is supported.
