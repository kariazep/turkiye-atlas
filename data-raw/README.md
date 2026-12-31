# data-raw
Bu klasör, içerik hazırlarken başvurulan ham açık verileri tutar. Harita dosyaları “Harita verisi çek” iş akışıyla çekilir:
- `osm/<plaka>.json`: OpenStreetMap'ten adlı ilgi noktaları.
- `osm/<plaka>-aranan.txt`: OSM'de ada göre arama listesi (her satır bir düzenli ifade parçası; elle yazılır). İsteğe bağlıdır: yoksa yalnızca etiket sorgusu çalışır.
- `wikidata/<plaka>.json`: Wikidata'dan koordinatlı öğeler.
- `ilce/<plaka>.json`: ilçe sınırı çiziminin köken kaydı (OpenStreetMap veri zamanı, ilişki kimlikleri, ilçe sayısı, sadeleştirme eşiği, tutan sorgu biçimi, ayıklanan komşu ilçeler, uyarılar). Çizimin kendisi `src/data/districts/<plaka>.json`'dadır; ham geometri kaydedilmez.
- `kimlik/osm-adaylari.json`: atlastaki yer ve mekânların OpenStreetMap'teki karşılığı (aday). İş akışıyla çekilmez, `osm/` dosyalarından üretilir; aşağıda anlatılır.
- `liste/*.json`: resmî listelerden okunup birçok ile birden işlenen alanlar (ör. tescil künyesi, ücret, uygun aylar); aşağıda anlatılır.
- `sokak/<plaka>.json` ve `sokak/ters-arama.json`: adreslerde geçen sokakların çizgileri ve hesaplanan noktaların mahallesi. İş akışıyla değil, `npm run fetch:streets` ile çekilir; aşağıda anlatılır.

Dosya adlarında plaka baştaki sıfırsız yazılır (Ağrı: `osm/4.json`); ISO kodu iki hanelidir (`TR-04`).

