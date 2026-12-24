// Testlerin Overpass sunucusu: sorgudaki kimliklerden bildiklerini döndürür, istekleri ve anlarını saklar.

// "way/12" → sunucunun döndüreceği öğe; noktalar node'da doğrudan, ötekilerde center'dadır.
export function osmElement(osm, { lat, lon, tags = {} }) {
  const [type, id] = osm.split('/');
  const point = type === 'node' ? { lat, lon } : { center: { lat, lon } };
  return { type, id: Number(id), ...point, tags };
}

export function idsInQuery(query) {
  return [...query.matchAll(/(node|way|relation)\(id:([\d,]+)\)/g)].flatMap(([, type, ids]) => ids.split(',').map((id) => `${type}/${id}`));
}

// answer: her istekten önce çağrılır; bir nesne dönerse ({ status, body }) o yanıt verilir.
export function fakeOverpass(elements, { now = () => 0, answer = () => undefined } = {}) {
  const byId = new Map(elements.map((element) => [`${element.type}/${element.id}`, element]));
  const calls = [];
  const fetchImpl = async (url, init) => {
    init.signal.throwIfAborted();
    const query = init.body.get('data');
    calls.push({ url, query, at: now(), headers: init.headers });
    const custom = await answer(calls.length, init);
    const { status = 200, body = { elements: idsInQuery(query).flatMap((id) => byId.get(id) ?? []) } } = custom ?? {};
    return { ok: status === 200, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
  };
  return { fetchImpl, calls };
}
