Required Notice: Copyright (c) 2026 kariazep (https://github.com/kariazep)

# Lisans kapsamı ve atıflar

## Hangi lisans neyi kapsar

| Kapsam | Lisans | Metin ya da atıf |
|---|---|---|
| Kod: uygulama kodu, betikler, Android projesi, iş akışları | PolyForm Noncommercial 1.0.0 | `LICENSE.md` |
| Atlas kayıt metinleri (`src/data/atlas/`) ve belgeler | Creative Commons BY-NC-SA 4.0 | `LICENSE-CONTENT.txt` |
| `data-raw/osm/` ve OpenStreetMap'ten türeyen veri (atlas kayıtlarındaki OpenStreetMap kaynaklı koordinat ve adresler dahil) | ODbL 1.0 | © OpenStreetMap katkıda bulunanlar |
| `src/data/districts/` ve `data-raw/ilce/` (OpenStreetMap'ten sadeleştirilmiş ilçe sınırları ve köken kayıtları) | ODbL 1.0 | © OpenStreetMap katkıda bulunanlar |
| `data-raw/kimlik/` (atlas kayıtlarının OpenStreetMap'teki karşılıkları; `data-raw/osm/` dosyalarından türetildi) | ODbL 1.0 | © OpenStreetMap katkıda bulunanlar |
| `data-raw/sokak/` (atlas adreslerindeki sokakların OpenStreetMap çizgileri ve Nominatim ters arama yanıtları) | ODbL 1.0 | © OpenStreetMap katkıda bulunanlar |
| `data-raw/wikidata/` ve ondan türeyen il merkezi koordinatları (`src/data/province-centers.json`) | CC0 1.0 | Wikidata |

Koordinat ve harita verisi kendi lisanslarında kalır; bu depo onlara ek kısıt koymaz. Aşağıdaki üçüncü taraf bileşenler de kendi lisanslarındadır.

## Veri kaynakları
- **OpenStreetMap:** yer ve mekânların bir kısmının koordinatı, adresi ve öğe kimliği; mekânların bir kısmının sokak çizgisinden hesaplanan yaklaşık konumu; ilçe sınırlarının çizimi (`src/data/districts/`; `scripts/fetch-districts.mjs` ile sadeleştirildi). © OpenStreetMap katkıda bulunanlar, ODbL 1.0 (lisans metni: <https://opendatacommons.org/licenses/odbl/1-0/>).
- **Wikidata:** ham başvuru verisi ve il merkezlerinin koordinatı (`src/data/province-centers.json`; `scripts/build-province-graph.mjs` ile seçildi). CC0 1.0.
- **Natural Earth:** il sınırları ve harita çizimi (`src/data/turkey-map.json`; Natural Earth 10m Admin-1 verisinden `scripts/build-turkey-map.mjs` ile sadeleştirildi). Kamu malı. İl komşulukları (`src/data/province-neighbors.json`) bu çizimden türetildi.
- **Meteoroloji Genel Müdürlüğü:** illerin “Ne zaman gidilir” ayları (`src/data/atlas/`); kurumun il istatistik sayfalarındaki aylık ortalama en yüksek sıcaklık ve yağışlı gün sayısından çıkarıldı, sayfalardaki sayılar bu depoda tutulmaz.

Her atlas kaydının dayandığı kaynakların adları kaydın `sources` alanındadır.

## Yazı tipleri

| Paket | Lisans |
|---|---|
| `@fontsource-variable/inter` | OFL-1.1 |
| `@fontsource-variable/source-serif-4` | OFL-1.1 |

## Çalışma zamanı bağımlılıkları

| Paket | Lisans |
|---|---|
| `@capacitor/android` | MIT |
| `@capacitor/app` | MIT |
| `@capacitor/core` | MIT |
| `@capacitor/filesystem` | MIT |
| `@capacitor/geolocation` | MIT |
| `@capacitor/share` | MIT |
| `react` | MIT |
| `react-dom` | MIT |

Bu liste `package.json` içindeki doğrudan bağımlılıkları kapsar. Android derlemesinin ayrıca indirdiği kitaplıkların (AndroidX ve `@capacitor/geolocation` üzerinden gelen Google Play hizmetleri konum kitaplığı gibi) lisansları bu belge için doğrulanmadı.

Bu belge hukuki danışmanlık değildir.
