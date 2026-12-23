// Elle kurulmuş örnek Overpass yanıtı ("out geom" biçimi): Elazığ yerine geçen küçük bir il. Gerçek sınır değildir.
//
//   lat 38,9  ┌──────w1──────┬──────w2──────┐
//             │              │              │ w9 ┌───────┐
//          w6 │ Elazığ Merkez w7   Palu     ├────┤ Komşu │  (başka ilin ilçesi; w3 ortak)
//             │   ┌─────┐    │              w3   └───────┘
//             │   │ Ağın│w8  │              │
//   lat 38,3  └───┴─────┴w5──┴──────w4──────┘
//   lon      38,9          39,5           40,1
// Ağın (w8) Merkez'in içinde bir deliktir. Palu'nun iki adası vardır: w10 büyükçe, w11 küçük (atılır). Keban (w12), bütün
// sınırı aynı zamanda il sınırı olan ayrı bir ada ilçesidir.

export const SAMPLE_PLATE = 23;
export const SAMPLE_BASE = '2026-12-20T00:00:00Z';

const round7 = (value) => Math.round(value * 1e7) / 1e7;

// İki nokta arasında, eşikten küçük ve büyük girintileri olan ayrıntılı çizgi.
function wavy([lat1, lon1], [lat2, lon2], steps = 60) {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps;
    const bend = index === 0 || index === steps ? 0 : 0.012 * Math.sin(t * Math.PI * 4) + 0.0004 * Math.sin(index * 2.3);
    return { lat: round7(lat1 + (lat2 - lat1) * t + bend), lon: round7(lon1 + (lon2 - lon1) * t + bend) };
  });
}

function box(lat, lon, size) {
  const corners = [
    [lat, lon],
    [lat, lon + size],
    [lat + size, lon + size],
    [lat + size, lon],
    [lat, lon],
  ];
  return corners.map(([a, b]) => ({ lat: round7(a), lon: round7(b) }));
}

const NW = [38.9, 38.9];
const N = [38.9, 39.5];
const NE = [38.9, 40.1];
const SE = [38.3, 40.1];
const S = [38.3, 39.5];
const SW = [38.3, 38.9];

const WAYS = {
  1: wavy(NW, N),
  2: wavy(N, NE),
  3: wavy(NE, SE),
  4: wavy(SE, S),
  // Saat yönünün tersine çizilmiş: halka kurulurken ters çevrilir.
  5: wavy(SW, S),
  6: wavy(SW, NW),
  7: wavy(N, S),
  8: box(38.5, 39.1, 0.1),
  9: [{ lat: NE[0], lon: NE[1] }, { lat: 38.9, lon: 40.6 }, { lat: 38.3, lon: 40.6 }, { lat: SE[0], lon: SE[1] }],
  10: box(39.1, 39.7, 0.05),
  11: box(39.1, 39.9, 0.001),
  12: box(39.1, 39.1, 0.08),
};

const way = (ref, role = 'outer') => ({ type: 'way', ref, role, geometry: WAYS[ref].map((node) => ({ ...node })) });

function district(id, name, members) {
  return { type: 'relation', id, tags: { boundary: 'administrative', admin_level: '6', name }, members };
}

export function sampleResponse() {
  return {
    version: 0.6,
    osm3s: { timestamp_osm_base: SAMPLE_BASE },
    elements: [
      {
        type: 'relation',
        id: 100,
        tags: { boundary: 'administrative', admin_level: '4', 'ISO3166-2': 'TR-23', name: 'Elazığ' },
        members: [...[1, 2, 3, 4, 5, 6, 10, 11, 12].map((ref) => way(ref)), { type: 'relation', ref: 201, role: 'subarea' }],
      },
      district(201, 'Elazığ Merkez', [
        { type: 'node', ref: 1, role: 'admin_centre', lat: 38.67, lon: 39.22 },
        way(1),
        way(7, ''),
        way(5),
        way(6),
        way(8, 'inner'),
      ]),
      district(202, 'Palu', [way(2), way(3), way(4), way(7), way(10), way(11)]),
      district(203, 'Ağın', [way(8)]),
      district(204, 'Keban', [way(12)]),
      district(300, 'Komşu', [way(3), way(9)]),
    ],
  };
}

export const relationOf = (data, id) => data.elements.find((element) => element.id === id);