## Çok il tek çalışmada
İş akışı yalnızca elle başlatılır; dal gönderiminde çalışmaz. Çekilen dosyalar başlatıldığı dala doğrudan yazılmaz: ayrı bir `veri/…` dalına gönderilir ve başlatıldığı dala pull request açılır ([ayrıntı](../docs/GELISTIRME.md#veri-iş-akışı)). GitHub'da Actions → “Harita verisi çek” → Run workflow → `plates` kutusuna virgülle ayrılmış, boşluksuz plakalar yazılır (ör. `44,62,12`). `plates` doluysa eski tek il girdileri (`plate` ve `iso`) yok sayılır; boşsa iş akışı bugünkü gibi tek il çalışır. Plakalar 1-81 arası olmalı ve listede tekrar etmemeli; değilse iş ilk adımda durur.

- Harita: her il için `osm/<plaka>.json` ve `wikidata/<plaka>.json` ayrı yazılır, hepsi tek kayıtla veri dalına gönderilir. Bir ilin OSM ya da Wikidata adımı başarısız olsa da öteki iller sürer; özette il başına öğe sayısı ya da hata yazılır. Bir ilin bile OSM adımı başarısızsa iş kırmızı biter (o ana dek çekilenler yine kaydedilir); yalnız Wikidata başarısızsa sarı uyarı verilir. İller arasında Overpass sunucusu için 30 sn beklenir.
- Türetilen dosyalar: çekimden sonra iş akışı `match:osm`, `apply:lists` ve `coverage` komutlarını çalıştırır; değişen `kimlik/osm-adaylari.json`, `src/data/atlas` il dosyaları ve `docs/KAPSAM.md` aynı kayda girer. `src/data/atlas` uygulama verisidir; pull request'te ona da bakılır. Çekim tamamlanmazsa ya da bir komut hata verirse ham veri yine gönderilir, türetilen dosyalar kayda girmez ([ayrıntı](../docs/GELISTIRME.md#veri-iş-akışı)).

## Listeler
Tek listeden okunan bilgi atlasa elle değil, `liste/` klasöründeki dosyadan `npm run apply:lists` ile yazılır (ağa çıkmaz). Liste yenilenince, ör. ücret tarifesi değişince, yalnızca buradaki dosya düzeltilir ve komut yeniden çalıştırılır.

- Dosyanın başında kaynağın adı (`source`, birden çoksa `sources`) ve okunduğu gün (`readOn`) yazar. Başında kaynak yoksa kaynak ya satırlarda yazar ya da liste atlasın kendi sınıflamasıdır.
- Her satırda hedef (kaydın kimliği `id` ya da ilin plakası `province`) ve yazılacak alanlar (`set`) bulunur. Silinecek alan `remove` ile açıkça yazılır (`ids` dışında; yanlış kimlik için “Kimlik adayları”na bak); satırı listeden çıkarmak atlastaki alanı silmez.
- Kayıt satırında kaynağın kütükteki adı kaydın `sources` listesine eklenir. Satırın kendi kaynağı varsa `sources`, ad eklenmeyecekse `"addSource": false` yazılır. İl satırının kaynağı yalnızca listede durur.
- Kaynağın tablosu, metni ya da satır adresleri buraya kopyalanmaz; yalnızca hedef ve yazılacak alan vardır.
- `npm run apply:lists -- --check` atlas ile listelerin ayrıldığı yeri gösterir, hiçbir dosyayı değiştirmez; `npm test` de buna bakar. Listede yazan bir alanı atlasta düzeltirken listeyi de düzelt.

## Kimlik adayları
`kimlik/osm-adaylari.json`, `npm run match:osm` ile üretilir (ağa çıkmaz). Atlasın konumlu yer ve mekânları kendi ilinin `osm/<plaka>.json` dosyasıyla eşlenir: 3 metre içindeki öğe adaydır. Birden çok öğe varsa adı uyan tek öğe seçilir; seçilemeyen kayıt dosyaya girmez, komutun özetinde adıyla yazar. Kaydın `ids.osm` alanı doluysa o kimlik kullanılır. Öğenin `wikidata` etiketi `Q123` biçiminde değilse aday o kimlik olmadan yazılır ve komutun özetinde bildirilir. Bir il dosyasında yer ya da mekân, `osm/` klasöründe bir çekim değişince yeniden üretilir, yoksa `npm test` hata verir. `npm run match:osm -- --check` dosyanın güncel olduğunu denetler, dosyayı değiştirmez. “Harita verisi çek” iş akışı `poi` kipinde `match:osm`, `apply:lists` ve `coverage` komutlarını kendisi çalıştırır ve değişen dosyaları veri pull request'ine koyar; elle adım gereken durumlar [Veri iş akışı](../docs/GELISTIRME.md#veri-iş-akışı) bölümündedir.

Her satırda kaydın anahtarı (`yer:<kimlik>` ya da `mekan:<kimlik>`), öğenin kimliği, çekim günü, öğenin o günkü adı ve noktası, adın kayıttakine uyup uymadığı (`nameMatches`), öğenin başka bir satırda da olup olmadığı (`shared`) ve varsa Wikidata kimliği bulunur. Eşleşme kanıt değil adaydır: adı uymayan ya da öğesi ortak olan aday, elle bakılmadan atlas kaydına yazılmaz.

Adı uyan ve öğesi ortak olmayan adayları `npm run apply:lists` uygular: OpenStreetMap ve varsa Wikidata kimliği kaydın `ids` alanına, yalnızca o alt alan boşsa yazılır; kaynak adı eklenmez. Atlasta dolu olup adaydan ayrılan kimlik değişmez, komut onu uyarı olarak yazar; ayrılan OpenStreetMap kimliğiyse adayın Wikidata kimliği de yazılmaz. Yanlış çıkan adayı `kapali` ile işaretle; yalnızca Wikidata kimliği yanlışsa satıra `elle` yazıp o kimliği düzelt ya da sil. İkisinde de kaydın `ids` alanını elle düzelt: komut dolu alanı değiştirmez, işaretsiz satırın boş alanını yeniden doldurur.

Satıra elle iki işaret yazılabilir: `"kapali": true` yazılan aday izlenmez ve uygulanmaz, `"elle": true` yazılan adayın kimliğini betik değiştirmez. İşaretli satır, kaydı atlasta durdukça olduğu gibi kalır; işaretsiz satırdaki elle değişiklik yeniden üretince silinir.

Koordinatı olmayan kayıtlar için `npm run find:osm` kendi ilinin çekiminde ada göre aday arar ve yazdırır (`-- --plates 35,34` ile yalnız o iller; `npm run -s find:osm -- --json` JSON verir). Atlasa, aday dosyasına ya da başka bir dosyaya yazmaz, ağa çıkmaz. Eşleşme üç türlüdür: `birebir`, `gevsek` (en az iki sözcüklü kısa adın tamamı, uzun adda bitişik ve aynı sırayla geçer), `tek-sozcuk` (öğenin en az 4 harfli tek sözcüklü adı kayıt adında geçer; yalnız ilçesinde ya da yakınında, mekânda türü de uyuyorsa listelenir). Öğenin `addr:street` sokağı kayıt adresinde, ardından sokak, cadde, bulvar ya da yol sözcüğü gelecek biçimde aranır (`sokak: uyuyor` ya da `uymuyor`; tür ailesi farklıysa ya da adres bunlardan hiçbirini yazmıyorsa bilinmiyor sayılır ve yazılmaz). Nedenler: `gevsek-ad` (ad kısmen uyuyor), `tek-sozcuk` (tek sözcük uyuyor), `ilce-disinda` (başka yerde), `ilce-bilinmiyor` (ilçe çözülemedi), `adres-uymuyor` (sokak adreste yok), `birden-cok-aday` (kayda çok öğe), `baska-kayitta` (kimlik başka kayıtta), `ortak-aday` (öğe başka kayda da aday; `--plates` seçiminden bağımsız), `tur-uymuyor` (mekâna uymayan tür). `temiz` (nedeni olmayan) aday da kanıt değildir; atlasa yazmadan önce ad, ilçe ve adres elle karşılaştırılır.

## İlçe sınırları
Aynı iş akışı `mode` kutusunda `ilce` seçilerek başlatılır; plakalar yine `plates` ile verilir. İlgi noktası ve Wikidata çekilmez. Her ilin sınırı (admin_level 4) ve ilçeleri (admin_level 6) çekilir, aynı işte sadeleştirilir ve başarılı iller tek kayıtla veri dalına gönderilir. Bir ilçenin halkası kapanmıyorsa ya da ilçe sayısı beklenenle (`scripts/lib/district-counts.mjs`) tutmuyorsa o il yazılmaz; neden günlükte, eksik iller iş sonunda listelenir ve yalnızca onlar yeniden çalıştırılır.

Sadeleştirme eşiği (`scripts/lib/district-geometry.mjs`, `SIMPLIFY_TOLERANCE`) bütün illerde aynı olmalıdır; komşu illerin ortak sınırı ancak böyle iki çizimde aynı kalır. Eşik 0,25 birimdir (il başına 60 KB, 81 il için 1,3 MB bütçesi; ikisini ve komşu sınırların tutmasını `scripts/lib/district-files.test.mjs` sınar). Değişirse 81 il yeniden çekilir. Günlük, 0,25 ve 0,30 birimde oluşacak boyutu yazar.

Sorgunun üç biçimi vardır; bir il için biri bütün sunucularda düşerse 12 sn sonra sıradaki denenir. Tutan biçim günlüğe ve köken kaydının `queryMode` alanına yazılır:
- `area`: tek istek; ilçeler ilin alanı ve il sınırındaki yollarla aranır.
- `subarea`: tek istek; ilçeler il ilişkisinin `subarea` üyelerinden alınır.
- `split`: önce il ilişkisinin üyeleri (`subarea` üyesi yoksa ilçe kimlikleri), sonra ilin ve sekizer ilçenin geometrisi ayrı isteklerle, aralarında 5 sn.

Her sorgu sunucu başına en çok iki kez (15 sn arayla) denenir; bir ile yeniden denemeler dâhil en çok 24 istek gider (`scripts/lib/district-fetch.mjs`, `MAX_REQUESTS_PER_PROVINCE`). Sınır dolarsa il yazılmaz. İl sınırının bir bölümü hiçbir ilçenin sınırı değilse, il ilişkisinin bir `subarea` üyesi çizime girmediyse ya da il çiziminde boşluk varsa uyarı yazılır: ilçe eksik olabilir, dosya kullanılmadan önce bakılmalıdır. Sorguları görmek için: `node scripts/fetch-districts.mjs --plates 34 --print-query`.

Sayılar: `node scripts/district-report.mjs` (ilçe sayısı, boyut, eşleşmeyen adlar, ilçesinden uzak kayıtlar; `--plates 23,34` ile yalnızca o iller).

## Sokak çizgileri ve ters arama
Koordinatı bulunamayan mekânın yaklaşık konumu adresindeki sokaktan hesaplanır. Kaynak OpenStreetMap'tir; `sokak/` klasöründeki iki tür dosya da © OpenStreetMap katkıda bulunanlar, ODbL 1.0 lisanslıdır.

- `sokak/<plaka>.json` (Overpass API): çekim günü (`fetchedOn`), sorulan sokaklar (`roots`: katlanmış kök, tür ailesi ve yalnız kökü tutan yol sayısı `rootOnly`) ve sorulan bir sokakla kök ve aile olarak eşleşen yollar (`ways`: kimlik, `highway`, adlar, köşeler). Eşleşmeyen yanıt saklanmaz.
- `sokak/ters-arama.json` (Nominatim): kayıt kimliği başına sorulan nokta, çekim günü ve yanıtın `address` nesnesi.

Çekim tarihi her dosyanın ve her yanıtın içinde yazılıdır. Sıra:

1. `npm run fetch:streets` (`-- --plates 6,35` ile yalnız o iller): il başına tek sorgu, iller arası en az 90 saniye. Sorulacak sokaklarının hepsi dosyada olan il yeniden çekilmez; `-- --force` hepsini çeker. Komut bir il için “0 yol geldi” yazarsa sonuç denetlenir: dosyası boş yazılan il olağan çalıştırmada yeniden sorulmaz, `npm run fetch:streets -- --force --plates N` ile yeniden denenir.
2. `npm run fetch:streets -- --reverse` (sınama kayıtları için ayrıca `--sinama`): yalnız tek sokak çıkan, belirsizliği 500 m ve altında olan ve adresinde mahalle adı bulunan noktalar sorulur.
3. `npm run find:street`: ağa çıkmaz, dosya yazmaz; adayları ve `-- --sinama` ile sapma sayılarını yazdırır.

Nominatim [kullanım koşulları](https://operations.osmfoundation.org/policies/nominatim/) bu komutta şöyle uygulanır: istekler arası en az 1,5 saniye, tek iş parçacığı, istemci adı `turkiye-atlasi-veri/0.1`; her nokta bir kez sorulur ve yanıtı hemen diske yazılır; önbellekteki noktadan 30 metreden az kayan nokta yeniden sorulmaz; 200 dışı ilk yanıtta komut durur. İsteklerde yalnız koordinat gider. Koşullar değişebilir: çekimden önce güncel metni okunur.

Ters arama sürerken `find:street` çalıştırılmaz: Windows'ta önbellek dosyasının yeniden adlandırılması, dosya açıkken hata verebilir; komut durur, önceki yanıtlar kalır.

## Sunucular
Ana Overpass sunucusu yoğun ya da hatalıysa betik, OSM vikisindeki listeden ikinci bir herkese açık sunucuya geçer; yanıt veren sunucu OSM dosyasındaki `servers` alanında yazılıdır.

Büyük iller: İstanbul ve Ankara gibi büyük illerde tek sorgu sunucunun süre sınırına takılabildiği için çekim bölünür. Wikidata iki aşamada çekilir: önce ilin koordinatlı öğelerinin yalnızca kimlik ve koordinat listesi, sonra 200'lük öbeklerle etiket, açıklama ve tür (başarısız öbek ikiye bölünerek yeniden sorulur).
Liste sorgusu başarısız olursa il, doğrudan alt birimlerine (ilçelere, gerekirse daha alta) bölünerek listelenir; aynı öğe iki yerden gelse de bir kez yazılır.
OSM'de birleşik etiket sorgusu iki sunucuda da başarısız olursa dokuz etiket ifadesi ayrı ayrı sorulup birleştirilir; parçalardan biri bile başarısızsa adım başarısız sayılır (eksik dosya yazılmaz).
Dosya biçimleri aynı kalır; yalnızca OSM dosyasına `tagQueryMode` alanı eklenir (`single`: tek sorgu, `split`: ifade ifade). Bölünmüş sorguda `servers.tag` yanıt veren sunucuları virgülle sayar.

OpenStreetMap verisi (`osm/`, `ilce/`, `sokak/` ve ondan türeyen `kimlik/`) © OpenStreetMap katkıda bulunanlar; ODbL 1.0 lisansıyla kullanılır.
Wikidata verisi CC0 1.0 lisanslıdır (Wikidata, CC0 1.0).
Bu veri yalnızca başvuru içindir; atlas notları kendi cümlelerimizle yazılır.
Bu klasör uygulamaya paketlenmez; uygulama kodu buradan hiçbir şey içe aktarmaz.
