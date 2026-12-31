# Türkiye Atlası · Kullanım notu

Türkiye Atlası 81 ilin gezilecek yerlerini, lezzetlerini ve mekânlarını telefonunda tutar; gittiğin yeri ve yediğin lezzeti işaretleyip not düşersin. Hesap yok, internet gerekmez, hiçbir yere veri gönderilmez.

## İçindekiler

- [Kurma ve güncelleme](#kurma-ve-güncelleme)
- [Ekranlar](#ekranlar)
- [Harita görünümü](#harita-görünümü)
- [Kayıt sayfasında ne var](#kayıt-sayfasında-ne-var)
- [İşaretleme ve not](#i̇şaretleme-ve-not)
- [Geziler ve listeler](#geziler-ve-listeler)
- [Kendi yerin](#kendi-yerin)
- [Başka uygulamadan yer alma](#başka-uygulamadan-yer-alma)
- [Kapandı notu](#kapandı-notu)
- [Sıralama](#sıralama)
- [Yarışma](#yarışma)
- [Damga, yıl ve hedef nasıl sayılır](#damga-yıl-ve-hedef-nasıl-sayılır)
- [Yakınımda ve konum izni](#yakınımda-ve-konum-izni)
- [Haritalar ve yol tarifi](#haritalar-ve-yol-tarifi)
- [Arama](#arama)
- [Görünüm](#görünüm)
- [Ana ekran widget'ı](#ana-ekran-widgetı)
- [Yardım ve tanıtım](#yardım-ve-tanıtım)
- [Paylaşma ve dışa aktarma](#paylaşma-ve-dışa-aktarma)
- [Yedek alma alışkanlığı](#yedek-alma-alışkanlığı)
- [Uygulamanın saklamadıkları](#uygulamanın-saklamadıkları)
- [Sorun olursa](#sorun-olursa)

## Kurma ve güncelleme
- Uygulama bir APK dosyasıyla gelir. APK, Android uygulamasının kurulum dosyasıdır. GitHub deposunun Releases sayfasından en yeni dosyayı (`turkiye-atlasi-….apk`) telefona indir ve dokun. Telefonda Android 8.0 ya da üstü ve 111 ya da daha yeni bir Android System WebView olmalı; Android 8 ve 9'da bu işi çoğu telefonda Google Chrome görür.
- İlk kurulumda Android, dosyayı açtığın uygulama (tarayıcı ya da Dosyalar) için “bilinmeyen uygulamaları yükle” iznini sorar; bir kez izin ver.
- Yeni sürüm çıkınca aynı şekilde indir ve “Güncelle”ye dokun. Her sürüm aynı imzayla gelir; imza, dosyanın aynı yerden geldiğini gösteren dijital mühürdür. İmza aynı kaldıkça güncelleme eskisinin üzerine kurulur, işaretlerin ve notların yerinde kalır.
- Hangi sürümde olduğunu Ayarlar'ın en altındaki “Sürüm” satırında görürsün. Altında derleme tarihi yazar; sürüm 90 günü doldurunca o satırda kaç günlük olduğu ve yenisinin çıkmış olabileceği yazar. Daha alttaki “Yeni sürüme bak” aynı deponun en yeni sürümünü tarayıcıda açar. Sayfadaki numara Ayarlar'dakinden büyükse yeni dosyayı indirip kur. Uygulama internete bağlanmadığı için yeni sürüm çıktığını bilmez, haber vermez.
- Haberdar olmak istersen deponun GitHub sayfasında “Watch”, “Custom”, “Releases” seçebilir (GitHub hesabı ister) ya da Obtainium adlı uygulamayı kullanabilirsin; ikisi de deponun README dosyasında anlatılır.
- İstersen (zorunlu değil) indirdiğin dosyanın SHA-256 özetini sürüm sayfasındaki özetle karşılaştırabilirsin. Özet, dosyanın parmak izidir; aynıysa elindeki, deponun yayımladığı dosyanın aynısıdır. Nasıl hesaplandığı README dosyasında yazar.
- **Telefonun kurulumu ya da güncellemeyi engellerse** uygulamayı silme, kayıtların da silinir. İlk iş yedek al; sonra uyarının ekran görüntüsünü alıp durumu bildir.
  - Nedeni Android'in yeni kuralı olabilir: Google, kendisine kayıtlı olmayan uygulamaların kurulmasını ve güncellenmesini kısıtlıyor. Kural 30 Eylül 2026'da Brezilya, Endonezya, Singapur ve Tayland'da, kurala katılan uygulama mağazalarından yapılan kurulumlarla başladı; dosyayı elle indirip kurmak o aşamada kapsam dışı. Google kuralı 2027'de bütün dünyaya yaymayı planlıyor, ayını söylemiyor. Türkiye için gün açıklanmadı.
  - Google'ın açıklamasına göre kuralın ulaştığı yerde kayıtsız uygulama yalnızca telefondaki “gelişmiş akış” açıkken ya da bilgisayardan geliştirici aracıyla (ADB) kurulup güncellenebilir. Bu yollar denenmedi, adımları burada yazmıyor.
  - Google'ın açıklamasında telefonda kurulu uygulamanın duracağı yazmıyor. Bu bilgi 28.12.2026 tarihlidir, kural değişebilir.

## Ekranlar
- **Yakınımda** (açılış ekranı): bulunduğun yere yakın yerler ve mekânlar, il sınırına bakmadan, yakından uzağa. Konum gelince yarıçap (5, 20, 50, 100 km) ve iki süzgeç çıkar: tür (Hepsi, Gezilecek, Mekânlar) ve durum (Hepsi, Gitmediklerim, İstediklerim).
  - “GÜNÜN KAYDI” 81 ilden seçilen bir yer ya da lezzettir: konum yokken ekranın başında, konum gelince sonuçların altında durur. Gün boyunca aynı kalır, konum vermesen de görünür.
  - Konum gelince “Liste” ve “Harita” düğmesi çıkar. Haritada küçük dolu nokta sensin, bir işaretin altında kalırsan yerini çevresindeki halka gösterir. Kesikli çizgi seçtiğin yarıçaptır; kayıtlar yakındaysa çizginin tamamı görünmeyebilir. Harita listedeki kayıtları gösterir; nasıl okunduğu “Harita görünümü” bölümünde.
  - Bulunduğun ilde haritada yeri olmayan mekân varsa sonuçların altında bunların sayısı ve ilin mekân listesine giden bağlantı durur; tür “Gezilecek” iken çıkmaz.
  - Konum izni ya da telefonun konumu kapalıysa ayarlara buradan geçersin; ayrıntısı “Yakınımda ve konum izni” bölümünde.
- **İller**: 81 il. Her ilin altında bölgesi ve kayıt sayısı, işaretlediğin varsa “2/62” gibi ilerleme yazar.
- **İl sayfası**: Gezilecek, Lezzetler, Mekânlar bölümleri ve “Gezilen 3/27 · Tadılan 2/21 · Mekân 1/14” satırı; İstediklerinde o ilden kayıt varsa sonuna “İstek 4” eklenir. Satırın altındaki çubuk ilin yüzdesidir: yalnızca gezdiğin yerlerden ve tattığın lezzetlerden hesaplanır, gittiğin mekânlar yalnızca satırda sayılır. Başında ilin neyiyle bilindiği, kısa tanıtımı ve “Ne zaman gidilir” satırı yazar. “Ne alınır” sekmesi el sanatlarını ve hediyelikleri, biliniyorsa nereden alınacağıyla birlikte listeler; bunlar işaretlenmez. Kaydı olmayan ilde sekme çıkmaz.
  - İlerleme çubuğunun altında damga satırı durur: “Damgaya 2 yer, 1 lezzet kaldı” ya da “Damgalandı · 14.11.2026”. Dokununca ilin pasaport sayfası açılır.
  - **Liste ve Harita**: Gezilecek ve Mekânlar'da listenin üstündeki düğmedir; bölümün kayıtlarını ilin haritasında gösterir. Seçimin öteki illerde de geçerlidir. Bölümün haritada yeri olan kaydı yoksa düğme çıkmaz. Nasıl okunduğu “Harita görünümü” bölümünde.
  - **İlçe**: Gezilecek ve Mekânlar'da listeyi tek ilçeye indirir, haritayı o ilçeye yaklaştırır. Seçeneklerde ilçenin kayıt sayısı yazar: “Palu (3)”. Bölümde tek ilçe varsa çıkmaz; lezzetlerin ilçesi yoktur.
  - **Sırala**: “Ada göre”, “Türe göre”, Gezilecek ve Mekânlar'da “İlçeye göre”, konum alındıysa “Yakından uzağa”. “Önerilen önce” önce “Mutlaka” kayıtlarını dizer; mekânların önceliği olmadığı için Mekânlar'da çıkmaz. Listeye uymayan seçenek çıkmaz; haritada sıra olmadığı için bu seçim orada görünmez.
  - İlçeye, türe ya da öneriye göre sıralayınca liste başlıklara bölünür. Mekânlar'da “Türe göre” kebapçıları, lokantaları, tatlıcıları ayrı başlıkta toplar; kendi eklediğin mekânın türü olmadığı için sonda, “Yeme içme” başlığındadır. “PALU · 1/3”, bölümün o ilçedeki üç kaydından birini işaretlediğini söyler.
  - Gezilecek ve Mekânlar'ın sonundaki “Kendi yerini ekle”, atlasta olmayan bir yer için form açar; ayrıntısı “Kendi yerin” bölümünde. Kaydetme kapalıyken bağlantı çıkmaz.
- **Liste satırı**: solda kaydın türünü gösteren simge durur; yerde ve lezzette kale, göl, çorba ya da tatlı bir bakışta ayrılır, mekânda simge yalnızca yeme içme ile satışı ayırır.
  - İl sayfasında, Yakınımda'da ve Yol üstü'nde adın altında etiketler yazar: “Mutlaka”, “Coğrafi işaretli” (lezzette), “Asırlık” (yüz yılını dolduran mekânda), “Kapandı” ya da “Geçici olarak kapalı”. Senin işaretlediğinde “Kapandı · senin notun” yazar. Kesin konumu bilinmeyip adresindeki sokağa göre yaklaşık gösterilen mekânda “yeri yaklaşık” yazar; Yakınımda'da ve Yol üstü'nde uzaklığı da “yaklaşık 2,3 km” biçimindedir. “Mutlaka” yalnızca yerlerde ve lezzetlerde vardır. Kapanan kayıt Yakınımda'ya ve Yol üstü'ne hiç girmez.
  - İl sayfasında lezzetin altında “Nerede yenir: …” satırı mekânları yazar; yeme içme yeri yoksa satır “Nereden alınır: …” olur, ikisi de yoksa çıkmaz.
  - İl sayfasında mekânın altında türü (“Kebapçı”, “Tatlıcı” gibi), ilçesi ve bağlı lezzetleri yazar. Konum alındıysa kesin konumu olan yer ve mekân satırlarında uzaklık da yazar; yeri yaklaşık mekânın uzaklığı kayıt sayfasında yazar.
  - Kendi yerinin satırı “Senin eklediğin” diye başlar.
  - Ara ve Defterim satırlarında yalnızca kapanma etiketi yazar; “GÜNÜN KAYDI” ve “YAKINDAKİ KAYITLAR” satırlarında hiç etiket yoktur. Ara'da, adında geçmeyen sonucun altında nerede bulunduğu yazar.
- **Kayıt ayrıntısı**: neden gidilir ya da ne olduğu, defterindeki durumu, yer ve mekânda harita düğmeleri ve yakındaki kayıtlar, kaynaklar, son doğrulama tarihi. Parçaları aşağıda, “Kayıt sayfasında ne var” bölümünde.
- **Harita**: en az bir kaydına “Gittim” ya da “Yedim” dediğin il kırmızıya boyanır, üstte “x/81 İL”. İstek ili boyamaz. Bir ile dokununca harita o ile ve komşularına yaklaşır.
  - Altında ilin ilerlemesi, haritadaki kayıt sayısı, “İl haritasını aç” ve “Türkiye'ye dön” durur. “İl haritasını aç” il sayfasını Gezilecek'in haritasıyla açar; seçili ile yeniden dokunmak da aynı işi yapar.
  - “KOMŞU İLLER” çiplerinden birine ya da haritada komşu ile dokununca o ile geçersin. Haritada küçük kalan ile (Yalova, Kilis gibi) önce büyük bir komşusunu, sonra çipini seçerek ulaşmak kolaydır.
  - Haritanın altında, boyalı ilin varsa “Haritamı paylaş” çıkar; bir ile yaklaşınca görünmez. “Rotam” ve “Yol üstü” satırları onun altındadır.
- **Rotam** (Harita sekmesindeki satırdan ya da Defterim'de “İstediklerim”in başındaki “Rotam (6 durak)” bağlantısından): İstediklerindeki yerleri ve mekânları bir rotaya dizer. Yolu ve süreyi hesaplamaz; onu Google Haritalar yapar. Defterim'deki bağlantı en az bir isteğin varken çıkar; rota boşken yalnızca “Rotam” yazar.
  - **Durak ekleme**: “İstediklerimden durak ekle” alttan bir sayfa açar; üstte rotadaki duraklar, altında isteklerin il il durur. “Ekle” ve “Çıkar” hemen uygulanır. Rota en çok 30 durak alır. Lezzet, kesin konumu olmayan kayıt (yeri yaklaşık mekân da) ve kapandı dediğin kayıt durak olamaz.
  - **Sıra**: duraklar toplam kuş uçuşu uzaklık kısa kalacak biçimde kendiliğinden dizilir. Satırdaki oklarla sırayı değiştirebilirsin; ondan sonra eklediğin durak sona gelir. “Yeniden sırala” rotayı baştan dizer.
  - **“Başlangıç”**: “Bulunduğum yer” seçiliyken sıra, konum alındıysa senden, alınmadıysa ilk duraktan başlar. “İlk durak” rotanın başındaki durağı yerinde tutar.
  - **“Geziye taşı”** durakları seçtiğin geziye ya da “Yeni gezi” ile açtığın geziye geçirir; Rotam boşalır. 30 durağı aşacak gezi seçilemez. Farkı: Rotam tek rotadır ve yedeğe girmez, gezinin rotası geziyle birlikte defterdedir ve yedeğe girer.
  - Gittiğin durak rotada kalır; “Gidilenleri çıkar” hepsini birden çıkarır. “Harita” durakları numaralarıyla gösterir; aralarındaki kesikli çizgi yalnızca sırayı anlatır.
- **Yol üstü** (Harita sekmesinde, “Rotam”ın altında): “Nereden” ve “Nereye” illerini seçince yol boyunca haritada yeri olan, kapanmamış yerleri ve mekânları il il, yol sırasıyla listeler; lezzet girmez. Güzergâh yaklaşıktır: il merkezlerini düz çizgiyle birleştirir, gerçek yolu izlemez. Yazan kilometreler de bu çizginindir; süre hesaplanmaz.
  - Aradaki illeri uygulama önerir. Geçmeyeceğin ile dokununca il çıkar, “İl ekle” seçtiğin ili güzergâhı en az uzatan yere koyar, “Öneriye dön” öneriyi geri getirir.
  - “Güzergâha yakınlık” 10, 25 ya da 50 km'dir. Satırdaki “81. km · güzergâhtan 1,4 km”, kaydın çizginin kaçıncı kilometresinde ve çizgiden ne kadar uzakta olduğunu söyler.
  - Tür ve durum çipleri, “Liste” ve “Harita” Yakınımda'daki gibi çalışır; seçimleri birbirini etkilemez. Buradaki haritada kesikli çizgi yarıçap değil, güzergâhtır.
- **Defterim**: iki bölüm. “Gittiklerim” gittiğin yer ve mekânları, yediğin lezzetleri son tarih, puan ve notla, tarihi bilinmeyenler en sonda; “İstediklerim” gitmek ve tatmak istediklerini gösterir; en az bir isteğin varsa başında rotana giden bağlantı durur. Tür çipleri (Hepsi, Gezilecek, Lezzetler, Mekânlar) ikisini de süzer. Üstte beş sayaç: Yer, Lezzet, Mekân, İl, İstek. Listenin altında son yedeğin durumu yazar (yedek gecikince sayaçların üstüne çıkar), en altta da “Yedek al ve geri yükle” bağlantısı durur.
  - Sayaçların altındaki altı kutu “Pasaport”u, “İstatistik”i, bu yılın özetini, “Geziler”i, “Listelerim”i ve “Yarışma”yı açar. Kutularda damga sayın, kaydın olan yıl sayısı, bu yılki yeni il sayın, gezi ve liste sayın, yarışmadaki en iyi sonucun yazar.
  - **“BUGÜN GEÇMİŞTE”**: önceki yıllarda tam bugünün gününde gittiklerin. İlk üçü görünür, kalanı düğmeyle açılır. Öyle bir kaydın yoksa bölüm çıkmaz.
- **Pasaport** (Defterim'deki kutudan): 81 il, bölge bölge. Damgalı ilde damganın tarihi, başladığın ilde “Yer 3/5” ve “Lezzet 1/3” yazar; atlasta hiçbir kaydına gitmediğin ilin çerçevesi soluktur. Kendi eklediğin yer pasaporta sayılmaz. Tarihsiz damganın altında “Tarihi bilinmiyor” yazar. “Eşiği değiştir” damga için kaç yer ve kaç lezzet gerektiğini seçtirir.
- **İlin pasaport sayfası** (Pasaport'ta ile, il sayfasında damga satırına dokununca): ilin büyük damgası ya da boş çerçevesi. “DAMGA İÇİN” kaç yer ve lezzet işaretlediğini, kaç tane gerektiğini yazar. Altında “İLK GİDİŞİN” ve o ildeki bütün kayıtların durur.
- **İstatistik** (Defterim'deki kutudan): kayıtların yıllara, yer ve lezzet türlerine göre dağılır; “BÖLGELERE GÖRE GİTTİĞİN İL” ise kayıtları değil, her bölgede gittiğin il sayısını gösterir; sonda en çok kaydın olan beş il yazar. Yıla dokununca yılın özeti, ile dokununca ilin pasaport sayfası açılır.
  - Türlerde “9/105” gibi iki sayı görürsün: ilki senin gittiğin, ikincisi atlastaki sayıdır. Kale satırındaki 105, atlastaki kale sayısıdır; Türkiye'deki bütün kalelerin sayısı değildir.
  - Yılların altındaki “Tarihi bilinmeyen” satırı, tarihini yazmadığın ziyaretlerin kayıtlarını sayar.
- **Yıl özeti** (Defterim'deki yıl kutusundan ya da İstatistik'teki yıldan): yılın hedefi, gittiğin illerin haritası, yer, lezzet, mekân ve gezi günü sayısı, o yıl kazandığın damgalar, yılın ilk ve son kaydı, “EN YÜKSEK PUANLARIN” (4 ve 5 puan verdiklerin, en çok beş) ve aylar. Üstteki çiplerle yıl değiştirirsin.
  - **Hedef**: “Hedef koy” ile o yıl için “Yeni il”, “Yeni yer” ve “Yeni lezzet” sayısı seçersin; birini koyman yeter. İl birer, yer ve lezzet beşer artar. Hedefe varınca “Hedef tamam” yazar. Uygulama hedefi hatırlatmaz.
  - Hedef bu yıla ve gelecek yıla konur; gelecek yılın çipi aralıkta çıkar. Geçmiş yıla hedef konmaz, koyduğun hedefin sonucu kalır.
  - O yıl kaydın varsa en alttaki “PAYLAŞ” bölümü yılın kartını, harita noktalarını ve kitabını açar; noktalar için en az bir yer ya da mekân gerekir, ayrıntısı “Paylaşma ve dışa aktarma” bölümünde.
- **Geziler** (Defterim'deki kutudan): “Çizelge” gezilerini yıl yıl listeler, planladıkların üsttedir. Geziye bağlı olmayan günlerin de kendi tarihleriyle durur; satıra dokununca tarihleri dolu yeni gezi formu açılır. Gezi sınırı dolduysa, kaydetme kapalıysa ya da o günlerin bütün ziyaretlerinde “Hiçbiri” seçiliyse satır açılmaz. Tarihi yazılmamış geziler en altta, “TARİHİ YAZILMAMIŞ” başlığındadır. En çok 200 gezi eklenebilir.
  - **Yeni gezi**: ad yaz, istersen başlangıç, bitiş ve not ekle, “Kaydet”e dokun. Form o günlerde kaç ziyaretin olduğunu, başka bir geziyle çakışan günü ve o günlerin hangi geziye gireceğini söyler. Yazıp kaydetmeden çıkarsan önce sorar.
  - **Takvim**: kaydın olan gün dolu dairedir, gezi gününün altında çizgi vardır. Güne dokununca o günün kayıtları altta açılır. Tarihi bilinmeyen kayıtlar takvimde görünmez.
- **Gezi sayfası**: gezinin tarihi, sayaçları, notu, rotası ve gün gün kayıtları. “Düzenle” adını, tarihlerini ve notunu değiştirir, “Geziyi sil” de oradadır. Geziye neyin girdiği “Geziler ve listeler” bölümünde.
  - **Gezinin rotası**: “Rota kur” ya da “Rotayı aç” ile açılır; Rotam gibi çalışır, durakları İstediklerinden seçersin. Her gezinin kendi rotası olur.
  - Kaydı olan gezinin sonundaki “PAYLAŞ” bölümü gezinin kartını, harita noktalarını ve kitabını açar; noktalar için en az bir yer ya da mekân gerekir.
- **Listelerim** (Defterim'deki kutudan): kayıtlarını “Çocuklarla” gibi, adını ve rengini kendin seçtiğin listelerde toplarsın. En çok 50 liste, bir listede en çok 500 kayıt olur. Listeye dokununca kayıtları il il açılır.
  - “HAZIR LİSTELER”deki “Tekrar giderim”, “Tekrar gider miyim?” ve “Tekrar yer miyim?” sorularına “Evet” dediğin kayıtları kendiliğinden toplar; “Kendi yerlerin” eklediğin yerleri gösterir. Hazır listeler düzenlenmez ve silinmez.
  - “SIRALAMALARIN”, bir türde gittiklerini iyiden kötüye dizdiğin sıralamalardır; kendi listenin sıralaması ise listenin satırında “sıralı” diye belirtilir. Nasıl yapıldığı “Sıralama” bölümünde.
- **Yarışma** (Defterim'deki kutudan): atlasın kayıtlarından 10 soru; ayrıntısı “Yarışma” bölümünde.
- **Ara** (sağ üstteki büyüteç) ve **Ayarlar** (yanındaki dişli) ekranların üst köşesinden açılır. Ara'da büyüteç yoktur. Dişli şu ekranlarda yoktur: Ayarlar, “Eski kopyalar”, “Nasıl kullanılır”, “Sık sorulanlar”, “Kaynaklar ve lisanslar” ve “Yenilikler”. Ara'da yazmadan önce son aramaların, “BU AY” ve “Şansıma” durur; ayrıntısı “Arama” bölümünde. Ayarlar'da sırayla “YEDEK”, “DIŞA VE İÇE AKTAR”, “GÖRÜNÜM”, “ANA EKRAN”, “YARDIM”, “KAYNAKLAR”, “Yenilikler” ve “SÜRÜM” durur. Saklanan eski kopyan varsa “YEDEK”te “Eski kopyalar” bağlantısı da çıkar.
- **Yenilikler** (Ayarlar'da, “SÜRÜM” satırının üstünde): her sürümün veri tarihi, yeni ve güncellenen kayıt sayısı, kısa notları.
- Defterin ya da İstediklerin boşken, Yakınımda'da konum vermeden önce ve Ara'da sonuç çıkmayınca ekranda küçük bir çizim durur.

## Harita görünümü
İl sayfasındaki, Yakınımda'daki, Rotam'daki, gezi rotasındaki ve Yol üstü'ndeki harita, atlasın içindeki sınır çizimidir: ilçe sınırları, geniş alanda il sınırları ve üstünde kayıtlar görünür. Sokak ve yol göstermez, internetsiz çalışır.
- **İğne** tek kayıttır, içindeki simge türünü gösterir. Boş daire gitmediğin, köşesinde nokta olan daire İstediklerindeki, dolu daire gittiğin kayıttır. Yeri yaklaşık mekânın iğnesi daire değil, köşeleri yuvarlatılmış karedir; boş, köşesi noktalı ve dolu halleri aynı anlama gelir. Küme her zaman dairedir; dokununca liste açılırsa yeri yaklaşık olan mekânın satırında “yeri yaklaşık” yazar. Rotam'da ve gezi rotasında simgenin yerinde durağın numarası yazar. Dokununca haritanın altında “SEÇİLİ KAYIT” satırı çıkar; satıra dokununca kayıt açılır.
- **Küme** birbirine yakın kayıtlardır; içindeki sayı kaç kayıt olduğunu söyler; rotada ise “1+” gibi, ilk durağın numarası yazar. Dokununca harita o kayıtlara yaklaşır. Aralarında 300 metre bile yoksa harita yaklaşmaz, altta “Bu noktada 3 kayıt” gibi bir liste açılır.
- **Uzaklaş** bir adım geri, “Tüm il” (öteki haritalarda “Tümünü göster”) başa döner. “Tüm il” ilçe seçimini de kaldırır. Harita parmakla kaydırılmaz, iki parmakla büyütülmez. Telefonun geri tuşu yaklaşmayı geri almaz, önceki ekrana döner.
- Üstteki satır görünen kayıtları ve işaretleri sayar: “27 KAYIT · 5 İŞARET”. Sol alttaki çubuk ölçektir.
- **Haritada yeri yok (2)** (il sayfasının haritasında): kesin konumu da yaklaşık konumu da olmayan kayıtların sayısıdır; dokununca listeleri açılır.

## Kayıt sayfasında ne var
Bir parça yalnızca bilgisi varsa görünür. “YAKINDAKİ KAYITLAR”, kaynaklar, “Yeniden doğrulanacak”, listelerin, kapandı notu ve “Hata bildir” bütün illerde var. Tescil künyesi, ücret ve Müzekart bilgisi, rozetler, “Geçici olarak kapalı” etiketi ve il sayfasındaki “Ne zaman gidilir” de her ilde çıkabilir. “Nerede yenir” ve “Ne yenir” yalnızca atlasta birbirine bağlı lezzet ve mekân varsa görünür; birkaç ilde henüz yok. İl sayfasının başındaki tanıtım yazıları 81 ilin hepsinde var. Künye şeridindeki en iyi aylar, gezme süresi, çocukla uygunluk ve erişim ise az sayıda yerde yazılı.
- **Rozetler**: uluslararası bir listeye girmiş kaydı ve ili gösterir; kayıtta adın altında “Avrupa Birliği'nde tescilli”, “Slow Food'un Nuh'un Ambarı listesinde”, “Jeopark alanında” ya da “Turizm köyü seçilmiş”, il sayfasının başında “Gastronomi şehri” ya da “İlde jeopark var” yazar. Adın altında “Mutlaka”, “Vakit varsa”, “Meraklısına” ve “Asırlık” etiketleri de görünür.
- **Kanca**: adın altında, neden gidildiğini ya da neden tadıldığını söyleyen eğik yazılı tek cümle.
- **Künye şeridi** (yerde): en iyi aylar, gezme süresi, ücretli mi, Müzekart geçer mi, çocukla uygun mu, erişim kolay mı. Ücretin tutarı ve açılış saati yazmaz.
- **Lezzet bölümleri**: ana malzemeler, köken ve adın öyküsü, ne zaman yenir, nasıl yenir, çeşitlemeler. Coğrafi işaretli lezzette “TESCİL KÜNYESİ” tescil türünü, numarasını, tarihini, coğrafi sınırını, ürün grubunu ve yazıldıysa sahibini gösterir.
- **Lezzete nasıl ulaşılır**: “Nerede yenir” lokantaları, “Nereden alınır” satış yerlerini, “Nasıl bulunur” ise bir adres yoksa izlenecek yolu yazar. Mekânda bunun karşılığı “Ne yenir”, satış yerinde “Ne alınır”dır; atlastaki bir lezzete bağlanmayan mekânda bu bölüm çıkmaz.
- **Defter ve harita**: “DEFTER” bölümünde işaret düğmeleri ya da ziyaretlerin durur. Yerde ve mekânda onun altında “Haritalar'da aç” ve “Yol tarifi” gelir; “Başka harita uygulamasında aç” yalnızca kaydın kesin konumu biliniyorsa çıkar. Yeri yaklaşık mekânda, konumun alındıysa uzaklık “Kuş uçuşu yaklaşık 2,3 km” diye yazar ve altında yerin adresindeki sokağa göre yaklaşık gösterildiği belirtilir. Mekânın adresi biliniyorsa “ADRES” de yazar.
- **Listelerin**: kaydın girdiği listeler durur. “Listeye ekle” ya da “Listelerini düzenle” kaydı listelere ekleyip çıkardığın sayfayı açar; yeni listeyi de oradan açabilirsin.
- **Yakındaki kayıtlar** (yerde ve mekânda): o kayda kuş uçuşu 25 km içindeki en yakın beş yer ve mekân, il sınırına bakmadan. Uzaklık senden değil, açtığın kayıttan ölçülür. Altındaki “Merkez ilçesinde 26 kayıt daha” gibi bağlantı, Ara'yı o ilçenin yer ve mekânlarıyla açar.
- **Kaynaklar**: altı çizili kaynak adına ya da kaydın bağlantısına dokununca sayfası tarayıcıda açılır.
- **Yeniden doğrulanacak**: bilginin son doğrulanmasının üzerinden uzun süre geçtiğini söyler (mekânda 6 ay, müzede ve ücretli yerde 12 ay, ötekilerde 24 ay). Gitmeden önce sor.
- **Hata bildir**: tarayıcıda GitHub'ın bildirim sayfasını açar; ilin ve kaydın adı hazır gelir, sorunu sen yazıp gönderirsin. Göndermek için GitHub hesabı gerekir. Defterinden ya da konumundan hiçbir şey eklenmez.
- **Kendi eklediğin yerde** “Senin eklediğin” etiketi, notun ve “Düzenle” durur; kaynak, doğrulama tarihi ve “Hata bildir” yoktur.

## İşaretleme ve not
- Listede satırın sağındaki daire kaydın durumunu gösterir: boş daire işaretsiz, ortası noktalı daire İstediklerinde, onay işaretli dolu daire gidilmiş ya da yenmiş.
- Daireye dokununca alttan işaret sayfası açılır:
  - **İşaretsiz kayıt**: “Gittim” (lezzette “Yedim”) ve “Gitmek istiyorum” (lezzette “Tatmak istiyorum”).
  - **İstediklerindeki kayıt**: “Gittim” ya da “Yedim” ve “İstekten çıkar”. Gittiğin kayıt İstediklerinden kendiliğinden çıkar.
  - **Gidilmiş kayıt**: “Bir ziyaret daha ekle” ve “Kaydı aç”.
- Kayıt sayfasından da işaretlersin: ziyaretin yokken “DEFTER” bölümünde “Gittim” (“Yedim”) ile “Gitmek istiyorum” (“Tatmak istiyorum”) durur; kayıt istekliyse ikinci düğme “İstekten çıkar” olur ve isteğin tarihi yazar.
- “Gittim” ya da “Yedim” deyince ziyaret o an bugünün tarihiyle kaydedilir ve formu açılır: tarih, puan (5 üzerinden), kiminle, lezzette nerede, not. Hepsi isteğe bağlıdır ve kendiliğinden kaydedilir; “Bitti” yalnızca sayfayı kapatır. Seçili puana yeniden dokunursan puan silinir.
- Lezzette “NEREDE” için atlasta o lezzete bağlı mekânlardan birini seçebilir ya da kendin yazabilirsin. Mekân seçince “Mekânı da Gittim olarak işaretle” kutusu açık gelir; mekân, sayfa kapanınca aynı tarihle işaretlenir. İstemezsen kutuyu kapat. Mekân o tarihte zaten işaretliyse kutu çıkmaz. Lezzetin tarihi bilinmiyorsa kutu yalnızca mekâna hiç gitmediysen çıkar.
- Aynı kayda yeniden gidince “Bir ziyaret daha ekle” ya da kayıt sayfasında “Yeni ziyaret ekle” de; her ziyaretin tarihi, puanı ve notu ayrı durur.
- **Tarihini bilmediğin ziyaret**: formda tarihin altındaki “Tarihini hatırlamıyorum”a dokun. Tarih alanı boşalır ve bu seçenek seçili görünür; kayıt sayfasında o ziyaret “Tarihi bilinmiyor” diye yazar. Neye sayıldığı aşağıda, “Damga, yıl ve hedef nasıl sayılır” bölümünde.
  - Eski bir gezinin tarihi yanlışsa kayıt sayfasında o ziyarete dokun; doğru tarihi seç, bilmiyorsan “Tarihini hatırlamıyorum”a dokun. Eski kayıtların tarihini uygulama kendiliğinden değiştirmez.
  - Yanlışlıkla dokunduysan form açıkken bir daha dokun, tarih geri gelir. Ama form kapandıktan sonra silinen tarih geri gelmez; yeniden kendin seçmen gerekir.
- **Kayıt sayfasındaki “DEFTER” bölümü** bütün ziyaretleri yeniden eskiye listeler, tarihi bilinmeyenler sondadır. Düzeltmek için ziyarete dokun. Silmek için aynı formda “Ziyareti sil”, sonra “Sil”; son ziyaret de silinirse kayıt işaretsiz olur.
- Aynı bölümde “Tekrar gider miyim?” (lezzette “Tekrar yer miyim?”) sorusuna “Evet” ya da “Hayır” diyebilirsin. Mekân sayfasında “BURADA YEDİKLERİN”, o mekânı seçtiğin lezzetleri gösterir.
- **Kutlama**: işaretlediğin kayıtla bir ilin damgası tamamlanırsa, işaret sayfası kapanınca alttan “Gaziantep tamam” gibi bir sayfa açılır ve damga basılır. “Pasaport sayfasını aç” ile ilin sayfasına gider, “Kapat” ile kaldığın yerde kalırsın. Kutlama uygulama açılırken, eşiği değiştirince ya da yedeği geri yükleyince çıkmaz.
- **Geri al**: işaretleme, ziyaret ekleme ya da silme ve istek değişikliğinden sonra altta 6 saniye “Geri al” çubuğu durur; işaret sayfası açıksa süre sayfa kapanınca, kutlama açılırsa o da kapanınca başlar. Yalnızca son işlem geri alınır.

## Geziler ve listeler
- **Ziyaret geziye kendiliğinden girer**: tarihi hangi gezinin günlerine düşüyorsa o gezidedir. Geziye tek tek kayıt eklemezsin; tarihleri yazman yeter. Tarihleri olmayan geziye yalnızca elle bağladığın ziyaretler girer.
- **Geziyi elle seçmek**: kayıt sayfasında ziyarete dokun, formdaki “GEZİ” alanından başka bir gezi seç. Tarihi bir geziye düşen ziyarette “Hiçbiri” onu geziden çıkarır; ziyaret Gittiklerim'de durur. “(tarihe göre)” yazan seçenek yeniden tarihe bırakır; tarihi hiçbir geziye düşmeyen, elle bağladığın ziyareti böyle ayırırsın. Hiç gezin yoksa alan çıkmaz.
- **Tarihini bilmediğin ziyaret** için gezi sayfasında günlerin altındaki “Tarihsiz ziyaret ekle”ye dokun; “Ekle” ve “Çıkar” hemen uygulanır. Defterinde öyle bir ziyaret yoksa düğme çıkmaz.
- **Çakışan geziler**: bir ziyaret tek geziye girer. Aynı gün iki gezideyse geç başlayan gezi alır; aynı gün başladılarsa erken biten.
- **Geziyi silince** adı, tarihleri, notu ve rotası silinir; ziyaretlerin, puanların ve notların durur. Sildiğin gezi geri gelmez.
- **Listeye eklemek** kaydı işaretlemez, İstediklerine de koymaz. Listeyi silince kayıtların ve ziyaretlerin durur, yalnızca liste ve varsa sıralaması silinir. Bir kayıt birden çok listede olabilir.

## Kendi yerin
Atlasta olmayan bir yeri ya da mekânı kendin ekleyebilirsin. Yalnızca senin defterinde durur, atlasa eklenmez. Kendi lezzetin eklenemez.
- **Ekleme**: il sayfasında Gezilecek ve Mekânlar'ın, Listelerim'de “Kendi yerlerin”in sonundaki “Kendi yerini ekle”ye dokun. Ara'da sonuçların altındaki “Kendi yerin olarak ekle” yazdığın adı forma taşır. En çok 500 yer eklenebilir.
- **Form**: “Gezilecek yer” ya da “Mekân” seç, adını yaz, ilini seç, “Kaydet”e dokun. İlçe, tür, not ve haritadaki yeri isteğe bağlıdır. Kaydetmeden başka ekrana geçersen yazdıkların uygulama açık kaldıkça durur.
- **Oradaysan**: “Bulunduğum yeri yaz”a dokun. Form konumu yalnızca o zaman ister, gerekirse Android izin sorar. Koordinatın yanında yaklaşık kaç metre yanılabileceği yazar; kabaysa açık havada yeniden dokun. İzin ya da konum kapalıysa formda da “Ayarları aç” ya da “Konum ayarlarını aç” çıkar. Nokta seçtiğin ilden başka bir ilde görünüyorsa form uyarır.
- **Orada değilsen**: Google Haritalar'da yere uzun bas, çıkan koordinatı kopyala, forma dönüp yapıştır. “38.44512, 39.31240” gibi yazılır. Haritalar bağlantısı yapıştırırsan açılamaz, çünkü uygulamanın internet izni yok.
- **Nokta ne zaman saklanır**: yalnızca formda “Kaydet”e ya da içe alırken “ekle”ye basınca, o yerin bilgisi olarak defterine yazılır ve yedeğe girer. “Konumu sil” deyip yeniden kaydedersen ya da yeri silersen defterinden kalkar; daha önce aldığın yedek dosyalarında durur.
- **Neye sayılır**: “Gittim” deyince Defterim'in sayaçlarına, haritada ilin boyanmasına, yıl özetine, hedefe ve gezilere sayılır. Listelere ve sıralamaya girebilir.
- **Neye sayılmaz**: damgaya, il sayfasındaki “Gezilen 3/27” ilerlemesine ve İstatistik'teki yer türü oranlarına. “GÜNÜN KAYDI”, “BU AY”, “Şansıma” ve yarışmanın soruları da yalnızca atlasın kayıtlarındandır.
- **Haritadaki yeri yazılmamışsa** Yakınımda'da ve Yol üstü'nde çıkmaz, rotaya giremez; il sayfasında, Ara'da ve Defterim'de durur. Sonradan “Konumu sil” dersen rotalarından da çıkar.
- **Düzenleme ve silme**: yerin sayfasında “Düzenle”ye dokun; “Bu yeri sil” formun sonundadır. Silince ziyaretleri, puanı ve notu da silinir, geri gelmez.

## Başka uygulamadan yer alma
Başka bir harita uygulamasında biriktirdiğin noktaları topluca kendi yerlerine ekleyebilirsin. O uygulamada noktalarını GPX dosyası olarak dışa ver, sonra Ayarlar'dan “Dışa ve içe aktar”ı aç, en alttaki “İÇE AL” bölümünde “GPX dosyası seç”e dokun.
- **Hangi biçim**: yalnızca GPX. Birçok harita ve yürüyüş uygulamasının ortak dosyasıdır. Bu uygulamanın “Noktaları paylaş” ile verdiği dosya da alınır, ama yedeğin yerini tutmaz; ayrıntısı “Paylaşma ve dışa aktarma” bölümünde. Dosya en çok 2 MB, içindeki nokta en çok 2.000 olabilir.
- **Ne alınır, ne alınmaz**: noktanın adı ve yeri alınır, ilini ve ilçesini uygulama bulur. Rotalar, izler, notlar, tarihler ve bağlantılar alınmaz; ziyaret, puan ya da istek eklenmez.
- **Seçme**: dosyayı seçmek deftere bir şey yazmaz, önce noktaların listesi açılır. İstediklerini işaretle, “Gezilecek yer” ya da “Mekân”ı seç, “9 yeri ekle” gibi sayıyı yazan düğmeye dokun. Seçtiğin tür hepsine uygulanır ve sonra değiştirilemez. Adını, notunu ve gezilecek yerin kale ya da müze gibi türünü sonra her yerin kendi sayfasında değiştirirsin.
- **Benzer noktalar**: atlasta ya da kendi yerlerinde aynı ilde aynı adlı bir kayıt veya 200 metre içinde bir yer ya da mekân varsa satırda yazar ve nokta seçili gelmez. İstersen yine de seçebilirsin.
- **“Sınırda; ilini kontrol et”** yazan nokta kıyıda, adada ya da ülke sınırının ötesinde olabilir; ili yakınlığa göre yazılır. O da seçili gelmez. Türkiye'nin dışındaki nokta eklenemez.
- **Geri alma**: ekledikten sonra çıkan “Bu 9 yeri geri al” gibi bir düğme eklediklerini siler. Arada düzenlediğin, işaretlediğin, listeye ya da rotaya koyduğun yer kalır. O ekrandan çıktıysan aynı “İÇE AL” bölümündeki “Son eklediğin 9 yeri gör” seni düğmeye götürür. İkisi de sen yeni bir dosya seçene, yedek geri yükleyene ya da uygulama kapanana kadar durur; geri alınabilecek yer kalmadıysa çıkmaz. “Eski kopyalar” ekranından geri yüklemek de ikisini kaldırır.
- **Nerede durur**: eklenen yerler noktalarıyla birlikte defterine yazılır ve yedeğe girer; elle eklediklerinle birlikte en çok 500 yerdir. Dosyanın kendisi ve adı saklanmaz.
- **KML neden alınmaz**: Google My Maps haritalarını KML ve KMZ olarak verir, GPX vermez. İçlerindeki noktalar Google'dan gelmiş olabilir; Google'ın koordinatları topluca saklanmasın diye bu iki biçim açılmaz.

## Kapandı notu
- Kapandığını gördüğün yerin ya da mekânın sayfasının sonunda “Kapandı olarak işaretle”ye dokun. Hemen uygulanır; “Kapandı işaretini kaldır” geri alır.
- **Artık önerilmez**: Yakınımda, “Nerede yenir”, “YAKINDAKİ KAYITLAR”, Yol üstü, “GÜNÜN KAYDI”, “BU AY” ve “Şansıma” onu göstermez, rotaya eklenemez.
- **Yerinde kalır**: il sayfasında, Ara'da, Defterim'de, gezilerinde ve listelerinde “Kapandı · senin notun” etiketiyle durur. Ziyaretlerin, puanların, sayıların ve damgaların değişmez.
- Rotandaki bir durağı kapandı diye işaretlersen durak rotada görünmez olur; rotayı bir kez daha değiştirince tümüyle çıkar.
- Not yalnızca sende durur. Atlasın düzelmesi için aynı sayfadaki “Hata bildir”i kullan.

## Sıralama
- **Başlama**: Listelerim'de “Yeni sıralama”ya dokun; kaleler ya da tatlılar gibi bir tür veya kendi listeni seç. Listenin sayfasındaki “Sırala” da aynı işi yapar. Aynı türden, gittiğin ya da yediğin en az iki kayıt gerekir.
- Gittiklerinin hepsi yer, hepsi lezzet ya da hepsi mekân olan liste sıralanır; karışık listede “Bu listede birden çok tür var.” yazar.
- **Sorular**: “Hangisi daha iyiydi?” iki kaydı gösterir, birini seç. “Eşit” dersen yeni kayıt ötekinin hemen altına girer. “2. SORU, EN ÇOK 3”, o kaydın en çok üç soruda yerini bulacağını söyler.
- **“Sonra devam et”**: yerini bulan kayıtlar saklanır. Yarım kalan kaydın soruları sonra baştan sorulur.
- **Sonuç**: “İLK 10” ve daha çoksa “Hepsini göster”. Sonradan gittiklerin “3 kayıt sırada değil” diye yazar; “Sıralamaya devam et” onları sorar. “Yerini yeniden sor” bir kaydı sıradan çıkarıp yeniden sorar.
- Puanın sırayı, sıra da puanını değiştirmez. “Sıralamayı sil” yalnızca sırayı siler.

## Yarışma
- Bir turda 10 soru vardır, her birinin dört seçeneği; süre yoktur. “Bu lezzet hangi ilin?”, “Bu yer hangi ilde?” ve il çizimine bakılan “Bu biçim hangi il?” karışık gelir.
- “Bütün Türkiye” bütün illeri, “Gittiğim iller” yalnızca gittiklerini sorar; ikincisi gittiğin il 10 olunca açılır.
- **Doğru yanıt, tescilin ve atlasın ilidir.** Bir lezzet başka illerde de bilinebilir. Yanlış bulduğun bir bilgi varsa kaydın sayfasındaki “Hata bildir”i kullan.
- Çizim sorusunun yerine “Bu soruyu geç” ile başka soru gelir. Tur bitince sorulan kayıtlar listelenir; yer ve lezzet satırındaki daireden İstediklerine ekleyebilirsin; il çizimi sorusunun satırı il sayfasına götürür.
- Yarım bıraktığın tur uygulama açık kaldıkça bekler. En iyi sonucun telefonda saklanır, yedeğe girmez.

## Damga, yıl ve hedef nasıl sayılır
- **Damga**: bir ilde 5 yere gidip 3 lezzet tadınca basılır. Mekânlar, kendi eklediğin yerler ve “Ne alınır” kayıtları sayılmaz. İlde o kadar kayıt yoksa olanların hepsi yeter.
- **Eşik**: Pasaport'taki “Eşiği değiştir” ile yer 3, 5 ya da 10, lezzet 1, 3 ya da 5 olur; bütün illerde aynıdır. Eşiği yükseltince bazı damgalar kalkabilir, eski sayısına döndürünce aynı tarihle geri gelir.
- **Damganın tarihi** gereken sayıya ulaştığın gündür: 5 yer ve 3 lezzette, beşinci yere ilk gidişinle üçüncü lezzeti ilk yiyişinden geç olanı. Tarihi bilinmeyen kayıtlar en eski sayılır; gereken sayı yalnızca onlarla dolduysa damga tarihsizdir.
- Damga ayrıca saklanmaz, her seferinde defterinden hesaplanır. Bir ziyareti silersen ya da tarihini değiştirirsen damga kalkabilir ya da tarihi değişebilir.
- **Yılın sayıları** o yıl tarihli ziyareti olan farklı kayıtlardır: aynı yere bir yılda iki kez gitmek bir sayılır, iki ayrı yılda gitmek iki yılda da sayılır. Gezi günü, ziyaret yazdığın farklı günlerin sayısıdır.
- **Yeni il**, ilk kaydı o yıl olan ildir; ilk kayıt yer, lezzet ya da mekân olabilir. İlde tarihi bilinmeyen bir ziyaretin varsa o il hiçbir yılda yeni sayılmaz.
- **Yeni yer ve yeni lezzet** ilk kez o yıl gittiğin yer, ilk kez o yıl yediğin lezzettir. Hedefin yalnızca yenileri sayar. Tarihi bilinmeyen bir ziyareti de olan kayıt hiçbir yılda yeni sayılmaz.
- **Tarihi bilinmeyen ziyaret** damgaya ve toplamlara sayılır; yıllara ve hedefe sayılmaz. “BUGÜN GEÇMİŞTE”de de çıkmaz.

## Yakınımda ve konum izni
- “Konumu kullan”a dokununca Android izin sorar; “Uygulamayı kullanırken”i seç. Konum yalnızca uygulama açıkken kullanılır; mesafeler, haritadaki yerin, Rotam'ın sırası ve Yol üstü'nün ilk “Nereden” ili ondan bulunur.
- Konumun saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır. O nokta formda “Kaydet”e ya da içe alırken “ekle”ye basınca defterine yazılır; ayrıntısı “Kendi yerin” bölümünde.
- Mesafeler kuş uçuşudur. İl sayfasında Gezilecek ve Mekânlar, konum alındıysa yakından uzağa, alınmadıysa ada göre açılır; “Sırala” ile değiştirirsin. Konumu Yakınımda ve kendi yerinin formundaki “Bulunduğum yeri yaz” ister; Rotam ve Yol üstü alınmış konumu kullanır, kendileri istemez. İzin verilmişse konum uygulama açılırken de alınır; uygulamaya döndüğünde eldeki konum 60 saniyeden eskiyse yenilenir.
- İnternet yokken de çalışır. Konum hesabını telefon yapar, çoğunlukla Google Play hizmetlerinden yararlanır. Kapalı alanda bu 30 saniyeyi bulabilir; açık havada “Yeniden dene”ye dokun.
- Yakınımda'da elde bir konum yokken, izin kapalıysa “Ayarları aç”, telefonun konumu kapalıysa “Konum ayarlarını aç” çıkar. “Ayarları aç” uygulamanın ayar sayfasını açar; orada İzinler'e, sonra Konum'a dokunup izin ver. Adlar telefondan telefona biraz değişebilir. Eldeki konum varken bu iki düğme görünmez; yenileme olmazsa “Yeniden dene” çıkar. Ayarlardan dönünce Yakınımda konumu kendisi alır; kendi yerinin formunda “Bulunduğum yeri yaz”a yeniden dokun.
- Yakınımda'da sonuçların altında “Son konum” saati ve “Yenile” durur. Yenileme olmazsa bunu söyleyen satır ve “Yeniden dene” sonuçların üstünde de çıkar. Konumun doğruluğu 1000 metreden kötüyse yaklaşık olduğu yazar.

## Haritalar ve yol tarifi
- Yer ve mekân sayfasındaki “Haritalar'da aç” Google Haritalar'ı o kaydın aramasıyla, “Yol tarifi” bulunduğun yerden o kayda yol tarifiyle açar. Kendi eklediğin yerde Google'a adı değil, yazdığın ya da dosyadan aldığın koordinat gider; koordinatı yoksa bu düğmeler çıkmaz. Lezzet sayfasında da yoktur.
- **Çok duraklı yol tarifi**: Rotam'daki ve gezi rotasındaki “Google Haritalar'da aç” bütün durakları sırasıyla açar. On durağa kadar tek dokunuş yeter. Daha uzun rotada bölüm bölüm düğmeler çıkar: “1. bölüm: 1 ile 10. duraklar”, “2. bölüm: 11. durak”; ikinci ve sonraki bölümler o anda bulunduğun yerden başlar.
  - Google'a durakların adı değil koordinatı gider. Başlangıç “Bulunduğum yer” ise bağlantıya başlangıç yazılmaz, “İlk durak” ise ilk durağın koordinatı yazılır. O anda bulunduğun yeri uygulama hiçbir durumda göndermez; Google Haritalar onu kendi konum izniyle bulur.
- “Başka harita uygulamasında aç” kaydın adını ve koordinatını telefondaki bir harita uygulamasına verir; birden çoksa Android hangisini istediğini sorar. O anda bulunduğun yer gönderilmez. Kesin konumu olmayan kayıtta (yeri yaklaşık mekân da) ve lezzette bu bağlantı yoktur.
- **İnternet isteyenler yalnızca dışarı açılan bağlantılardır**: “Haritalar'da aç”, “Yol tarifi” ve rotaların bağlantıları Google Haritalar'da, “Başka harita uygulamasında aç” seçtiğin uygulamada; kaynak adları, kayıt bağlantıları, “Hata bildir” ve “Yeni sürüme bak” telefonun tarayıcısında açılır. Hepsi yalnızca sen dokununca açılır.
- Uygulamanın kendisi hiçbir yere bağlanmaz; atlasın geri kalanı uçak modunda da çalışır.

## Arama
Büyütece dokun ve yaz. Türkçe harfleri yazmasan da bulunur (“kofte” yazınca “köfte” gelir; “i, İ, ı” fark etmez). Birden çok sözcük yazarsan hepsinin geçtiği kayıtlar gelir. Ziyaret notların ve “Ne alınır” kayıtları aranmaz. Kendi yerlerin adıyla, ilçesiyle ve formuna yazdığın notla bulunur.
- **Nerede aranır**: kaydın adında, ilçesinde, metninde ve kaynak adlarında. Metinde ve kaynak adında aramak için sözcük en az 3 harfli olmalı. İller adıyla aranır; ilden başka bir süzgeç açıkken il sonucu çıkmaz.
- **Sonuçların sırası**: önce “İLLER”, sonra “ADINDA GEÇENLER”, “İLÇESİ TUTANLAR”, “METNİNDE GEÇENLER” ve “KAYNAĞI TUTANLAR”. Adında geçmeyen kaydın altında “İlçe: …”, “Metninde: …” ya da “Kaynak: …” yazar. Uzun listede ilk 60 kayıt gelir; kalanı için listenin altındaki “60 kayıt daha göster” düğmesine dokun. Düğmedeki sayı kalana göre küçülür.
- **Süzgeçler**: kutunun altındaki düğme alttan bir sayfa açar. Seçim hemen uygulanır; “Sıfırla” hepsini kaldırır, “128 sonucu göster” gibi sayıyı yazan düğme sayfayı kapatır. Seçtiklerin kutunun altında çip olarak durur; çipe dokununca o süzgeç kalkar.
  - Her zaman: il, tür ve durum (Hepsi, Gittim, Gitmedim, İstiyorum). “Gitmedim” İstediklerindekileri de gösterir.
  - “Liste”: yalnızca seçtiğin listedeki kayıtları gösterir. Seçtiğin ilde ve türde kaydı olan bir listen varsa çıkar. Yalnızca kendi oluşturduğun listeler sunulur; “Tekrar giderim” ve “Kendi yerlerin” burada yoktur.
  - İl seçince ilçe eklenir (tür “Lezzetler” iken çıkmaz); “Gezilecek” seçince yer türü, “Lezzetler” seçince lezzet türü eklenir. İlçe seçilince lezzetler listeden çıkar. “TESCİL” (coğrafi işaretli, menşe adı, mahreç işareti, tescilsiz) tür “Hepsi” ya da “Lezzetler” iken çıkar ve yalnızca lezzetleri listeler. Bu listelerde yalnızca seçtiğin ilde ve türde kaydı olan seçenekler durur.
  - “MEVSİM VE PRATİK BİLGİ” yalnızca seçtiğin ilde ve türde uyan kayıt varsa görünür. “Ücretsiz” ve “Müzekart geçer” her ilde çıkabilir; “Bu ay” da seçtiğin ilde ve türde bu aya uyan kayıt varsa çıkar. Çipte kaç kayıt bulacağı yazar; “Çocukla” ve “Erişilebilir” bilgileri az kayıtta var. Bilgisi yazılmamış kayıt bu süzgeçlerle listelenmez.
- **Sırala**: “İlgiye göre” yukarıdaki sıradır; “Ada göre” ve “İle göre” tek liste yapar. İl seçince “İle göre” kalkar. “Yakından uzağa” yalnızca konum alındıysa, “Önerilen önce” yalnızca bir il seçince çıkar.
- **Son aramalar**: bir sonucu açınca ya da klavyenin arama tuşuna basınca o arama saklanır; en çok 8 tane durur. Dokununca yeniden aranır, “Temizle” hepsini siler. Yazıp bıraktığın arama saklanmaz.
- **Bu ay**: yazmadan önce, bu ay gidilecek yerlerden ve mevsimi gelen lezzetlerden en çok üçünü gösterir. Daha çoksa “Tümünü gör” hepsini açar. Uyan kayıt yoksa görünmez; bütün illerin ayı yazılmış yerleri ve lezzetleri aday olur.
- **Şansıma**: gitmediğin bir yeri ya da yemediğin bir lezzeti rastgele seçip açar.

## Görünüm
Ayarlar'daki “GÖRÜNÜM” bölümünde dört seçim var. Dokununca hemen uygulanır ve bu telefonda saklanır.
- **TEMA**: “Açık”, “Koyu” ya da “Telefonla aynı”. Atlas açık temayla açılır, sen seçmeden koyu olmaz. “Telefonla aynı” telefonun koyu modunu izler.
- **YAZI BOYU**: “Normal”, “Büyük” ya da “En büyük”. Ekran başlıkları ve alttaki sekmeler aynı boyda kalır.
- **YÜKSEK KONTRAST**: “Kapalı” ya da “Açık”. Açıkken yazılar ve çizgiler belirginleşir; iki temada da çalışır.
- **HAREKET**: “Olağan” ya da “Azalt”. Olağanda, ilk kez işaretlediğin kaydın dairesi ve kutlamadaki damga kısa bir an basılır; “Azalt” seçiliyken ikisi de kıpırdamaz. Telefonunda animasyonlar kapalıysa “Olağan” onları açmaz.
- Koyu tema seçiliyken açılışta kısa bir an açık zemin görebilirsin; seçimin telefondan okununca ekran koyulaşır.
- Görünüm seçimlerin yedeğe girmez; uygulamayı silersen sıfırlanır.

## Ana ekran widget'ı
Widget, uygulamayı açmadan telefonun ana ekranında duran küçük bir penceredir. Gittiğin illerin haritasını, il sayını ve “GÜNÜN KAYDI”nı gösterir.
- **Ekleme**: Ayarlar'daki “ANA EKRAN” bölümünde “Ana ekrana ekle”ye dokun, telefonun sorusunu onayla. Telefonun bunu desteklemiyorsa düğmenin yerinde elle ekleme tarifi yazar; adımlar telefondan telefona biraz değişebilir. Elle eklediğin widget “Hazırlamak için uygulamayı aç.” diyorsa uygulamayı bir kez aç.
- **İki boy**: küçük boyda harita ve “15 / 81 il” gibi il sayın durur; geniş boyda günün kaydı da vardır. Widget geniş gelir, boyunu ana ekranda değiştirirsin. Alçak kalırsa günün kaydının yalnızca adı yazar.
- **Dokununca**: harita ve sayı Harita sekmesini, günün kaydı kendi sayfasını açar. Uygulamada alttan açılan bir sayfa açıksa yalnızca uygulama öne gelir, yazdığın durur.
- **Ne zaman yenilenir**: uygulamayı açınca ve defterin değişince hemen. Uygulama kapalıyken kendi kendine yaklaşık üç saatte bir yenilenir; bu yüzden yeni günün kaydı gece yarısından birkaç saat sonra gelebilir.
- **60 gün**: widget'ın elinde, uygulamayı son açtığın günden başlayarak 60 günün kaydı vardır. O kadar süre hiç açmazsan günün kaydının yerinde “Yeni kayıtlar için uygulamayı aç.” yazar; harita ve il sayın durur.
- **Ana ekranını gören herkes** gittiğin illeri ve günün kaydını görebilir. Ziyaret tarihi, puan, not, kiminle gittiğin ve konum widget'a hiç girmez.
- **Görünüş**: TEMA seçimini izler; YAZI BOYU ve YÜKSEK KONTRAST onu değiştirmez, yazıları telefonun kendi yazı boyuna uyar.
- **Kaldırma**: widget'ı telefonun ana ekranından kaldır; defterin değişmez. Widget için hazırlanan dosyalar uygulamanın sonraki açılışında silinir.

## Yardım ve tanıtım
Ayarlar'daki “YARDIM” bölümünden açılır.
- **Nasıl kullanılır**: bu kılavuz. **Sık sorulanlar**: kısa sorular ve yanıtları. İkisi de internetsiz açılır.
- **Tanıtımı göster**: atlası üç adımda anlatır. Defterin boşsa ilk açılışta bir kez kendiliğinden çıkar; “Atla”, son adımdaki “Başla” ya da telefonun geri tuşuyla kapanır.

## Paylaşma ve dışa aktarma
Defterinden dört şey çıkarabilirsin: paylaşım kartı, tablo, harita noktaları ve bir yılın ya da gezinin PDF kitabı. Hiçbiri kendiliğinden gitmez: sen dokununca Android'in paylaşma menüsü ya da yazdırma ekranı açılır, dosyanın nereye gideceğini sen seçersin.
- **Bu dosyalar yedek değildir**: dışa aktardığın dosya geri yüklenmez, defterini geri getirmez. Uygulama tabloyu, PDF'i ve kartı geri okumaz. Harita noktaları dosyasından yalnızca noktalar alınabilir (“Başka uygulamadan yer alma” bölümü): kendi yerin olarak eklenir; ziyaret, puan ve not gelmez. Defterini geri getirebilen, yedek ile uygulamanın telefonda tuttuğu eski kopyalardır; ikisi de “Yedek alma alışkanlığı” bölümünde.
- **Gönderdiğin dosya geri alınamaz**: uygulama dosyanın kime ulaştığını bilmez, onu uzaktan silemez.
- **Paylaşım kartı**: Harita sekmesindeki “Haritamı paylaş”, yıl özetinin ve gezi sayfasının sonundaki “Kartını paylaş” ile açılır. Görselde boyalı harita, sayıların ve en çok altı damgan durur; yılın kartında yıl, gezinin kartında gezinin adı, gezi en çok altı ile yayılıyorsa sığan il adları da yazar. Yer adı, not, puan ve konum yoktur. Ekranda gördüğün görselin aynısı gider.
- **Tablo** (Ayarlar'daki “Dışa ve içe aktar”da, “Tabloyu paylaş”): her ziyaretin ve her isteğin bir satırdır; kaydın adı, ili, ilçesi, tarihi, puanı ve “Tekrar gider miyim?” yanıtın yazar. Aynı yere üç kez gittiysen üç satır olur, bu yüzden sayısı Defterim'dekinden farklı olabilir.
  - Notların da girer; istemiyorsan paylaşmadan önce “Notlarım” anahtarını kapat. Kiminle gittiğin yalnızca “Kiminle” anahtarını açarsan girer. Ekranı yeniden açınca “Notlarım” yine açık, “Kiminle” yine kapalı gelir. İki anahtar da yalnızca defterinde öyle bir bilgi varsa çıkar.
  - Kendi yerlerinin adı ve ilçesi, gezilerinin ve listelerinin adı, lezzette “Nerede” bilgisi hep girer; bunların anahtarı yoktur. Konum tabloya hiç girmez.
  - **Excel'de açmak**: tablo bir Excel dosyasıdır (.xlsx). Dosyayı Drive'a ya da Dosyalar'a kaydet, Excel'de ya da Google E-Tablolar'da aç. Tarihler tarih, puanlar sayı olarak gelir; ilk satırdaki oklarla süzer ve sıralarsın.
- **Harita noktaları** (aynı ekranda, “Noktaları paylaş”): “NE GİTSİN” listesinden gittiklerini, istediklerini, Rotam'ı, bir yılı, bir geziyi, bir gezi rotasını ya da bir listeyi seç. Yıl özetindeki, gezi sayfasındaki, rotalardaki ve listelerdeki aynı adlı düğme ekranı o seçimle açar.
  - Dosyaya yerlerin ve mekânların adı, ili, ilçesi ve konumu girer; lezzet, tarih, puan ve not girmez. Kesin konumu olmayan kayıt (yeri yaklaşık mekân da) girmez. Gezinin ya da listenin adı yalnızca kendi dosyasında yazar, o dosyanın adında da görünür.
  - **Noktaların bir kısmı tam yeri göstermez**; birkaçı yalnızca ilçenin ya da şehrin merkezini gösterir.
  - **Kendi yerlerin** yalnızca “Kendi yerlerimin konumu” anahtarını açarsan, adıyla ve konumuyla girer. Anahtar ekranı her açtığında ve listeden başka bir şey seçince kapalı gelir. Açarsan evin gibi bir yerin noktasını da göndermiş olursun. Google Haritalar'dan kopyalayıp yapıştırdığın bir nokta varsa kapalı bırak; uygulama onu ötekilerden ayırt edemez.
  - **Haritada açmak**: paylaşma menüsünden GPX açan bir harita uygulaması seç, ör. Organic Maps ya da OsmAnd. Menüde çıkmıyorsa dosyayı Drive'a ya da Dosyalar'a kaydedip oradan aç. Google'da görmek için dosyayı bilgisayarda Google My Maps'e yükle.
- **Gezi kitabı** (yıl özetinin ve gezi sayfasının sonunda, “Kitabını hazırla”): kapağında harita, sayılar ve damgalar, arkasında gün gün gittiğin kayıtlar, türleri, ilçeleri ve puanların durur. Düğmenin altında gördüğün kitabın aynısı basılır.
  - **Üç anahtar**: “Notlarım” açık, “Kiminle” ve “Atlasın anlatımı” kapalı gelir. “Notlarım” gezinin notunu da kapsar; “Atlasın anlatımı”nı açarsan kayıtların kısa anlatımı da basılır. Kapattığın bilgi kitaba hiç girmez; ekranı yeniden açınca anahtarlar baştaki hâline döner. Kitapta karşılığı olmayan anahtar çıkmaz: notun ya da kiminle bilgin yoksa onunki, yalnızca kendi yerlerin varsa “Atlasın anlatımı”.
  - **Yılın kitabında** geziler kendi başlığıyla, geziye bağlı olmayan günler ay ay yazar. Tarihi bilinmeyen ziyaret yılın kitabına girmez, sayısı kapakta yazar; gezisinin kitabında en sondadır.
  - Kendi eklediğin yer adıyla girer; konumu ve formuna yazdığın not girmez. Lezzetteki “Nerede” bilgisi de girmez.
  - **PDF olarak kaydetme**: “Yazdır ya da PDF kaydet”e dokun, yazdırma ekranında yazıcı seçilen yerden “PDF olarak kaydet”i seç. Orada bir yazıcı seçersen kitap o yazıcıya gider; bazı yazıcılar bulut hizmetidir, sayfalar internet üzerinden gider.
- **Hiçbirine girmeyenler**: kendi yerlerinin formuna yazdığın notlar, o anda bulunduğun yer. Bu notlar defterinde, yedeğinde ve telefondaki eski kopyalarda durur.

## Yedek alma alışkanlığı
- Ayarlar → **Yedek al**: bütün ziyaret, istek ve notların, gezilerin, listelerin, kendi yerlerin, sıralamaların, kapandı notların, hedeflerin ve damga eşiğin tek bir dosyaya konur; Android'in paylaşma menüsü açılır, dosyayı Drive'a ya da Dosyalar'a kaydet. Kaydettiğin yeri unutma.
- Ayda bir ve her büyük gezinin sonunda yedek al. **Uygulamayı silmeden ya da telefon değiştirmeden önce mutlaka yedek al**: uygulama silinince kayıtlar da silinir, Google yedeğine gitmez.
- Ayarlar'da ve Defterim'de **son yedek satırı** durur: hiç yedeğin yoksa bunu, varsa tarihini ya da kaç gün geçtiğini ve defterinin o zamandan beri değişip değişmediğini yazar. İki durumda satır kırmızıya döner: defterinde 10 ya da daha çok kayıt olduğu hâlde hiç yedek almadıysan (kaç kaydın olduğunu da söyler) ve defterin değişmiş, yedeğin de en az 30 günlükse. Defterin boş değilken kırmızı satır Defterim'de sayaçların üstüne çıkar ve yanında Ayarlar'a götüren “Yedek al” bağlantısı olur; öteki zamanlarda listenin altında kalır. Boşaltılmış defterde satır kırmızı olsa da yukarı çıkmaz, bağlantı da taşımaz. Defterin boşsa ve hiç yedeğin yoksa satır hiç görünmez. Uygulama dosyayı nereye kaydettiğini, dosyanın hâlâ durup durmadığını bilemez. Dosyadan geri yükleme de son yedek sayılır; “Eski kopyalar”dan yükleme sayılmaz.
- **Yedek dosyası şifreli değildir**: dosyayı açabilen biri notlarını ve kendi eklediğin yerleri okuyabilir. Yalnızca güvendiğin bir yerde sakla.
- **Rotam yedeğe girmez.** Yedek almak ya da geri yüklemek telefondaki rotanı değiştirmez; ama rota yeni telefona taşınmaz ve uygulama silinince gider. İstediklerin yedekte olduğu için rotayı onlardan yeniden kurabilirsin. **Gezinin rotası yedeğe girer**; saklamak istediğin rotayı “Geziye taşı” ile bir geziye geçir.
- **Geri yükle** dosyayı seçtirir ve önce ne değişeceğini gösterir; onaylamadan hiçbir şey değişmez. Geri yükleme birleştirmez, **değiştirir**: defterindekilerin yerine yedektekiler gelir. Bozuk dosya geri yüklenmez.
- **Eski kopyalar**: uygulama üç durumda ayrı bir dosya saklar: geri yüklemeden önce (“Geri yüklemeden önceki kayıt”), kayıt dosyası bozuk çıkınca (“Okunamadığı için ayrılan dosya”) ve defter yeni biçime çevrilirken (“Eski biçim kopyası”). Geri yüklemeden önceki kopya yazılamazsa geri yükleme yapılmaz. Kopya varsa Ayarlar'da “Geri yükle”nin altında “Eski kopyalar (2)” gibi bir bağlantı çıkar. Dosya kenara ayrıldığında çıkan uyarıdaki ve Defterim'deki ipucundaki “Eski kopyalar” bağlantısı da aynı ekrana götürür. Her kopyada “Paylaş” ve “Sil”, okunabiliyorsa “Geri yükle” vardır. Uygulama bu dosyaları kendiliğinden silmez, ama uygulamayı kaldırırsan giderler; yedeğin yerini tutmazlar.
- **Bugünden sonraki tarih** yedeği geri çevirmez: telefonun saati ileriyken kaydettiğin ziyaret ya da istek de yedekle gelir. Onay ekranı kaç kayıtta böyle bir tarih olduğunu ve en ileri tarihi söyler; geri yüklemeyi engellemez. Yükledikten sonra ziyaretin tarihini kaydı açıp düzeltebilirsin. İstekte ise tarih alanı yoktur; isteği geri alıp baştan eklediğinde o günün tarihiyle yazılır.
- **Çok büyük yedek:** geri yükleme en çok 32 MB'lık dosyayı kabul eder. Yedek alma hiçbir zaman engellenmez; dosya bu sınırı aşarsa Ayarlar, geri yüklenemeyebileceğini söyler.
- **Hedeflerin ve damga eşiğin yedeğe girer**, geri yükleme onları da değiştirir. Yedekte hedef yoksa hedeflerin kalkar, eşik yoksa 5 yer ve 3 lezzete döner; 1.12.0 ve öncesinde aldığın yedeklerde ikisi de yoktur. Damgaların yedekten sonra kendiliğinden yeniden hesaplanır.
- **Gezilerin ve listelerin yedeğe girer**, geri yükleme onları da değiştirir; onay istemeden önce bunu söyler. 1.13.0 ve öncesinde aldığın yedekte gezi ve liste yoktur, onu geri yüklersen gezilerin ve listelerin kalkar.
- **Kendi yerlerin, sıralamaların ve kapandı notların da yedeğe girer**; haritadaki yerini yazdığın ya da dosyadan aldığın kendi yerinin koordinatı da dosyadadır, dosyayı paylaşırken bunu unutma. 1.14.0 ve öncesinde aldığın yedekte bunlar yoktur, onu geri yüklersen kalkar.
- 1.15.0'dan bu yana defterin biçimi değişmedi; o sürümden beri aldığın yedekleri bugünkü sürüm açar. 1.15.0'da ve sonrasında aldığın yedeği 1.14.0 de açar; kendi yerlerini, sıralamalarını ve kapandı notlarını göstermez ama silmez. Ancak 1.14.0, 5 MB'tan büyük ya da ileri tarihli kayıt taşıyan bir yedeği kabul etmez. **1.13.0 ve öncesi, 1.14.0'da ve sonrasında aldığın yedeği açamaz.**
- 1.13.0'da ya da daha önce aldığın yedek bu sürümde açılır ve yeni biçime çevrilerek yüklenir. O sürümlerden güncellediysen uygulama ilk açılışta defterini de çevirir; ziyaretlerin, isteklerin, notların, hedeflerin ve damga eşiğin değişmez. Çevirmeden önce eski dosyanın birebir kopyasını telefonda, uygulamanın kendi klasöründe saklar; “Eski kopyalar” ekranında “Eski biçim kopyası” adıyla görünür. Uygulamayı silersen bu kopya da silinir; yedeğin yerini tutmaz.

## Uygulamanın saklamadıkları
Konumun saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır. Telefondan alınan konum uygulama açıkken bellekte durur, kapanınca gider. Süzgeçler, “Sırala” seçimin, ilçe seçimin, “Harita” görünümü, haritadaki yaklaşma, Harita sekmesinde seçtiğin il, Geziler'de açtığın ay, kaydetmediğin yer formu, yarım kalan yarışma turu, içe almak için açtığın dosyanın noktaları ve Yol üstü seçimlerin uygulama kapanınca unutulur; yeniden açınca “Liste”, Geziler'de “Çizelge” gelir. “Dışa ve içe aktar” ve gezi kitabı ekranlarındaki anahtarlar ekran kapanınca baştaki hâline döner. Paylaştığın dosyanın bir kopyası telefonda, uygulamanın geçici klasöründe kalır; bir günden eski kopyalar sonraki paylaşmada ya da yedek almada silinir. Aramalardan yalnızca sonuç açtığın ya da arama tuşuna bastığın son 8'i telefonda kalır; Ara'daki “Temizle” ile silinir, yedek dosyasına girmez. Temizlediğin aramalar ve Rotam'dan çıkardığın duraklar, uygulamadaki bir sonraki ayar, arama ya da rota değişikliğine kadar uygulamanın kendi klasöründeki önceki kopyada kalabilir; bu kopya telefondan çıkmaz, uygulamayı silince silinir. Rotam'daki rotan telefonda kalır, uygulamayı kapatınca silinmez; ama yedeğe girmez ve uygulamayı silersen gider. Yarışmadaki en iyi sonucun da öyledir. Defterin bir önceki kaydedilişi de telefonda durur; sildiğin ziyaret, not ya da nokta bir sonraki kayda kadar orada kalabilir. “Eski kopyalar”daki dosyalar ise sen silene ya da uygulamayı kaldırana kadar durur ve sonradan sildiklerini de içerebilir. Ana ekranda widget varken gittiğin illerin haritası, sayısı ve 60 günün kayıtları telefonda, uygulamanın kendi klasöründe ayrıca durur; “Ana ekrana ekle”ye bastığında da hazırlanır. Yedeğe girmez, widget'ı kaldırdıktan sonraki açılışta silinir. Damgaların, istatistiğin, yıl özetin ve bir gezinin sayıları saklanmaz, defterinden hesaplanır; gezilerin, listelerin, kendi yerlerin, sıralamaların, kapandı notların, hedeflerin ve damga eşiğin ise defterinle birlikte telefonda durur. Hesap, reklam ya da analitik yok; uygulamanın internet izni de yok.

## Sorun olursa
- Uygulama yerine “Telefonunun sayfa göstericisi eski” yazısı açılırsa Play Store’dan “Android System WebView”i (Android 8 ve 9’da çoğu telefonda “Google Chrome”u) güncelle, sonra uygulamayı kapatıp yeniden aç. Güncelleme çıkmıyorsa ya da yazı yine açılıyorsa uygulamayı silme, kayıtların da silinir; durumu, uygulamayı indirdiğin sayfadan bildir.
- “Kaydedilemedi.” çubuğunda “Yeniden dene” varsa ona dokun; sürerse hemen yedek al. Çubukta bu düğme yoksa kaydetme bir uyarı yüzünden kapalıdır: “Nedeni Defterim'de”ye dokunup uyarıyı oku; Defterim'deysen uyarı o ekrandadır; göremiyorsan yukarı kaydır.
- Yakınımda'da ya da Defterim'de “Kayıt dosyası okunamadı” uyarısı çıkarsa uygulamayı silme; eski dosya korunur. Uyarının altında “Yeniden dene” düğmesi varsa önce ona dokun; uyarı kalkmazsa durumu bildir. Düğme yoksa dosya kenara ayrılmış, defter boş açılmıştır: dosya “Eski kopyalar”da durur, uyarının altındaki bağlantı seni oraya götürür. Sonraki açılışlarda defterin boşken Defterim'deki kısa bir ipucu da aynı dosyayı hatırlatır. “Eski kopyalar”dan “Paylaş” ile güvendiğin bir yere kaydet ya da okunabiliyorsa geri yükle, sonra durumu bildir. Dosya şifreli değildir ve notlarını taşır; bildirine onu ekleme. Düğmeli uyarı dururken geri yükleme yapılamaz ve yaptığın işaretler kalmaz; bu sırada Pasaport, İstatistik, yıl özeti, Geziler, Listelerim, Yarışma ve “Dışa ve içe aktar” da yalnızca bu uyarıyı gösterir, Rotam değiştirilemez.
- Yakınımda'da ya da Defterim'de “Defter yeni biçime geçirilemedi…” uyarısı çıkarsa uygulamayı silme; kayıtların duruyor ama yaptığın değişiklikler kaydedilmez; gezi, liste, sıralama, kendi yer ve kapandı notu düğmeleri de çıkmaz, geri yükleme yapılamaz. Uygulamayı kapatıp yeniden aç; uyarı sürerse bildir.
- Defterim'de kayıt dosyasının tam yazılamadığını söyleyen uyarı çıkarsa sağlam bir kopya açılmıştır; son yaptığın değişikliklere bak, eksik olanı yeniden gir.
- Konum gelmiyorsa telefonun Konum ayarının açık olduğuna ve izne bak; açık havada yeniden dene. Kendi yerini eklerken konum yerine koordinat da yapıştırabilirsin. İzin ya da konum kapalıyken ekranda “Ayarları aç” ya da “Konum ayarlarını aç” varsa seni ayara götürür; Yakınımda'da bu düğmeler yalnızca elde bir konum yokken görünür.
- Haritalar açılmıyorsa telefonda Google Haritalar'ın kurulu olduğuna ve internetin açık olduğuna bak. Rotanın bağlantısı tarayıcıda açılırsa durakların bir kısmı gelmeyebilir; uygulamanın kurulu olması gerekir. “Başka harita uygulamasında aç” hiçbir şey açmıyorsa telefonda bu bağlantıyı açabilecek bir harita uygulaması yoktur.
- Yazdırma ekranı açılmıyorsa telefonun ayarlarında yazdırma hizmetinin açık olduğuna bak.
- Bir kaydın bilgisi yanlış ya da eskiyse o kaydın altındaki “Hata bildir”e dokun.
- Uygulamadaki bir sorunda ne olduğunu, hangi ekranda olduğunu ve sürüm numarasını bir ekran görüntüsüyle bildir.
- “Bu ekran açılamadı” yazarsa “Yeniden dene” ya da “Yakınımda'ya dön” düğmesine dokun; “Uygulama açılamadı” yazarsa “Uygulamayı yeniden başlat”, istersen önce “Yedek al”. İki ekranda da “Hata ayrıntısı”nı “Kopyala” ile alıp bildirine ekleyebilirsin.
- Paylaşırken ya da yedek alırken dosyanın paylaşma menüsüne verilemediği yazarsa yeniden dene.
