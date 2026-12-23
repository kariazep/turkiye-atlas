# data-raw
Bu klasör, içerik hazırlarken başvurulan ham açık verileri tutar. Harita dosyaları “Harita verisi çek” iş akışıyla çekilir:
- `osm/<plaka>.json`: OpenStreetMap'ten adlı ilgi noktaları.
- `osm/<plaka>-aranan.txt`: OSM'de ada göre arama listesi (her satır bir düzenli ifade parçası; elle yazılır). İsteğe bağlıdır: yoksa yalnızca etiket sorgusu çalışır.
- `wikidata/<plaka>.json`: Wikidata'dan koordinatlı öğeler.
- `ilce/<plaka>.json`: ilçe sınırı çiziminin köken kaydı (OpenStreetMap veri zamanı, ilişki kimlikleri, ilçe sayısı, sadeleştirme eşiği, tutan sorgu biçimi, ayıklanan komşu ilçeler, uyarılar). Çizimin kendisi `src/data/districts/<plaka>.json`'dadır; ham geometri kaydedilmez.

Dosya adlarında plaka baştaki sıfırsız yazılır (Ağrı: `osm/4.json`); ISO kodu iki hanelidir (`TR-04`).

## Çok il tek çalışmada
İş akışı yalnızca elle başlatılır; dal gönderiminde çalışmaz. GitHub'da Actions → “Harita verisi çek” → Run workflow → `plates` kutusuna virgülle ayrılmış, boşluksuz plakalar yazılır (ör. `44,62,12`). `plates` doluysa eski tek il girdileri (`plate` ve `iso`) yok sayılır; boşsa iş akışı bugünkü gibi tek il çalışır. Plakalar 1-81 arası olmalı ve listede tekrar etmemeli; değilse iş ilk adımda durur.

- Harita: her il için `osm/<plaka>.json` ve `wikidata/<plaka>.json` ayrı yazılır, hepsi tek kayıtla aynı dala gönderilir. Bir ilin OSM ya da Wikidata adımı başarısız olsa da öteki iller sürer; özette il başına öğe sayısı ya da hata yazılır. Bir ilin bile OSM adımı başarısızsa iş kırmızı biter (o ana dek çekilenler yine kaydedilir); yalnız Wikidata başarısızsa sarı uyarı verilir. İller arasında Overpass sunucusu için 30 sn beklenir.

## İlçe sınırları
Aynı iş akışı `mode` kutusunda `ilce` seçilerek başlatılır; plakalar yine `plates` ile verilir. İlgi noktası ve Wikidata çekilmez. Her ilin sınırı (admin_level 4) ve ilçeleri (admin_level 6) çekilir, aynı işte sadeleştirilir ve başarılı iller tek kayıtla dala gönderilir. Bir ilçenin halkası kapanmıyorsa ya da ilçe sayısı beklenenle (`scripts/lib/district-counts.mjs`) tutmuyorsa o il yazılmaz; neden günlükte, eksik iller iş sonunda listelenir ve yalnızca onlar yeniden çalıştırılır.

Sadeleştirme eşiği (`scripts/lib/district-geometry.mjs`, `SIMPLIFY_TOLERANCE`) bütün illerde aynı olmalıdır; komşu illerin ortak sınırı ancak böyle iki çizimde aynı kalır. Eşik 0,25 birimdir (il başına 60 KB, 81 il için 1,3 MB bütçesi; ikisini ve komşu sınırların tutmasını `scripts/lib/district-files.test.mjs` sınar). Değişirse 81 il yeniden çekilir. Günlük, 0,25 ve 0,30 birimde oluşacak boyutu yazar.

Sorgunun üç biçimi vardır; bir il için biri bütün sunucularda düşerse 12 sn sonra sıradaki denenir. Tutan biçim günlüğe ve köken kaydının `queryMode` alanına yazılır:
- `area`: tek istek; ilçeler ilin alanı ve il sınırındaki yollarla aranır.
- `subarea`: tek istek; ilçeler il ilişkisinin `subarea` üyelerinden alınır.
- `split`: önce il ilişkisinin üyeleri (`subarea` üyesi yoksa ilçe kimlikleri), sonra ilin ve sekizer ilçenin geometrisi ayrı isteklerle, aralarında 5 sn.

