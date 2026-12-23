// Yalnızca testlerin kullandığı örnek rota (Elazığ). Atlas kayıtlarına bağlıdır; içerik değişince yalnızca burası güncellenir.
export const SAMPLE = {
  harput: 'yer:23-harput-kalesi',
  buzluk: 'yer:23-buzluk-magarasi',
  keban: 'yer:23-keban-baraji',
  hazar: 'yer:23-hazar-golu',
  palu: 'yer:23-palu-kalesi-ve-eski-palu',
  golan: 'yer:23-golan-kaplicalari',
} as const;
// Elazığ il merkezi: "Bulunduğum yer" örneğinin konumu.
export const CENTER = { lat: 38.6667, lon: 39.2167 };
// En kısa sıra: ilk durak Harput iken ve il merkezinden başlayınca.
export const FROM_FIRST = [SAMPLE.harput, SAMPLE.buzluk, SAMPLE.keban, SAMPLE.hazar, SAMPLE.palu, SAMPLE.golan];
export const FROM_CENTER = [SAMPLE.keban, SAMPLE.buzluk, SAMPLE.harput, SAMPLE.hazar, SAMPLE.palu, SAMPLE.golan];
