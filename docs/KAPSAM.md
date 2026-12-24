# Kapsam: hangi ilde ne kadar içerik var

Bu dosya `npm run coverage` ile atlas dosyalarından üretilir; elle düzenlenmez. İl dosyası değişince yeniden üret, yoksa `npm test` hata verir.

## İller

- **Düzey**: ilin `contentLevel` değeri (`docs/ICERIK.md`, bölüm 2.1).
- **Mekânlı lezzet**: en az bir mekân kaydına bağlı lezzet; satış yeri de sayılır.
- **Yenir / alınır / bulunur / boş**: lezzete nasıl ulaşıldığı. Her lezzet bir kez, ilk uyan sırada sayılır: yeme-içme mekânı var, satın alınacak yer var, nasıl bulunacağı yazıyor, hiçbiri yok.
- **Pratik bilgili yer**: ay, süre, ücret, Müzekart, çocuk ve erişim bilgilerinden en az biri olan yer.
- **Kancalı kayıt** (`hook`) ve **kimlikli kayıt** (`ids`): bütün kayıtlar içindeki oran.
- **Künyeli tescilli lezzet**: coğrafi işaretli lezzetlerden tescil künyesi (`registration`) olanlar.
- **“Diğer”**: türü `diger` olan yer ve lezzet sayısı.
- Yüzdeler aşağı yuvarlanır. –: oranlanacak kayıt yok.

