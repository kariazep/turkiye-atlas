// Uygulayıcı testlerinin uydurma verisi: iki küçük ve geçerli il dosyası; gerçek içerik değildir.
const base = { sources: ['OpenStreetMap', 'Wikidata'], verifiedOn: '2026-12-01' };
const place = (id, name, lat, patch = {}) => {
  const { fee, museumCard, ids, ...rest } = patch;
  return {
    id,
    name,
    district: 'Merkez',
    kind: 'kale',
    lat,
    lon: 35.5,
    ...rest,
    why: 'Test için yazılmış örnek not.',
    ...(fee && { fee, museumCard }),
    ...(ids && { ids }),
    ...base,
  };
};
const food = (id, name, patch = {}) => ({
  id,
  name,
  category: 'yemek',
  registered: true,
  registrationType: 'mahreç',
  description: 'Test için yazılmış örnek açıklama.',
  ...patch,
  ...base,
});

export const kayseri = () => ({
  schemaVersion: 2,
  province: 38,
  updatedOn: '2026-12-21',
  contentLevel: 1,
  places: [
    place('38-ornek-kale', 'Örnek Kale', 38.7),
    place('38-ornek-muze', 'Örnek Müze', 38.8, {
      kind: 'muze',
      hook: 'Örnek kanca.',
      priority: 'vakit-varsa',
      fee: 'ucretli',
      museumCard: true,
      ids: { osm: 'way/1' },
    }),
  ],
  foods: [
    food('38-ornek-manti', 'Örnek Mantı'),
    food('38-ornek-pastirma', 'Örnek Pastırma', {
      registration: { no: 7, date: '2001-02-03', holder: 'Örnek Oda', area: 'Kayseri' },
      howToFind: 'Örnek çarşıda satılır.',
      badges: ['turizm-koyu'],
    }),
  ],
  venues: [
    {
      id: '38-ornek-lokanta',
      name: 'Örnek Lokanta',
      district: 'Merkez',
      address: '',
      lat: null,
      lon: null,
      foods: ['38-ornek-manti'],
      why: 'Test için yazılmış örnek not.',
      ...base,
    },
  ],
  buys: [
    {
      id: '38-ornek-hali',
      name: 'Örnek Halı',
      kind: 'el-sanati',
      description: 'Test için yazılmış örnek açıklama.',
      ...base,
    },
  ],
});

export const malatya = () => ({
  schemaVersion: 2,
  province: 44,
  updatedOn: '2026-12-21',
  contentLevel: 1,
  places: [place('44-ornek-kopru', 'Örnek Köprü', 38.4)],
  foods: [],
  venues: [],
});

export const toText = (data) => `${JSON.stringify(data, null, 2)}\n`;

// Klasörden okunmuş gibi: ad ve metin.
export const sampleAtlas = () => [
  { name: '38-kayseri.json', text: toText(kayseri()) },
  { name: '44-malatya.json', text: toText(malatya()) },
];

export const list = (rows, patch = {}) => ({ source: 'Wikipedia (en)', readOn: '2026-12-24', rows, ...patch });

// Uygulanabilir bir kimlik adayı: adı uyar, öğesi ortak değildir.
export const candidate = (key, patch = {}) => ({
  key,
  osm: 'way/10',
  fetchedOn: '2026-12-14',
  name: 'Örnek',
  lat: 38.7,
  lon: 35.5,
  nameMatches: true,
  shared: false,
  ...patch,
});