Her sorgu sunucu başına en çok iki kez (15 sn arayla) denenir; bir ile yeniden denemeler dâhil en çok 24 istek gider (`scripts/lib/district-fetch.mjs`, `MAX_REQUESTS_PER_PROVINCE`). Sınır dolarsa il yazılmaz. İl sınırının bir bölümü hiçbir ilçenin sınırı değilse, il ilişkisinin bir `subarea` üyesi çizime girmediyse ya da il çiziminde boşluk varsa uyarı yazılır: ilçe eksik olabilir, dosya kullanılmadan önce bakılmalıdır. Sorguları görmek için: `node scripts/fetch-districts.mjs --plates 34 --print-query`.

Sayılar: `node scripts/district-report.mjs` (ilçe sayısı, boyut, eşleşmeyen adlar, ilçesinden uzak kayıtlar; `--plates 23,34` ile yalnızca o iller).

YouTube terim eşleşmesi (`scripts/youtube/`) büyük-küçük harf ve i/İ/ı farkına duyarsızdır, sözcük başında olmalıdır ve ardından Türkçe ek gelebilir (“Elazığlı”, “Erzurumdaki”). 4 harf ve daha kısa terimlerde kesme işaretsiz yalnızca -lı ve -da/-dan ekleri kabul edilir; böylece “Muşamba”, “karşı”, “Vanilya” eşleşmez, “Muş'ta”, “Karslı”, “Vanlı” eşleşir.

## Sunucular
Ana Overpass sunucusu yoğun ya da hatalıysa betik, OSM vikisindeki listeden ikinci bir herkese açık sunucuya geçer; yanıt veren sunucu OSM dosyasındaki `servers` alanında yazılıdır.

Büyük iller: İstanbul ve Ankara gibi büyük illerde tek sorgu sunucunun süre sınırına takılabildiği için çekim bölünür. Wikidata iki aşamada çekilir: önce ilin koordinatlı öğelerinin yalnızca kimlik ve koordinat listesi, sonra 200'lük öbeklerle etiket, açıklama ve tür (başarısız öbek ikiye bölünerek yeniden sorulur).
Liste sorgusu başarısız olursa il, doğrudan alt birimlerine (ilçelere, gerekirse daha alta) bölünerek listelenir; aynı öğe iki yerden gelse de bir kez yazılır.
OSM'de birleşik etiket sorgusu iki sunucuda da başarısız olursa dokuz etiket ifadesi ayrı ayrı sorulup birleştirilir; parçalardan biri bile başarısızsa adım başarısız sayılır (eksik dosya yazılmaz).
Dosya biçimleri aynı kalır; yalnızca OSM dosyasına `tagQueryMode` alanı eklenir (`single`: tek sorgu, `split`: ifade ifade). Bölünmüş sorguda `servers.tag` yanıt veren sunucuları virgülle sayar.

OpenStreetMap verisi © OpenStreetMap katkıda bulunanlar; ODbL 1.0 lisansıyla kullanılır.
Wikidata verisi CC0 1.0 lisanslıdır (Wikidata, CC0 1.0).
Bu veri yalnızca başvuru içindir; atlas notları kendi cümlelerimizle yazılır.
Bu klasör uygulamaya paketlenmez; uygulama kodu buradan hiçbir şey içe aktarmaz.

## YouTube
Bu depoda YouTube veri çekimi iş akışı yoktur. `youtube/kanallar.json` (kaynak kanallar), `youtube/<plaka>-terimler.txt` (video başlığında ya da açıklamasında aranan sözcükler; elle yazılır) ve `scripts/` altındaki YouTube araçları (`fetch-youtube.mjs`, `read-log-data.mjs`, `youtube/`) başvuru olarak durur.

Ham YouTube API verisi hiçbir zaman herkese açık bir yerde tutulmaz: depoya, iş akışı yapıtına ya da iş günlüğüne konmaz. Video açıklamalarından yalnızca yer ve mekân adları seçilir; notlar kendi cümlelerimizle yazılır, hiçbir şey kopyalanmaz.