| Plaka | İl | Düzey | Yer | Lezzet | Mekân | Ne alınır | Mekânlı lezzet % | Yenir / alınır / bulunur / boş | Pratik bilgili yer % | Kancalı kayıt % | Künyeli tescilli lezzet % | Kimlikli kayıt % | “Diğer” |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Adana | 1 | 12 | 13 | 2 | 0 | 23 | 3 / 0 / 0 / 10 | 16 | 0 | 100 | 0 | 1 |
| 2 | Adıyaman | 1 | 8 | 12 | 1 | 0 | 16 | 2 / 0 / 0 / 10 | 62 | 0 | 100 | 0 | 1 |
| 3 | Afyonkarahisar | 1 | 12 | 12 | 5 | 0 | 41 | 5 / 0 / 0 / 7 | 8 | 0 | 100 | 0 | 3 |
| 4 | Ağrı | 1 | 12 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 8 | 0 | 100 | 0 | 1 |
| 5 | Amasya | 1 | 14 | 12 | 0 | 0 | 0 | 0 / 0 / 0 / 12 | 7 | 0 | 100 | 0 | 2 |
| 6 | Ankara | 1 | 19 | 9 | 2 | 0 | 22 | 2 / 0 / 0 / 7 | 21 | 0 | 100 | 0 | 3 |
| 7 | Antalya | 1 | 19 | 8 | 2 | 0 | 37 | 3 / 0 / 0 / 5 | 63 | 0 | 100 | 0 | 1 |
| 8 | Artvin | 1 | 18 | 8 | 0 | 0 | 0 | 0 / 0 / 0 / 8 | 0 | 0 | 100 | 0 | 3 |
| 9 | Aydın | 1 | 15 | 12 | 1 | 0 | 8 | 1 / 0 / 0 / 11 | 60 | 0 | 100 | 0 | 1 |
| 10 | Balıkesir | 1 | 14 | 11 | 3 | 0 | 36 | 4 / 0 / 0 / 7 | 21 | 0 | 100 | 0 | 2 |
| 11 | Bilecik | 1 | 13 | 6 | 0 | 0 | 0 | 0 / 0 / 0 / 6 | 15 | 0 | 100 | 0 | 2 |
| 12 | Bingöl | 1 | 10 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 0 | 0 | 100 | 0 | 5 |
| 13 | Bitlis | 1 | 18 | 9 | 0 | 0 | 0 | 0 / 0 / 0 / 9 | 5 | 0 | 100 | 0 | 1 |
| 14 | Bolu | 1 | 12 | 10 | 1 | 0 | 20 | 2 / 0 / 0 / 8 | 8 | 0 | 100 | 0 | 1 |
| 15 | Burdur | 1 | 14 | 9 | 1 | 0 | 11 | 1 / 0 / 0 / 8 | 35 | 0 | 100 | 0 | 1 |
| 16 | Bursa | 1 | 22 | 11 | 1 | 0 | 9 | 1 / 0 / 0 / 10 | 18 | 0 | 100 | 0 | 1 |
| 17 | Çanakkale | 1 | 24 | 7 | 0 | 0 | 0 | 0 / 0 / 0 / 7 | 20 | 0 | 100 | 0 | 7 |
| 18 | Çankırı | 1 | 12 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 8 | 0 | 100 | 0 | 1 |
| 19 | Çorum | 1 | 14 | 10 | 2 | 0 | 30 | 3 / 0 / 0 / 7 | 28 | 0 | 100 | 0 | 3 |
| 20 | Denizli | 1 | 14 | 9 | 0 | 0 | 0 | 0 / 0 / 0 / 9 | 28 | 0 | 100 | 0 | 5 |
| 21 | Diyarbakır | 1 | 15 | 12 | 3 | 0 | 25 | 3 / 0 / 0 / 9 | 6 | 0 | 100 | 0 | 2 |
| 22 | Edirne | 1 | 19 | 7 | 0 | 0 | 0 | 0 / 0 / 0 / 7 | 10 | 0 | 100 | 0 | 2 |
| 23 | Elazığ | 2 | 27 | 19 | 10 | 3 | 52 | 7 / 5 / 7 / 0 | 29 | 100 | 100 | 35 | 0 |
| 24 | Erzincan | 1 | 12 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 8 | 0 | 100 | 0 | 3 |
| 25 | Erzurum | 1 | 14 | 10 | 2 | 0 | 30 | 3 / 0 / 0 / 7 | 14 | 0 | 100 | 0 | 2 |
| 26 | Eskişehir | 1 | 15 | 8 | 4 | 0 | 37 | 3 / 0 / 0 / 5 | 20 | 0 | 100 | 0 | 2 |
| 27 | Gaziantep | 1 | 12 | 12 | 5 | 0 | 58 | 7 / 0 / 0 / 5 | 33 | 0 | 100 | 0 | 2 |
| 28 | Giresun | 1 | 13 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 23 | 0 | 100 | 0 | 3 |
| 29 | Gümüşhane | 1 | 14 | 8 | 0 | 0 | 0 | 0 / 0 / 0 / 8 | 0 | 0 | 100 | 0 | 2 |
| 30 | Hakkâri | 1 | 9 | 13 | 0 | 0 | 0 | 0 / 0 / 0 / 13 | 0 | 0 | 100 | 0 | 2 |
| 31 | Hatay | 1 | 7 | 12 | 2 | 0 | 41 | 5 / 0 / 0 / 7 | 28 | 0 | 100 | 0 | 3 |
| 32 | Isparta | 1 | 12 | 13 | 1 | 0 | 7 | 1 / 0 / 0 / 12 | 8 | 0 | 100 | 0 | 2 |
| 33 | Mersin | 1 | 15 | 9 | 2 | 0 | 22 | 2 / 0 / 0 / 7 | 80 | 0 | 100 | 0 | 2 |
| 34 | İstanbul | 1 | 63 | 9 | 2 | 0 | 22 | 2 / 0 / 0 / 7 | 9 | 0 | 100 | 0 | 9 |
| 35 | İzmir | 1 | 16 | 10 | 2 | 0 | 40 | 4 / 0 / 0 / 6 | 50 | 0 | 100 | 0 | 5 |
| 36 | Kars | 1 | 13 | 12 | 2 | 0 | 41 | 5 / 0 / 0 / 7 | 15 | 0 | 100 | 0 | 3 |
| 37 | Kastamonu | 1 | 14 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 0 | 0 | 100 | 0 | 4 |
| 38 | Kayseri | 1 | 18 | 13 | 0 | 0 | 0 | 0 / 0 / 0 / 13 | 11 | 0 | 100 | 0 | 8 |
| 39 | Kırklareli | 1 | 13 | 7 | 0 | 0 | 0 | 0 / 0 / 0 / 7 | 7 | 0 | 100 | 0 | 2 |
| 40 | Kırşehir | 1 | 15 | 9 | 0 | 0 | 0 | 0 / 0 / 0 / 9 | 6 | 0 | 100 | 0 | 2 |
| 41 | Kocaeli | 1 | 19 | 7 | 0 | 0 | 0 | 0 / 0 / 0 / 7 | 15 | 0 | 100 | 0 | 3 |
| 42 | Konya | 1 | 20 | 9 | 2 | 0 | 55 | 5 / 0 / 0 / 4 | 15 | 0 | 100 | 0 | 0 |
| 43 | Kütahya | 1 | 15 | 13 | 0 | 0 | 0 | 0 / 0 / 0 / 13 | 20 | 0 | 100 | 0 | 2 |
| 44 | Malatya | 1 | 11 | 12 | 2 | 0 | 25 | 3 / 0 / 0 / 9 | 9 | 0 | 100 | 0 | 1 |
| 45 | Manisa | 1 | 15 | 10 | 1 | 0 | 10 | 1 / 0 / 0 / 9 | 33 | 0 | 100 | 0 | 0 |
| 46 | Kahramanmaraş | 1 | 10 | 14 | 1 | 0 | 7 | 1 / 0 / 0 / 13 | 10 | 0 | 100 | 0 | 3 |
| 47 | Mardin | 1 | 11 | 12 | 6 | 0 | 66 | 8 / 0 / 0 / 4 | 18 | 0 | 100 | 0 | 0 |
| 48 | Muğla | 1 | 15 | 9 | 1 | 0 | 11 | 1 / 0 / 0 / 8 | 66 | 0 | 100 | 0 | 2 |
| 49 | Muş | 1 | 14 | 9 | 0 | 0 | 0 | 0 / 0 / 0 / 9 | 7 | 0 | 100 | 0 | 1 |
| 50 | Nevşehir | 1 | 19 | 10 | 1 | 0 | 10 | 1 / 0 / 0 / 9 | 47 | 0 | 100 | 0 | 3 |
| 51 | Niğde | 1 | 16 | 7 | 0 | 0 | 0 | 0 / 0 / 0 / 7 | 12 | 0 | 100 | 0 | 1 |
| 52 | Ordu | 1 | 13 | 11 | 2 | 0 | 18 | 2 / 0 / 0 / 9 | 7 | 0 | 100 | 0 | 3 |
| 53 | Rize | 1 | 14 | 12 | 1 | 0 | 25 | 3 / 0 / 0 / 9 | 14 | 0 | 100 | 0 | 1 |
| 54 | Sakarya | 1 | 18 | 8 | 0 | 0 | 0 | 0 / 0 / 0 / 8 | 5 | 0 | 100 | 0 | 2 |
| 55 | Samsun | 1 | 12 | 11 | 4 | 0 | 27 | 3 / 0 / 0 / 8 | 16 | 0 | 100 | 0 | 2 |
| 56 | Siirt | 1 | 8 | 10 | 0 | 0 | 0 | 0 / 0 / 0 / 10 | 0 | 0 | 100 | 0 | 3 |
| 57 | Sinop | 1 | 16 | 9 | 4 | 0 | 22 | 2 / 0 / 0 / 7 | 12 | 0 | 100 | 0 | 2 |
| 58 | Sivas | 1 | 18 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 11 | 0 | 100 | 0 | 3 |
| 59 | Tekirdağ | 1 | 12 | 10 | 1 | 0 | 20 | 2 / 0 / 0 / 8 | 8 | 0 | 100 | 0 | 3 |
| 60 | Tokat | 1 | 17 | 12 | 1 | 0 | 8 | 1 / 0 / 0 / 11 | 5 | 0 | 100 | 0 | 2 |
| 61 | Trabzon | 1 | 14 | 8 | 1 | 0 | 12 | 1 / 0 / 0 / 7 | 14 | 0 | 100 | 0 | 1 |
| 62 | Tunceli | 1 | 15 | 10 | 0 | 0 | 0 | 0 / 0 / 0 / 10 | 6 | 0 | 100 | 0 | 4 |
| 63 | Şanlıurfa | 1 | 13 | 13 | 2 | 0 | 23 | 3 / 0 / 0 / 10 | 15 | 0 | 100 | 0 | 4 |
| 64 | Uşak | 1 | 14 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 21 | 0 | 100 | 0 | 1 |
| 65 | Van | 1 | 14 | 11 | 1 | 0 | 18 | 2 / 0 / 0 / 9 | 21 | 0 | 100 | 0 | 6 |
| 66 | Yozgat | 1 | 14 | 8 | 0 | 0 | 0 | 0 / 0 / 0 / 8 | 7 | 0 | 100 | 0 | 1 |
| 67 | Zonguldak | 1 | 13 | 12 | 0 | 0 | 0 | 0 / 0 / 0 / 12 | 30 | 0 | 100 | 0 | 4 |
| 68 | Aksaray | 1 | 16 | 7 | 1 | 0 | 14 | 1 / 0 / 0 / 6 | 25 | 0 | 100 | 0 | 1 |
| 69 | Bayburt | 1 | 11 | 12 | 0 | 0 | 0 | 0 / 0 / 0 / 12 | 0 | 0 | 100 | 0 | 3 |
| 70 | Karaman | 1 | 12 | 10 | 0 | 0 | 0 | 0 / 0 / 0 / 10 | 0 | 0 | 100 | 0 | 2 |
| 71 | Kırıkkale | 1 | 9 | 6 | 0 | 0 | 0 | 0 / 0 / 0 / 6 | 0 | 0 | 100 | 0 | 3 |
| 72 | Batman | 1 | 11 | 10 | 0 | 0 | 0 | 0 / 0 / 0 / 10 | 36 | 0 | 100 | 0 | 3 |
| 73 | Şırnak | 1 | 9 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 0 | 0 | 100 | 0 | 2 |
| 74 | Bartın | 1 | 11 | 11 | 0 | 0 | 0 | 0 / 0 / 0 / 11 | 9 | 0 | 100 | 0 | 3 |
| 75 | Ardahan | 1 | 9 | 10 | 0 | 0 | 0 | 0 / 0 / 0 / 10 | 0 | 0 | 100 | 0 | 3 |
| 76 | Iğdır | 1 | 10 | 9 | 0 | 0 | 0 | 0 / 0 / 0 / 9 | 0 | 0 | 100 | 0 | 0 |
| 77 | Yalova | 1 | 12 | 3 | 0 | 0 | 0 | 0 / 0 / 0 / 3 | 0 | 0 | 100 | 0 | 2 |
| 78 | Karabük | 1 | 12 | 11 | 4 | 0 | 45 | 5 / 0 / 0 / 6 | 16 | 0 | 100 | 0 | 3 |
| 79 | Kilis | 1 | 8 | 13 | 2 | 0 | 23 | 3 / 0 / 0 / 10 | 0 | 0 | 100 | 0 | 2 |
| 80 | Osmaniye | 1 | 5 | 8 | 0 | 0 | 0 | 0 / 0 / 0 / 8 | 40 | 0 | 100 | 0 | 3 |
| 81 | Düzce | 1 | 11 | 13 | 1 | 0 | 7 | 1 / 0 / 0 / 12 | 0 | 0 | 100 | 0 | 4 |
|  | Toplam |  | 1168 | 830 | 95 | 3 | 14 | 118 / 5 / 7 / 700 | 17 | 2 | 100 | 1 | 197 |

