# İçerik kuralları ve alan sözlüğü

Bu belge atlas kayıtlarının nasıl yazıldığını anlatır: hangi alan ne demek, hangi kaynaktan ne alınır, metin nasıl yazılır, doğrulayıcı neye bakar. Kayıt yazarken ya da düzeltirken başvuracağın yer burasıdır. Nasıl katkı göndereceğin `CONTRIBUTING.md` dosyasındadır.

İçindekiler:
1. Temel kurallar
2. Alan sözlüğü
3. Kaynaklar
4. Metin ve üslup
5. Öncelik etiketi
6. Güncellik ve raf ömrü
7. Doğrulayıcı

## 1. Temel kurallar
- **Boş alan bilinmiyor demektir.** Bilmediğin alanı dosyaya hiç yazma: tahmin yok, `null` yok, boş metin yok, boş dizi yok. Tek istisna, aranıp bulunamayan satış yerinin `howToFind` alanına yazılmasıdır (2.4).
- `null` yalnızca iki yerde kullanılır: tescilsiz lezzetin `registrationType` alanı ve koordinatı bilinmeyen mekânın `lat` ile `lon` alanları. Boş metin yalnızca mekânın `address` alanında, boş dizi yalnızca mekânın `foods` alanında olabilir.
- Puan ve yorum saklanmaz.
- Lezzet adı olarak marka adı yazılmaz.
- Askerî alanlar atlasa girmez.
- Yayımlanmış bir kaydın `id` değeri değişmez; telefondaki işaretler ve notlar bu kimliğe bağlıdır.

## 2. Alan sözlüğü
Her ilin dosyası `src/data/atlas/<plaka>-<ad>.json` yolundadır (ör. `23-elazig.json`). Bu sözlük şema sürüm 2'yi anlatır. Şemanın kodu `src/data/atlas/types.ts` dosyasındadır.

Tabloları okurken:
- “Zorunlu” sütununda “hayır” yazan alan, bilinmiyorsa dosyada yer almaz.
- Tarihler `YYYY-AA-GG` biçimindedir. Uzunluk sınırları karakter sayısıdır ve boşluklar da sayılır.
- Örnekler Elazığ'ın yayımlanmış kayıtlarından alınmıştır. **(biçim)** yazan örnek yalnızca yazılışı gösterir; hiçbir yer, lezzet ya da mekân hakkında bilgi vermez.

### 2.1 İl dosyası
| Alan | Anlamı | Biçimi ve sınırı | Zorunlu | Örnek |
|---|---|---|---|---|
| `schemaVersion` | Şema sürümü | `2` | evet | `2` |
| `province` | İlin plakası | Tam sayı | evet | `23` |
| `updatedOn` | Dosyanın son güncellendiği gün | Tarih | evet | `"2026-12-22"` |
| `contentLevel` | İçerik düzeyi (aşağıda) | `1` ya da `2` | evet | `2` |
| `tagline` | İl neyiyle bilinir | Metin, en çok 90 | hayır | `"Kısa bir cümle."` (biçim) |
| `intro` | İlin kısa tanıtımı | Metin, en çok 500 | hayır | `"İli tanıtan birkaç cümle."` (biçim) |
| `whenToGo` | Ne zaman gidilir | Metin, en çok 200 | hayır | `"Uygun mevsim ve nedeni."` (biçim) |
| `bestMonths` | İl için en iyi aylar | Ay listesi (2.8) | hayır | `[5, 6, 9]` (biçim) |
| `badges` | İlin rozetleri | İl rozeti listesi (2.7), yinelenmez | hayır | `["jeopark"]` (biçim) |
| `places` | Gezilecek yerler | Yer kayıtları | evet | 2.3 |
| `foods` | Lezzetler | Lezzet kayıtları | evet | 2.4 |
| `venues` | Mekânlar | Mekân kayıtları | evet | 2.5 |
| `buys` | Ne alınır: yiyecek dışındaki ürünler | Ürün kayıtları; kayıt yoksa bölüm hiç yazılmaz | hayır | 2.6 |

**İçerik düzeyi.** `contentLevel`, ilin içeriğinin ne kadar dolduğunu gösterir.
- `1`: ilin temel kayıtları var; bu belgedeki isteğe bağlı alanlar henüz bütünüyle taranmadı. Resmî listelerden okunan alanlar (ör. tescil künyesi, ücret, uygun aylar) bu düzeyde de dolu olabilir.
- `2`: ilin bütün kayıtları isteğe bağlı alanlar için de tarandı. Bu düzeyde doğrulayıcı daha sıkıdır (bölüm 7).

Düzey 2, her alanın dolu olduğu anlamına gelmez. Kaynağı bulunamayan alan bu düzeyde de yazılmaz.

**İl için uygun aylar.** İlin `bestMonths` alanı, Meteoroloji Genel Müdürlüğü'nün il istatistik sayfasında aylık ortalama en yüksek sıcaklığı 20,0 ile 30,0 derece arasında (iki sınır da içeride) olan aylardır. Sayfadaki sayı tablosu kopyalanmaz; dosyaya ay listesi, `whenToGo` alanına da kendi cümlemiz yazılır.

### 2.2 Her kayıtta bulunan alanlar
Bu alanlar yer, lezzet, mekân ve ürün kayıtlarının hepsinde aynıdır.

