<div align="center">

# Türkiye Atlası

**81 ilin gezilecek yerleri, yöresel lezzetleri ve mekânları cebinde.**<br>
İnternetsiz çalışan Android uygulaması; gittiklerin ve tattıkların yalnızca senin telefonunda kalır.

[![Son sürüm](https://img.shields.io/github/v/release/kariazep/turkiye-atlas?label=son%20s%C3%BCr%C3%BCm&color=A93220)](https://github.com/kariazep/turkiye-atlas/releases/latest)
![Android 8.0 ve üstü](https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white)
[![İnternet izni yok](https://img.shields.io/badge/%C4%B0nternet%20izni-yok-22302B)](#gizlilik)
[![Lisans: ticari olmayan](https://img.shields.io/badge/lisans-ticari%20olmayan-8A7A5C)](#lisans-ve-kaynaklar)

[**APK'yı indir**](https://github.com/kariazep/turkiye-atlas/releases/latest) · [Kullanım kılavuzu](docs/KULLANIM.md) · [Hata ya da öneri bildir](https://github.com/kariazep/turkiye-atlas/issues/new) · [Katkı ver](CONTRIBUTING.md)

</div>

<p align="center">
  <img src="docs/ekran/harita.png" width="32%" alt="Harita ekranı: gidilen 28 il kırmızıya boyanmış Türkiye haritası">
  <img src="docs/ekran/lezzet.png" width="32%" alt="Antep Baklavası sayfası: malzemeler, nasıl yenir, tescil künyesi">
  <img src="docs/ekran/il-haritasi.png" width="32%" alt="İzmir haritası: ilçe sınırları ve gezilecek yerlerin işaretleri">
</p>
<p align="center">
  <img src="docs/ekran/yakinimda.png" width="32%" alt="Yakınımda ekranı: 20 km içindeki yerler ve mekânlar, uzaklıklarıyla">
  <img src="docs/ekran/yer.png" width="32%" alt="Göbeklitepe sayfası, koyu tema: ücret, Müzekart ve yol tarifi düğmeleri">
  <img src="docs/ekran/pasaport.png" width="32%" alt="Gaziantep'in pasaport damgası ve ildeki ziyaretler, koyu tema">
</p>

<div align="center"><sub>Üstte gittiğin illerin haritası, bir lezzet ve bir ilin haritası; altta yakınındakiler, bir yer ve pasaport damgası. Ziyaretler örnektir.</sub></div>

## Atlasta ne var

| Yer | Lezzet | Mekân | Hediyelik |
|:---:|:---:|:---:|:---:|
| **1.206** | **876** | **1.200** | **136** |

Lezzetlerin 747'si Türk Patent'te tescilli. Her kaydın kaynakları ve son doğrulama tarihi sayfasında yazar; güncelliğinden emin olunamayan kayıtta “Gitmeden bakılmalı” notu durur. Sayılar 27 Aralık 2026 tarihlidir, il il dağılım [kapsam tablosundadır](docs/KAPSAM.md).

## Neler yapabilirsin

- **Yakınındakini bul:** 5 ile 100 km arasında, il sınırına takılmadan, listede ya da haritada.
- **Ne yenir, nerede yenir, gör:** malzemesi, öyküsü, mevsimi ve bilinen adresleriyle.
- **Gezi defteri tut:** tarih, puan, not ve kiminle gittiğin; gittiğin iller haritada boyanır.
- **Pasaportunu doldur:** her ilin damgası, yıl özeti, hedefler ve 10 soruluk yarışma.
- **Rotanı kur:** İstediklerinden durakları diz ya da iki il arasında yol üstünde ne var bak; yol tarifi Google Haritalar'da açılır.
- **Kendi yerlerini ekle:** elle ya da başka bir harita uygulamasından aldığın GPX dosyasıyla.
- **Paylaş ve sakla:** harita kartı, PDF gezi kitabı, Excel tablosu, GPX noktaları ve yedek dosyası.
- **Kendine göre ayarla:** koyu tema, büyük yazı, yüksek kontrast ve ana ekran widget'ı.

## Telefona kurulum

Android 8.0 ya da üstü ve sürümü 111 ya da üstü olan Android System WebView (Android 8 ve 9'da çoğu telefonda Google Chrome) gerekir; dosya yaklaşık 5 MB. Uygulama Google Play'de değil, buradan indirilir.

1. Telefonda [en yeni sürümü](https://github.com/kariazep/turkiye-atlas/releases/latest) aç ve `turkiye-atlasi-….apk` dosyasını indir.
2. Android sorarsa, dosyayı açtığın uygulamaya “bilinmeyen uygulamaları yükle” iznini ver.
3. Dosyaya dokun ve kur.

Yeni sürüm aynı adımlarla eskisinin üzerine kurulur, kayıtların yerinde kalır. Uygulamayı silmeden ya da telefon değiştirmeden önce Ayarlar'dan **Yedek al**: uygulama silinince kayıtların da silinir.

**İndirdiğin dosyayı denetlemek (isteğe bağlıdır).** Bilgisayarda dosyanın SHA-256 özetini hesapla ve [sürüm sayfasındaki](https://github.com/kariazep/turkiye-atlas/releases/latest) özetle karşılaştır; aynıysa elindeki, bu deponun yayımladığı dosyanın aynısıdır.

Windows: `certutil -hashfile <dosya> SHA256` · macOS: `shasum -a 256 <dosya>` · Linux: `sha256sum <dosya>`

Sürümler aynı anahtarla imzalanır. İmza sertifikasının SHA-256 özeti `32a5da5c2412cd9726849f7bc9eb1dcac1e1ff6c399da4fe351bf9cff75576ad` (geliştiriciler Android SDK ile gelen `apksigner verify --print-certs` komutuyla görebilir).

**Yeni sürümden haberdar olmak.** Uygulama haber vermez; iki yoldan birini kullanabilirsin:

- GitHub hesabınla bu sayfanın üstündeki **Watch → Custom → Releases** seçimini yap.
- [Obtainium](https://github.com/ImranR98/Obtainium) uygulamasına bu deponun adresini ekle; yeni sürümleri o izler.

## Gizlilik

- Hesap, sunucu, reklam ve izleme yok.
- Uygulama İnternet izni istemez, bu yüzden kendiliğinden hiçbir yere veri gönderemez; derlenen sayfadaki içerik güvenlik politikası da sayfanın dış adreslerden kaynak yüklemesini ve arka planda istek atmasını engeller. Haritalar ve kaynak bağlantıları telefonundaki başka uygulamada açılır.
- Konumun saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır.
- Paylaşmayı ve yedeği yalnızca sen başlatırsın.
- Güvenlik açığı bulduysan herkese açık issue açma; [güvenlik politikasındaki](SECURITY.md) özel yoldan bildir.

## Geliştirme

Capacitor 9, React, TypeScript, Vite ve Tailwind CSS. Node.js 24 ya da üstü gerekir.

```
git clone https://github.com/kariazep/turkiye-atlas.git
cd turkiye-atlas
npm install
npm run dev
```

Uygulama tarayıcıda açılır. Bütün komutlar, APK'nın nasıl derlendiği ve aylık kayıt kontrolü [geliştirme rehberindedir](docs/GELISTIRME.md).

## Katkı

Kapanan bir mekânı, yanlış bir bilgiyi ya da eksik bir lezzeti [bildirmen](https://github.com/kariazep/turkiye-atlas/issues/new) yeter; kod bilmen gerekmez. Kayıt eklemek ya da kod göndermek için [katkı rehberine](CONTRIBUTING.md), kayıtların nasıl yazıldığı için [içerik kurallarına](docs/ICERIK.md) bak.

## Lisans ve kaynaklar

Kaynağı açık, ticari olmayan bir projedir; ticari kullanım için depo sahibinden izin gerekir.

- **Kod:** [PolyForm Noncommercial 1.0.0](LICENSE.md)
- **Kayıt metinleri ve belgeler:** [CC BY-NC-SA 4.0](LICENSE-CONTENT.txt)
- **Veri:** © OpenStreetMap katkıda bulunanlar (ODbL 1.0), Wikidata (CC0 1.0) ve Natural Earth (kamu malı)

Atıfların tamamı [NOTICE.md](NOTICE.md) dosyasındadır.