## Asgari hedefler

Ayraç içindeki sayı, birinci hedefte ildeki mekân, ötekilerde eksik kalan kayıt sayısıdır.

- **Her ilde en az 3 mekân.** Tutmayan 71 il: Adana (2), Adıyaman (1), Ağrı (0), Amasya (0), Ankara (2), Antalya (2), Artvin (0), Aydın (1), Bilecik (0), Bingöl (0), Bitlis (0), Bolu (1), Burdur (1), Bursa (1), Çanakkale (0), Çankırı (0), Çorum (2), Denizli (0), Edirne (0), Erzincan (0), Erzurum (2), Giresun (0), Gümüşhane (0), Hakkâri (0), Hatay (2), Isparta (1), Mersin (2), İstanbul (2), İzmir (2), Kars (2), Kastamonu (0), Kayseri (0), Kırklareli (0), Kırşehir (0), Kocaeli (0), Konya (2), Kütahya (0), Malatya (2), Manisa (1), Kahramanmaraş (1), Muğla (1), Muş (0), Nevşehir (1), Niğde (0), Ordu (2), Rize (1), Sakarya (0), Siirt (0), Sivas (0), Tekirdağ (1), Tokat (1), Trabzon (1), Tunceli (0), Şanlıurfa (2), Uşak (0), Van (1), Yozgat (0), Zonguldak (0), Aksaray (1), Bayburt (0), Karaman (0), Kırıkkale (0), Batman (0), Şırnak (0), Bartın (0), Ardahan (0), Iğdır (0), Yalova (0), Kilis (2), Osmaniye (0), Düzce (1).
- **Ulaşma yolu boş lezzet yok.** Tutmayan 80 il: Adana (10), Adıyaman (10), Afyonkarahisar (7), Ağrı (11), Amasya (12), Ankara (7), Antalya (5), Artvin (8), Aydın (11), Balıkesir (7), Bilecik (6), Bingöl (11), Bitlis (9), Bolu (8), Burdur (8), Bursa (10), Çanakkale (7), Çankırı (11), Çorum (7), Denizli (9), Diyarbakır (9), Edirne (7), Erzincan (11), Erzurum (7), Eskişehir (5), Gaziantep (5), Giresun (11), Gümüşhane (8), Hakkâri (13), Hatay (7), Isparta (12), Mersin (7), İstanbul (7), İzmir (6), Kars (7), Kastamonu (11), Kayseri (13), Kırklareli (7), Kırşehir (9), Kocaeli (7), Konya (4), Kütahya (13), Malatya (9), Manisa (9), Kahramanmaraş (13), Mardin (4), Muğla (8), Muş (9), Nevşehir (9), Niğde (7), Ordu (9), Rize (9), Sakarya (8), Samsun (8), Siirt (10), Sinop (7), Sivas (11), Tekirdağ (8), Tokat (11), Trabzon (7), Tunceli (10), Şanlıurfa (10), Uşak (11), Van (9), Yozgat (8), Zonguldak (12), Aksaray (6), Bayburt (12), Karaman (10), Kırıkkale (6), Batman (10), Şırnak (11), Bartın (11), Ardahan (10), Iğdır (9), Yalova (3), Karabük (6), Kilis (10), Osmaniye (8), Düzce (12).
- **“Diğer” türünde kayıt yok.** Tutmayan 76 il: Adana (1), Adıyaman (1), Afyonkarahisar (3), Ağrı (1), Amasya (2), Ankara (3), Antalya (1), Artvin (3), Aydın (1), Balıkesir (2), Bilecik (2), Bingöl (5), Bitlis (1), Bolu (1), Burdur (1), Bursa (1), Çanakkale (7), Çankırı (1), Çorum (3), Denizli (5), Diyarbakır (2), Edirne (2), Erzincan (3), Erzurum (2), Eskişehir (2), Gaziantep (2), Giresun (3), Gümüşhane (2), Hakkâri (2), Hatay (3), Isparta (2), Mersin (2), İstanbul (9), İzmir (5), Kars (3), Kastamonu (4), Kayseri (8), Kırklareli (2), Kırşehir (2), Kocaeli (3), Kütahya (2), Malatya (1), Kahramanmaraş (3), Muğla (2), Muş (1), Nevşehir (3), Niğde (1), Ordu (3), Rize (1), Sakarya (2), Samsun (2), Siirt (3), Sinop (2), Sivas (3), Tekirdağ (3), Tokat (2), Trabzon (1), Tunceli (4), Şanlıurfa (4), Uşak (1), Van (6), Yozgat (1), Zonguldak (4), Aksaray (1), Bayburt (3), Karaman (2), Kırıkkale (3), Batman (3), Şırnak (2), Bartın (3), Ardahan (3), Yalova (2), Karabük (3), Kilis (2), Osmaniye (3), Düzce (4).