| Alan | Anlamı | Biçimi ve sınırı | Zorunlu | Örnek |
|---|---|---|---|---|
| `id` | Kaydın kimliği | Plakayla başlar; yalnızca küçük ASCII harf, rakam ve tire; dört bölümün tamamında bir kez geçer | evet | `"23-harput-kalesi"` |
| `name` | Kaydın adı | Metin, en çok 280 | evet | `"Harput Kalesi"` |
| `sources` | Dayandığı kaynakların adları | Ad listesi; her ad kaynak kütüğündekiyle harfi harfine aynı (bölüm 3) | evet | `["Türk Patent Coğrafi İşaretler Portalı", "Gazete Vatan", "Küre Ansiklopedi"]` (Keban Biberi'nin yayımlanmış kaydından) |
| `verifiedOn` | Bilgiyi son doğruladığın gün | Tarih | evet | `"2026-12-12"` |
| `hook` | Kanca: neden gidilir ya da neden tadılır | Metin, en çok 90; kaydın adını içermez (bölüm 4) | hayır | `"Neden gidildiğini söyleyen tek cümle."` (biçim) |
| `priority` | Öncelik etiketi | Kapalı liste (2.7); yalnızca yer ve lezzette kullanılır (bölüm 5) | hayır | `"vakit-varsa"` (biçim) |
| `status` | Kapandı mı | Kapalı liste (2.7); alan yoksa kayıt açıktır | hayır | `"gecici-kapali"` (biçim) |
| `ids` | Açık veri kimlikleri | `wikidata` ve `osm`; en az biri yazılır | hayır | `{ "wikidata": "Q924948", "osm": "way/1368099774" }` (biçim) |
| `badges` | Kaydın rozetleri | Kayıt rozeti listesi (2.7), yinelenmez | hayır | `["ab-tescil"]` (biçim) |
| `links` | Ek bağlantılar | En çok 2 bağlantı | hayır | `[{ "label": "Resmî site", "url": "https://example.com/" }]` (biçim) |

- `ids.wikidata`: `Q` harfi ve ardından sayı (`^Q[1-9]\d*$`).
- `ids.osm`: `node`, `way` ya da `relation`, eğik çizgi ve sayı (`^(node|way|relation)/\d+$`).
- `links` içinde `label` ekranda görünen addır, en çok 40 karakterdir. `url` `https://` ile başlar.

### 2.3 Yer (`places`)
| Alan | Anlamı | Biçimi ve sınırı | Zorunlu | Örnek |
|---|---|---|---|---|
| `district` | İlçe | İlçe adı ya da `Merkez` (bölüm 7); birden çok ilçe virgülle; en çok 280 | evet | `"Sivrice"` |
| `kind` | Yerin türü | Kapalı liste (2.7) | evet | `"gol"` |
| `lat`, `lon` | Enlem ve boylam | Sayı, derece; ilin sınırları içinde | evet | `38.48508`, `39.4043` |
| `why` | Nasıl bir yer, neden gidilir | Metin, en çok 280 | evet | `"Dicle'nin kaynağı sayılan tektonik göl; …"` |
| `bestMonths` | Gitmek için en iyi aylar | Ay listesi (2.8) | hayır | `[4, 5, 6]` (biçim) |
| `duration` | Gezmek ne kadar sürer | Kapalı liste (2.7) | hayır | `"1sa"` (biçim) |
| `fee` | Giriş ücretli mi | Kapalı liste (2.7); tutar yazılmaz | hayır | `"ucretli"` (biçim) |
| `museumCard` | Müzekart geçer mi | `true` ya da `false`; yalnızca `fee` değeri `ucretli` iken | hayır | `true` (biçim) |
| `kids` | Çocukla gidilir mi | Kapalı liste (2.7) | hayır | `"uygun"` (biçim) |
| `access` | Yere erişim ne kadar kolay | Kapalı liste (2.7) | hayır | `"kismen"` (biçim) |

Açılış saati ve ücret tutarı için alan yoktur.

**Ücret ve Müzekart.** Kültür ve Turizm Bakanlığı'na bağlı müze ve ören yerlerinde kaynak, DÖSİMM'in “Müze ve Ören Yeri Ücretleri” tablosudur:

| Tabloda | `fee` | `museumCard` |
|---|---|---|
| Müzekart ile girilebilir | `ucretli` | `true` |
| Müzekart yalnızca indirim sağlıyor ya da geçmiyor | `ucretli` | `false` |
| Ücretsiz | `ucretsiz` | yazılmaz |

Tablo her yıl tarife değişince yeniden okunur.

### 2.4 Lezzet (`foods`)
| Alan | Anlamı | Biçimi ve sınırı | Zorunlu | Örnek |
|---|---|---|---|---|
| `category` | Lezzetin türü | Kapalı liste (2.7) | evet | `"icecek"` |
| `registered` | Türk Patent'te tescilli mi | `true` ya da `false` | evet | `true` |
| `registrationType` | Tescil türü | Kapalı liste (2.7); tescil yoksa `null` | evet | `"mahreç"` |
| `description` | Ne olduğu, nasıl yapıldığı | Metin, en çok 280 | evet | `"Uzun, sarı ya da açık yeşil taneli, ince kabuklu ve sulu bir sofralık üzüm. …"` (Elazığ Tahannebi Üzümü'nün yayımlanmış kaydından) |
| `ingredients` | Ana malzemeler | 1–6 madde, her biri en çok 30 | hayır | `["Yağsız kıyma", "İnce bulgur", "Kuru reyhan", "Soğan", "Salça", "Tereyağı"]` (Harput Köftesi'nin yayımlanmış kaydından) |
| `origin` | Kökeni ve adının öyküsü | Metin, en çok 280 | hayır | `"Adın nereden geldiği."` (biçim) |
| `whenEaten` | Ne zaman yenir | Metin, en çok 140 | hayır | `"Kahvaltıda ve çay saatlerinde yenir."` (Patila'nın yayımlanmış kaydından) |
| `howEaten` | Nasıl yenir | Metin, en çok 140 | hayır | `"Sıcak servis edilir; ekmek ya da pideyle yenir."` (Palu Tava'nın yayımlanmış kaydından) |
| `variants` | Çeşitlemeleri | Metin, en çok 140 | hayır | `"Öteki yapılışları."` (biçim) |
| `months` | Tarım ürününün mevsimi | Ay listesi (2.8) | hayır | `[7, 8, 9]` (biçim) |
| `registration` | Tescil künyesi | Nesne (aşağıda); yalnızca `registered` değeri `true` iken | hayır | aşağıda |
| `whereToBuy` | Nereden alınır | 1–3 satış kaynağı (aşağıda) | hayır | aşağıda |
| `howToFind` | Bir adres yoksa nasıl bulunur | Metin, en çok 140 | hayır | `"Yalnızca temmuz ortası ile ağustos sonu arasında taze bulunur; çabuk bozulduğu için raf ömrü kısadır."` (Elazığ Tahannebi Üzümü'nün yayımlanmış kaydından) |

Düzey 2'deki ilde her lezzet için ona nasıl ulaşılacağı yazılır. Şu üç yoldan en az biri gerekir; öncelik sırası da budur:
1. Lezzeti sunan, `yeme-icme` rolünde bir mekân.
2. Lezzeti satan, `satis` rolünde bir mekân ya da `whereToBuy`.
3. `howToFind`.

Kaynaklar taranıp lezzetin satıldığı ya da yendiği yer bulunamadıysa `howToFind` alanına “Satıldığı bir yer kaynaklarda bulunamadı.” yazılır. Aranmadan yazılmaz.

**Tescil künyesi (`registration`).** Tescil numarası, tarihi ve ürün grubu Türk Patent Coğrafi İşaretler Portalı'nın il sayfasından okunur; tescil ettiren ve coğrafi sınır tescil belgesindedir. Portalın sayfası elle, tek tek açılır; betikle ya da toplu çıktı düğmesiyle veri çekilmez.

| Alan | Anlamı | Biçimi ve sınırı | Zorunlu | Örnek |
|---|---|---|---|---|
| `no` | Tescil numarası | Pozitif tam sayı | evet | `1234` (biçim) |
| `date` | Tescil tarihi | Tarih | evet | `"2020-01-31"` (biçim) |
| `holder` | Tescil ettiren | Metin, en çok 120 | hayır | `"Kurumun adı"` (biçim) |
| `area` | Coğrafi sınır | Metin, en çok 140 | hayır | `"İl ya da ilçe adı"` (biçim) |
| `group` | Ürün grubu | Kapalı liste (2.7) | hayır | `"Peynirler"` (biçim) |

**Satış kaynağı (`whereToBuy`).**

| Alan | Anlamı | Biçimi ve sınırı | Zorunlu | Örnek |
|---|---|---|---|---|
| `name` | Satan yerin ya da kişinin adı | Metin, en çok 60 | evet | `"Satış yerinin adı"` (biçim) |
| `kind` | Ne tür bir kaynak | Kapalı liste (2.7) | evet | `"carsi-pazar"` (biçim) |
| `district` | İlçe | İlçe adı ya da `Merkez` (bölüm 7); birden çok ilçe virgülle; en çok 280 | hayır | `"Merkez"` (biçim) |
| `note` | Kısa not | Metin, en çok 90 | hayır | `"Kısa bir açıklama."` (biçim) |

`kind` alanına `tescil-ettiren`, ancak kurumun ürünü sattığını yazan bir kaynak varsa yazılır: tescili almış olmak satış yeri olmak demek değildir.

### 2.5 Mekân (`venues`)
| Alan | Anlamı | Biçimi ve sınırı | Zorunlu | Örnek |
|---|---|---|---|---|
| `district` | İlçe | İlçe adı ya da `Merkez` (bölüm 7); birden çok ilçe virgülle; en çok 280 | evet | `"Merkez"` |
| `address` | Adres | Metin, en çok 280; bilinmiyorsa `""` | evet | `"Hürriyet Caddesi No:43"` |
| `lat`, `lon` | Enlem ve boylam | İkisi birlikte sayı ya da ikisi birlikte `null` | evet | `38.67499`, `39.22246` |
| `approx` | Adresteki sokaktan hesaplanan yaklaşık konum; kuralı 3.2'de | `lat`, `lon` (derece, en çok beş ondalık hane) ve `radius` (metre, tam sayı, 1–500); yalnız kayıttaki `lat` ve `lon` `null` iken | hayır | `{ "lat": 38.67499, "lon": 39.22246, "radius": 120 }` (biçim) |
| `foods` | Burada bulunan lezzetler | Aynı dosyadaki lezzetlerin kimlikleri; boş olabilir (`[]`), o zaman `kind` zorunlu | evet | `["23-dolanger"]` |
| `why` | Neden önerildiği | Metin, en çok 280 | evet | `"Çarşıdaki bu tatlıcı, kaymaklı ve sade dolangeri için öneriliyor."` |
| `founded` | Kuruluş yılı | Tam sayı; en az 1000, en çok dosyanın `updatedOn` yılı | hayır | `1950` (biçim) |
| `role` | Yemek yenen yer mi, satış yeri mi | Kapalı liste (2.7); alan yoksa `yeme-icme` | hayır | `"satis"` (biçim) |
| `kind` | Mekânın türü | Kapalı liste (2.7); `urun` yalnızca `role` değeri `satis` iken | `foods` boşsa evet | `"kebap"` (biçim) |
| `basis` | Atlasa hangi yoldan girdiği | Kapalı liste (2.7); kuralı 3.2'de; alan yoksa öteki kayıtlar gibi iki kaynak istenir | hayır | `"secki"` (biçim) |

Kuruluşunun üzerinden 100 yıl geçen mekân ekranda “Asırlık” etiketi alır. Etiket `founded` alanından hesaplanır, dosyaya yazılmaz.

### 2.6 Ne alınır (`buys`)
El sanatı ürünleri ve hediyelikler bu bölüme yazılır. Yiyecek ve içecekler burada değil, `foods` bölümünde durur.

| Alan | Anlamı | Biçimi ve sınırı | Zorunlu | Örnek |
|---|---|---|---|---|
| `kind` | Ürünün türü | Kapalı liste (2.7) | evet | `"el-sanati"` (biçim) |
| `description` | Ne olduğu | Metin, en çok 280 | evet | `"Ürünü anlatan kısa metin."` (biçim) |
| `registration` | Tescil künyesi | Lezzetteki gibi (2.4) | hayır | 2.4 |
| `whereToBuy` | Nereden alınır | Lezzetteki gibi, 1–3 (2.4) | hayır | 2.4 |

### 2.7 Kapalı listeler
Bu alanlara yalnızca aşağıdaki değerler yazılır. Yeni bir değere gerek duyarsan önce issue aç.

**Yer türü (`kind`)**

| Değer | Ekrandaki adı |
|---|---|
| `kale` | Kale |
| `cami` | Cami |
| `kilise` | Kilise ve sinagog |
| `turbe` | Türbe |
| `muze` | Müze |
| `magara` | Mağara |
| `gol` | Göl |
| `baraj` | Baraj |
| `kopru` | Köprü |
| `kaplica` | Kaplıca |
| `kayak` | Kayak merkezi |
| `tarihi-alan` | Tarihî alan ve yapı |
| `doga` | Doğa |
| `kule` | Kule ve fener |
| `anit` | Anıt ve şehitlik |
| `carsi` | Çarşı, han ve pazar |
| `koy` | Köy ve tarihî yerleşim |
| `park` | Park ve bahçe |
| `seyir` | Seyir noktası |
| `diger` | Diğer |

**Mekân türü (`kind`)**

| Değer | Ekrandaki adı |
|---|---|
| `kebap` | Kebapçı |
| `lokanta` | Lokanta |
| `kofte` | Köfteci |
| `doner` | Dönerci |
| `pide` | Pide ve börek |
| `corba` | Çorbacı |
| `balik` | Balık lokantası |
| `tatli` | Tatlıcı |
| `firin` | Fırın |
| `kahvalti` | Kahvaltı salonu |
| `meyhane` | Meyhane |
| `icecek` | Kahve ve çay |
| `urun` | Yöresel ürün |

**Mekânın yolu (`basis`).** Ekranda görünmez; ölçütleri 3.2'dedir.

| Değer | Anlamı |
|---|---|
| `secki` | Seçki: resmî listede ya da rehberde yer alıyor |
| `kanal` | Kanal: kanal listesindeki bir kanalın videosunda geçiyor |
| `yazili` | Yazılı: birbirinden bağımsız iki yazılı kaynağı var |
| `tek-yayin` | Tek yayın: kurumlu tek bir yayına dayanıyor |

`secki` yolunun kaynakları kütükteki şu adlarla yazılır: `Türkiye Kültür Yolu Festivali Lezzet Noktaları`, `Gurman Atlas`, `MICHELIN Rehberi`, `Gault&Millau Türkiye`, `İncili Gastronomi Rehberi`. `kanal` yolunda kanalın adı `YouTube: ` ile başlar; kanal listesi, kütükte (`src/data/sources.json`) bu önekle duran adlardır.

**Lezzet türü (`category`)**

| Değer | Ekrandaki adı |
|---|---|
| `yemek` | Yemek |
| `corba` | Çorba |
| `ekmek` | Ekmek |
| `tatli` | Tatlı |
| `peynir` | Peynir ve süt ürünleri |
| `meyve` | Meyve |
| `icecek` | İçecek |
| `sebze-bakliyat` | Sebze, bakliyat ve tahıl |
| `kiler` | Kiler |
| `bal` | Bal |
| `kuruyemis` | Kuruyemiş ve çerez |
| `et-balik` | Et ve balık ürünleri |
| `diger` | Diğer |

`diger` son çaredir; uyan bir tür varsa onu seç. Düzey 2'deki ilde `diger` türünde kayıt kalmaz.

**Tescil türü (`registrationType`)**

| Değer | Ekrandaki adı |
|---|---|
| `menşe` | menşe adı |
| `mahreç` | mahreç işareti |
| `geleneksel` | geleneksel ürün adı |

**Pratik bilgiler (yer)**

| Alan | Değer | Ekrandaki adı |
|---|---|---|
| `duration` | `30dk` | 30 dk |
| `duration` | `1sa` | 1 saat |
| `duration` | `2sa` | 2 saat |
| `duration` | `yarim-gun` | Yarım gün |
| `duration` | `tam-gun` | Tam gün |
| `fee` | `ucretsiz` | Ücretsiz |
| `fee` | `ucretli` | Ücretli |
| `museumCard` | `true` | Müzekart geçer |
| `museumCard` | `false` | Müzekart geçmez |
| `kids` | `uygun` | Çocukla uygun |
| `kids` | `dikkat` | Çocukla dikkat ister |
| `access` | `uygun` | Erişilebilir |
| `access` | `kismen` | Kısmen erişilebilir |
| `access` | `uygun-degil` | Erişim zor |

**Durum (`status`)**

| Değer | Ekrandaki adı | Ne olur |
|---|---|---|
| `kapandi` | Kapandı | Kayıt silinmez; Yakınımda listesinden düşer |
| `gecici-kapali` | Geçici olarak kapalı | Kayıt Yakınımda listesinde kalır |

`gecici-kapali`, Bakanlığın kapalı müzeler listesi ile ücret tablosunun ikisi de yerin bütününü kapalı gösteriyorsa yazılır. Yalnızca biri gösteriyorsa bağımsız ve son bir yılda yayımlanmış bir kaynak daha gerekir. Bir bölümü kapalı olan ya da her kış kapanan yere durum yazılmaz; gerekiyorsa nota yazılır.

**Öteki listeler**

| Alan | Değer | Anlamı |
|---|---|---|
| `priority` | `mutlaka` | İlin simgesi sayılan kayıt (bölüm 5) |
| `priority` | `vakit-varsa` | Öteki kayıtlar (bölüm 5) |
| `priority` | `meraklisina` | Özel ilgi isteyen ya da uzak kayıt (bölüm 5) |
| `badges` (kayıt) | `ab-tescil` | Avrupa Birliği'nde tescilli |
| `badges` (kayıt) | `nuhun-ambari` | Slow Food'un Nuh'un Ambarı listesinde |
| `badges` (kayıt) | `jeopark` | Jeopark alanında |
| `badges` (kayıt) | `turizm-koyu` | Turizm köyü seçilmiş |
| `badges` (il) | `gastronomi-sehri` | Gastronomi şehri |
| `badges` (il) | `jeopark` | İlde jeopark var |
| `role` | `yeme-icme` | Yemek yenen ya da içecek içilen yer |
| `role` | `satis` | Ürün satan yer |
| `kind` (satış kaynağı) | `tescil-ettiren` | Tescili alan kurum |
| `kind` (satış kaynağı) | `uretici` | Üretici |
| `kind` (satış kaynağı) | `satis-yeri` | Dükkân ya da satış noktası |
| `kind` (satış kaynağı) | `carsi-pazar` | Çarşı ya da pazar |
| `kind` (ne alınır) | `el-sanati` | El sanatı ürünü |
| `kind` (ne alınır) | `hediyelik` | Hediyelik |

**Ürün grubu (`registration.group`).** Türk Patent Coğrafi İşaretler Portalı'ndaki 18 grup, portaldaki yazımıyla:
- Alkolsüz içecekler
- Bal
- Biralar ve diğer alkollü içkiler
- Çikolata, şekerleme ve türevi ürünler
- Diğer ürünler
- Dokumalar
- Dondurmalar ve yenilebilir buzlar
- Fırıncılık ve pastacılık mamulleri, hamur işleri, tatlılar
- Halılar, kilimler ve dokumalar dışında kalan el sanatı ürünleri
- Halılar ve kilimler
- İşlenmiş ve işlenmemiş et ürünleri
- İşlenmiş ve işlenmemiş meyve ve sebzeler ile mantarlar
- Peynirler
- Peynirler ve tereyağı dışında kalan süt ürünleri
- Tereyağı dâhil katı ve sıvı yağlar
- Tütün
- Yemekler ve çorbalar
- Yiyecekler için çeşni / lezzet vericiler, soslar ve tuz

### 2.8 Ay listeleri
`bestMonths` ve `months` aynı kuralla yazılır: 1 ile 12 arasında sayılar, küçükten büyüğe, yinelenmeden. Ekranda kısaltmayla görünür:

| Dosyada | Ekranda |
|---|---|
| `[4, 5, 6, 7, 8, 9, 10]` | Nis–Eki |
| `[4, 5, 6, 9, 10]` | Nis–Haz, Eyl–Eki |
| `[1, 2, 12]` | Ara–Şub |
| 12 ayın hepsi | Her mevsim |

## 3. Kaynaklar
### 3.1 Hangi kaynaktan ne alınır
| Sınıf | Kaynaklar | Alınan | Alınmayan |
|---|---|---|---|
| 1 · Resmî ve birincil | Türk Patent, Bakanlık, il müdürlüğü, belediye, müzenin kendi sitesi, kalkınma ajansı, UNESCO | Ad, tescil bilgisi, tarih, ücretli mi, Müzekart | Metin, görsel |
| 2 · Açık veri ve ansiklopedi | OpenStreetMap, Wikidata, Vikipedi, Küre Ansiklopedi, TDV İslâm Ansiklopedisi, hakemli yayın | Koordinat, kimlik, tarih, olgu | Metin |
| 3 · Basın, rehber, blog, video | Gazete, gezi rehberi, blog, video | Bir yerin önerildiği bilgisi, mekân adayı, adres ipucu | Metin, puan, yorum, görsel |

### 3.2 Kurallar
- Her kayıt birbirinden bağımsız en az iki kaynağa dayanır; mekânın kuralı bir sonraki maddededir. Yer kaydında bunların en az biri sınıf 1 ya da 2'dir.
- Mekân dört yoldan biriyle girer; yol kaydın `basis` alanına yazılır. **Seçki** (`secki`): Bakanlığın Lezzet Noktaları listesinde, Gurman Atlas'ta, MICHELIN, Gault&Millau ya da İncili rehberinin son baskısında yer alan mekân tek kaynakla girer. **Kanal** (`kanal`): kanal listesindeki bir kanalın son iki takvim yılındaki videosunda adıyla geçen mekân tek kaynakla girer; daha eski video bir yazılı kaynakla birlikte yeter. **Yazılı** (`yazili`): birbirinden bağımsız iki yazılı kaynak gerekir. **Tek yayın** (`tek-yayin`): yalnızca ilk üç yoldan beşten az mekânı çıkan ilde, kurumlu tek bir yayın (gazete, ajans, il müdürlüğü ya da belediye, ulusal yemek ya da gezi sitesi, köklü gezi rehberi) yeter. Aynı metni taşıyan iki sayfa tek kaynaktır; işletmenin kendi sitesi, puan ve yorum siteleri kaynak değildir. Son iki yılda yayımlanmış kaynağı olmayan mekânın ve tek yayına dayanan her mekânın notu “Gitmeden bakılmalı.” ile biter; eski bir yazının “güncellendi” tarihi yayım tarihi sayılmaz. Kapandığını yazan güncel bir kaynak mekânı eler. Zincir şubesi, otel restoranı, dünya mutfağı ve alışveriş merkezi yemek katı girmez. Mekân bir lezzete ancak kaynak o lezzeti orada anıyorsa ya da mekânın adı lezzetin adını taşıyorsa bağlanır; bağlanmayan mekân türüyle (`kind`) girer. İl başına en çok 20 mekân yazılır; Adana, Ankara, Antalya, Bursa, Gaziantep, Hatay, İzmir ve Muğla'da 40, İstanbul'da 80. Seçki listelerinden kademe, puan, yıldız ya da sıra alınmaz.
- Koordinat yalnızca OpenStreetMap, Wikidata ya da Vikipedi'den alınır. Google Haritalar'dan koordinat alınmaz.
- Kesin koordinatı bulunamayan mekâna, adresindeki sokaktan hesaplanan yaklaşık konum `approx` alanına yazılabilir. Bu nokta mekânın koordinatı değildir: `lat` ve `lon` `null` kalır, mekân koordinatsız sayılır. Yalnız şunların hepsi sağlanınca yazılır:
  1. Mekânın `lat` ve `lon` alanları `null`.
  2. Adresteki sokak, mekânın kendi ilçesinde ya da yakınında OpenStreetMap'te tek sokak olarak bulunur: adının kökü ve türü (sokak, cadde, bulvar, yol) aynıdır, parçaları arasında 200 m ya da daha büyük boşluk yoktur.
  3. En kötü sapma 500 m'yi geçmez. Bu, seçilen noktanın sokağın ilçedeki ya da ilçeye yakın bölümünün en uzak noktasına uzaklığıdır; metreye yukarı yuvarlanıp `radius` alanına yazılır (en az 1).
  4. Adreste mahalle ya da semt adı varsa noktanın OpenStreetMap'teki mahallesi onunla aynıdır. Karşılaştırmada ters arama yanıtının yalnız dar alanları sayılır; `town`, `city` ve `municipality` sayılmaz. Adreste “X Mahallesi” diye açıkça yazılmamış, yalın hâlde geçen ilçe ya da il adı mahalle sayılmaz; açıkça yazılan mahalle adı ilçenin adıyla aynı olsa da karşılaştırılır. Adreste parantez içinde geçen ad mahalle ya da semt adı sayılmaz ve karşılaştırılmaz: parantez içi çoğunlukla tarif ya da yapı adıdır. Adreste mahalle ya da semt adı yoksa (yalnız böyle yalın bir ilçe ya da il adı taşıyan adres de böyledir) bu koşul aranmaz.
  5. Nokta OpenStreetMap'teki yol çizgisinden hesaplanır; Google Haritalar dahil başka kaynaktan alınmaz. Kaydın `sources` listesinde `OpenStreetMap` bulunur.
  6. Kesin koordinat yazılırken `approx` aynı değişiklikte silinir.
- `fee` ve `museumCard` yalnızca sınıf 1 kaynaktan yazılır (ör. DÖSİMM tablosu, 2.3). Böyle bir kaynak bulamazsan alanı yazma.

### 3.3 Kaynak kütüğü
Kayıtlarda geçen her kaynak `src/data/sources.json` dosyasındaki `sources` listesinde bir kez yer alır; kayıtlarda geçmeyen kaynak kütükte durmaz:

```json
{ "name": "Türk Patent Coğrafi İşaretler Portalı", "class": 1, "url": "https://ci.turkpatent.gov.tr/" }
```

| Alan | Anlamı | Biçimi | Zorunlu |
|---|---|---|---|
| `name` | Kaynağın adı | Kayıtların `sources` alanındaki adla harfi harfine aynı | evet |
| `class` | Kaynağın sınıfı | `1`, `2` ya da `3` | evet |
| `url` | Kaynağın adresi | `https://` ile başlar; izleme parametresi (ör. `utm_source`, `fbclid`, `ref`) ve kısaltılmış bağlantı (ör. `bit.ly`) içermez | hayır |

- Kütükte olmayan bir kaynak kullanıyorsan önce onu kütüğe ekle. Kaynak zaten varsa oradaki adı kullan, yeni bir yazım açma.
- `url` kaynağın ana sayfası ya da ilgili bölümüdür. Doğrulayamadığın adresi yazma.
- İl dosyasının kaynak alanı yoktur. İl alanlarının (uygun aylar, “Ne zaman gidilir”, il rozetleri) kaynağı yalnızca `data-raw/liste/` klasöründeki listede yazar; kütüğe eklenmez.
- Künye, ücret, Müzekart, durum, tür ve öteki alanlar, `data-raw/liste/` klasöründe satırları varsa listeden yönetilir: birini atlasta düzelten, listedeki değeri de düzeltir (`data-raw/README.md`), yoksa `npm run apply:lists` eski değeri geri yazar.
- Tabloda olmayan alan yazılmaz. Bu kuralları `npm test` denetler; kütük bozuksa `npm run validate:atlas` da hatayla durur.
- Adresi olan kaynağın adı kayıt sayfasında bağlantı olarak görünür. `Wikidata` ve `OpenStreetMap` adları, kaydın `ids` alanı doluysa doğrudan o kaydın sayfasına gider.

## 4. Metin ve üslup
**Not şablonu**
- `hook` tek cümledir ve nokta ile biter. Neden gidildiğini ya da neden tadıldığını söyler; kaydın adını yinelemez.
- `why` ve `description` nasıl bir yer ya da ne olduğunu, kime göre olduğunu ve ne zaman gidileceğini anlatır.
- Emin olunamayan kaydın notu “Gitmeden bakılmalı.” cümlesiyle biter.

**Üslup**
- Metni kendi cümlelerinle yaz; başka kaynaktan kopyalama.
- Şimdiki zaman kullan.
- Sayı ve tarihi yalnızca kaynağı varsa yaz.
- Abartı sözcüğü kullanma: “eşsiz”, “büyüleyici”, “kaçırılmamalı”, “muhteşem”, “mutlaka görülmeli”.

Yayımlanmış bir not örneği (Buzluk Mağarası): “Yazın buz tuttuğu, kışın ise içinde ılık hava dolaştığı için alışılmışın tersine işleyen bir doğa olayını yerinde görmek mümkündür.” Neden gidildiği bellidir, somuttur ve övgü sözcüğü yoktur.

## 5. Öncelik etiketi
`priority`, vakti sınırlı olan okura sıra önerir. Yalnızca yer ve lezzet kayıtlarına verilir; mekânlara ve ne alınır kayıtlarına verilmez.

| Değer | Ölçüt |
|---|---|
| `mutlaka` | İlin simgesi sayılır; en az dört kaynakta geçer ve bunların en az biri sınıf 1'dir. Bir bölümdeki kayıtların en çok dörtte biri bu etiketi alır. |
| `meraklisina` | Tek bir döneme, zanaata ya da doğa etkinliğine dönük özel ilgi ister; ya da il merkezinden uzaktır ve tek başına gidilir. |
| `vakit-varsa` | Öteki kayıtlar. |

Etiketi kaydı yazan önerir; son kararı incelemede depo sahibi verir.

## 6. Güncellik ve raf ömrü
Her kaydın bir raf ömrü vardır. Süre `verifiedOn` tarihinden başlar.

| Kayıt | Raf ömrü |
|---|---|
| Mekân | 6 ay |
| Müze (`muze`) ya da ücretli yer (`fee` değeri `ucretli`) | 12 ay |
| Öteki yerler, lezzetler ve ne alınır kayıtları | 24 ay |

- Süresi dolan kayıtta “Yeniden doğrulanacak” etiketi görünür. Etiket telefonun tarihinden hesaplanır, dosyaya yazılmaz.
- `verifiedOn` tarihini yalnızca kaydın bütününü kaynaklarından yeniden okuduysan değiştir. Listeden tek alan eklemek kaydı doğrulamak değildir: `verifiedOn` aynı kalır, dosyanın `updatedOn` tarihi değişir.
- Kapanan mekânı ya da yeri silme; `status` alanını yaz.

## 7. Doğrulayıcı
`npm run validate:atlas` bütün il dosyalarını denetler. Göndermeden önce hata kalmamalıdır. Uyarı, bir kez daha bakman gerektiğini söyler.

**Her dosyada hata**
- Şema sürümü 2 değil ya da `contentLevel` 1 ya da 2 değil.
- Zorunlu alan eksik ya da kimlik biçimi bozuk; aynı kimlik iki kez geçiyor.
- Kapalı listede olmayan değer.
- Bozuk tarih.
- Dosyanın `updatedOn` tarihinden sonraki `verifiedOn` ya da `registration.date`; bugünden sonraki `updatedOn`.
- İlin ilçe haritasında bulunmayan ilçe adı ya da boş parça (`district` ve `whereToBuy` içindeki `district`). `Merkez` yalnız merkez ilçesi olan illerde yazılır; merkez ilçesi olmayan büyükşehirlerde ilçenin adı yazılır, `Merkez` hatadır. Birden çok ilçe virgülle (ya da `/`) ayrılır.
- Lezzete bağlanmayan (`foods` boş) mekânda `kind` yok.
- `kind` değeri `urun` ama `role` değeri `satis` değil.
- `basis` değeri `secki` ama kaynakların arasında seçki kaynağı (2.7) yok.
- `basis` değeri `kanal` ama `YouTube: ` ile başlayan kaynak yok.
- `basis` değeri `yazili` ama yazılı kaynak ikiden az. `OpenStreetMap`, `Wikidata`, `Vikipedi` ve `YouTube: ` ile başlayan kaynaklar sayılmaz.
- `basis` değeri `tek-yayin` ama `why` “Gitmeden bakılmalı.” ile bitmiyor.
- İsteğe bağlı alanda `null`, boş metin ya da boş dizi.
- Uzunluk sınırını aşan metin.
- `museumCard` var ama `fee` değeri `ucretli` değil.
- `registration` var ama `registered` değeri `false`.
- `ids` ya da `links` biçimi bozuk.
- Aynı bölümde aynı adı taşıyan iki kayıt. Türkçe büyük ve küçük harf farkına bakılmaz.
- Kaynak kütüğünde olmayan kaynak adı.
- Bir kaydın `sources` listesinde aynı adın iki kez geçmesi.
- Şemada olmayan alan adı; dosya düzeyinde, kayıtta ve iç nesnelerde (`registration`, `whereToBuy`, `links`, `ids`, `approx`).
- İlinin sınırı dışına düşen koordinat. Haritadaki sınırlar kaba olduğu için sınıra yaklaşık 10 km'ye kadar yakın nokta kabul edilir.
- `lat` ya da `lon` `null` değilken yazılan `approx`.
- `approx` içinde `lat`, `lon` ve `radius` dışında alan, bu üçünden eksik ya da sayı olmayan değer, 1–500 arasında tam sayı olmayan `radius`.
- `approx` noktasının Türkiye'nin ya da ilin sınırı dışında olması (il sınırında aynı pay geçerlidir) ya da beşten çok ondalık hane taşıması.
- `approx` taşıyan kaydın `sources` listesinde `OpenStreetMap` olmaması.

**Yalnızca düzey 2'de hata**
- Tek kaynaklı kayıt. `basis` yazan mekân bunun dışındadır; ona yukarıdaki yol kuralları uygulanır.
- Tescilli lezzette tescil künyesi (`registration.no` ve `registration.date`) yok. Künye yazıldıysa bu iki alan her düzeyde zorunludur.
- Nasıl ulaşılacağı yazmayan lezzet: bağlı mekân, `whereToBuy` ve `howToFind` alanlarının hiçbiri yok.
- `diger` türünde kayıt.
- Sınıf 1 ya da 2 kaynağı olmayan yer kaydı (3.2).

**Uyarı**
- Tek kaynaklı kayıt (düzey 1'de; aynı mekânlar bunun dışındadır).
- `diger` türünde kayıt (düzey 1'de).
- `hook` yok (düzey 2'de).
- `hook` kaydın adını içeriyor.
- Bir bölümde `mutlaka` etiketli kayıtlar dörtte biri aşıyor.
- Raf ömrü dolmuş; süre dosyanın `updatedOn` tarihine göre hesaplanır.
- Koordinatsız mekân.
- Sınıf 1 ya da 2 kaynağı olmayan yer kaydı (düzey 1'de; 3.2).
- Aynı dosyada birbirine 50 metreden yakın iki kayıt.
- Bölüm 4'teki abartı sözcüklerinden biri.

Kaynakların bağımsızlığını, mekân kaynaklarının tarihini, il başına mekân sınırını ve metnin özgünlüğünü doğrulayıcı denetlemez; bunlara incelemede bakılır. Yaklaşık konumda da sokağın tek sokak olduğu, mahallenin tuttuğu ve `radius` değerinin gerçekten en kötü sapma olduğu denetlenmez.
