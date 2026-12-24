// GPX okuyucusu: başka uygulamaların dosyaları okunur; bozuk, yarım ya da kötü niyetli dosya kodla geri çevrilir. Okuyucu
// hiçbir girdide hata fırlatmaz ve süresi dosyanın boyuyla doğru orantılıdır.
import { describe, expect, it, vi } from 'vitest';
import { randomOf } from '../journal/tripJournals.testHelper';
import { MAX_GPX_BYTES, MAX_GPX_POINTS, readGpx, readGpxFile, type GpxPoint } from './gpx';
import { encode, ourFile, shown, wpt } from './gpx.testHelper';

const read = (text: string) => shown(readGpx(encode(text)));
const gpx = (body: string) => `<gpx version="1.1" creator="test">${body}</gpx>`;
const named = (name: string) => gpx(`<wpt lat="38.5" lon="39.25"><name>${name}</name></wpt>`);
const nameOf = (name: string) => {
  const result = readGpx(encode(named(name)));
  return result.ok ? result.points[0].name : result.error;
};
const CASTLE = 'Harput Kalesi 38.70343 39.25764';

describe('kendi dosyamız', () => {
  const HEAD = `<gpx version="1.1" creator="Türkiye Atlası" xmlns="http://www.topografix.com/GPX/1/1">
 <metadata>
  <name>Gittiklerim</name>
  <desc>Türkiye Atlası'ndan. Konumlar: © OpenStreetMap katkıda bulunanlar (ODbL 1.0), Wikidata ve Vikipedi. Bir kısmı yaklaşıktır.</desc>
  <copyright author="OpenStreetMap katkıda bulunanlar">
   <license>https://opendatacommons.org/licenses/odbl/1-0/</license>
  </copyright>
 </metadata>`;
  const points: GpxPoint[] = [
    { name: 'Harput Kalesi', lat: 38.70343, lon: 39.25764 },
    { name: 'Amca\'nın Yeri & "Şubesi" <2>', lat: 38.67499, lon: 39.22396 },
    { name: 'Çay 👨‍👩‍👧 İĞÜŞÖÇ ığüşöç 𝄞', lat: 36, lon: 42.1 },
    { name: '&amp; &lt;b&gt;', lat: 41.95, lon: 26.00001 },
  ];

  it('aynı noktaları ve adları verir; kaçışlı ve emojili ad da aynıdır', () => {
    expect(readGpx(encode(ourFile(points, false, HEAD)))).toStrictEqual({ ok: true, points });
  });

  it('rota dosyasında adlar numarasıyla gelir; duraklar rte içinden ikinci kez alınmaz', () => {
    expect(readGpx(encode(ourFile(points, true, HEAD)))).toStrictEqual({
      ok: true,
      points: points.map((point, index) => ({ ...point, name: `${index + 1}. ${point.name}` })),
    });
  });
});

describe('başka uygulamaların dosyaları', () => {
  it('Organic Maps', () => {
    expect(
      read(`<?xml version="1.0"?>
<gpx version="1.1" creator="Organic Maps" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>Yer işaretlerim</name>
  </metadata>
  <wpt lat="38.703430" lon="39.257640">
    <name>Harput Kalesi</name>
    <cmt>Gün batımı</cmt>
    <extensions>
      <xsi:gpx><color>#E51B23</color></xsi:gpx>
    </extensions>
  </wpt>
  <trk>
    <name>Yürüyüş</name>
    <trkseg><trkpt lat="38.1" lon="39.1"><ele>1067.5</ele></trkpt></trkseg>
  </trk>
</gpx>`),
    ).toEqual([CASTLE]);
  });

  it('OsmAnd', () => {
    expect(
      read(`<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<gpx version="1.1" creator="OsmAnd~ 4.7.10" xmlns="http://www.topografix.com/GPX/1/1" xmlns:osmand="https://osmand.net/docs/technical/osmand-file-formats/osmand-gpx">
  <metadata>
    <name>favorites</name>
    <time>2026-12-01T09:00:00Z</time>
  </metadata>
  <wpt lat="38.7034321" lon="39.2576409">
    <ele>1280.5</ele>
    <time>2026-12-01T08:55:12Z</time>
    <name>Harput Kalesi</name>
    <desc>Kapısı dokuzda açılıyor</desc>
    <link href="https://example.org/?a=1&amp;b=2" />
    <type>Gezilecek</type>
    <extensions>
      <osmand:name>Başka ad</osmand:name>
      <osmand:icon>special_star</osmand:icon>
      <osmand:color>#ffd00d0d</osmand:color>
    </extensions>
  </wpt>
  <wpt lat="38.4" lon="38.36"/>
  <extensions>
    <osmand:points_groups><group name="Gezilecek" color="#ffd00d0d" /></osmand:points_groups>
  </extensions>
</gpx>`),
    ).toEqual([CASTLE, 'Adsız nokta 38.4 38.36']);
  });

  it('GPX 1.0: wpt kökün altında, ardından başka ad alanlarının öğeleriyle', () => {
    expect(
      read(`<?xml version="1.0" encoding="ISO-8859-1"?>
<gpx version="1.0" creator="Eski" xmlns="http://www.topografix.com/GPX/1/0" xmlns:topografix="http://www.topografix.com/GPX/Private/TopoGrafix/0/2">
<time>2002-02-27T17:18:33Z</time><bounds minlat="38" minlon="39" maxlat="39" maxlon="40"/>
<wpt lat="+38.70343" lon="39.25764"><ele>4.46</ele><name><![CDATA[Harput Kalesi]]></name><sym>Dot</sym><topografix:name>Öteki</topografix:name></wpt>
<extra><wpt lat="1" lon="1"/></extra>
</gpx>`),
    ).toEqual([CASTLE]);
  });

  it('ad alanı ön ekli dosya', () => {
    expect(
      read(`<g:gpx version="1.1" xmlns:g="http://www.topografix.com/GPX/1/1"><g:wpt lat='38.70343' lon='39.25764'><g:name>Harput Kalesi</g:name></g:wpt></g:gpx>`),
    ).toEqual([CASTLE]);
  });

  it('BOM’lu ve CRLF’li dosya; öznitelikler satırlara bölünmüş ve ters sırada', () => {
    const body = `<?xml version="1.0"?>\n<!-- <gpx> -->\n<gpx\n>\n<wpt\n  lon = "39.25764"\n  lat = " 38.70343 "\n>\n<name>\n  Harput\n  Kalesi\n</name>\n</wpt\n>\n</gpx>\n<!-- son -->\n`;
    expect(read(`\uFEFF${body.replaceAll('\n', '\r\n')}`)).toEqual([CASTLE]);
  });

  it('adın içindeki CDATA, varlık, sayısal başvuru ve yorum', () => {
    expect(nameOf('A<![CDATA[ & <b> ]]>B')).toBe('A & <b> B');
    expect(nameOf('&lt;&gt;&amp;&quot;&apos;&#304;&#x131;&#x1F600;&#0000065;')).toBe('<>&"\'İı😀A');
    expect(nameOf('Harput<!-- not -->&#32;Kalesi')).toBe('Harput Kalesi');
    // İçteki öğenin metni ada girmez.
    expect(nameOf('Harput <b>eski</b>Kalesi')).toBe('Harput Kalesi');
  });
});

describe('geri çevrilen dosya', () => {
  const kml = '<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark/></Document></kml>';
  const point = '<wpt lat="38.5" lon="39.25"><name>Bağ</name></wpt>';
  const cases: Record<string, [text: string, code: string]> = {
    'boş dosya': ['', 'not-gpx'],
    'yalnızca boşluk': [' \r\n ', 'not-gpx'],
    'düz metin': ['Harput Kalesi 38.70343 39.25764', 'not-gpx'],
    JSON: ['{"type":"FeatureCollection","features":[]}', 'not-gpx'],
    HTML: ['<!DOCTYPE html>\n<html lang="tr"><head><title>Oturum aç</title></head><body><br></body></html>', 'not-gpx'],
    'küçük harfli HTML': ['<!doctype html><html></html>', 'not-gpx'],
    'türsüz HTML': ['<html><gpx></gpx></html>', 'not-gpx'],
    KML: [kml, 'not-gpx'],
    'büyük harfli kök': [`<GPX>${point}</GPX>`, 'not-gpx'],
    'noktası olmayan dosya': [gpx('<metadata><name>Boş</name></metadata>'), 'no-points'],
    'tek etiketli kök': ['<gpx/>', 'no-points'],
    'yalnızca iz': [gpx('<trk><trkseg><trkpt lat="38" lon="39"/></trkseg></trk>'), 'tracks-only'],
    'yalnızca rota': [gpx('<rte><rtept lat="38" lon="39"><name>Durak</name></rtept></rte>'), 'tracks-only'],
    'kapanmayan kök': [`<gpx>${point}`, 'malformed'],
    'kapanmayan nokta': ['<gpx><wpt lat="38.5" lon="39.25"><name>Bağ</name></gpx>', 'malformed'],
    'yanlış sırada kapanan öğe': [gpx('<wpt lat="38.5" lon="39.25"><name>Bağ</wpt></name>'), 'malformed'],
    'fazladan kapanış': [`${gpx(point)}</gpx>`, 'malformed'],
    'ikinci kök': [gpx(point) + gpx(point), 'malformed'],
    'kökten sonra metin': [`${gpx(point)} son`, 'malformed'],
    'tırnaksız öznitelik': ['<gpx><wpt lat=38.5 lon=39.25/></gpx>', 'malformed'],
    'bitişik öznitelik': ['<gpx><wpt lat="38.5"lon="39.25"/></gpx>', 'malformed'],
    'yinelenen enlem': ['<gpx><wpt lat="38.5" lat="38.6" lon="39.25"/></gpx>', 'malformed'],
    'öznitelikte <': ['<gpx><wpt lat="38.5" lon="39.25" a="<"/></gpx>', 'malformed'],
    'eksik boylam': [gpx('<wpt lat="38.5"><name>Bağ</name></wpt>'), 'malformed'],
    'bilinmeyen varlık': [named('Bağ&nbsp;evi'), 'malformed'],
    'açıkta &': [gpx(`<wpt lat="38.5" lon="39.25"><desc>A & B</desc></wpt>`), 'malformed'],
    'vekil harfe başvuru': [named('&#xD83D;&#xDE00;'), 'malformed'],
    'sınır dışı başvuru': [named('&#x110000;'), 'malformed'],
    'bozuk başvuru': [named('&#x;'), 'malformed'],
    'bitmeyen CDATA': [named('<![CDATA[Bağ'), 'malformed'],
    'bitmeyen yorum': [`<gpx><!-- ${point}</gpx>`, 'malformed'],
    'belge türü': [`<!DOCTYPE gpx>${gpx(point)}`, 'malformed'],
    'dış tanımlı belge türü': [`<!DOCTYPE gpx SYSTEM "file:///etc/passwd">${gpx(point)}`, 'malformed'],
    'iç içe varlık tanımı': [
      `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;">]>${named('&lol2;')}`,
      'malformed',
    ],
    'tek başına varlık tanımı': [`<!ENTITY lol "lol">${gpx(point)}`, 'malformed'],
    'kökün içinde belge türü': [gpx(`<!DOCTYPE html>${point}`), 'malformed'],
  };
  for (const [name, [text, code]] of Object.entries(cases)) {
    it(`${name}: ${code}`, () => {
      expect(read(text)).toBe(code);
    });
  }

  it('sayı olmayan ya da sonsuz enlem ve boylam dosyayı bozuk sayar; sayı yazılışları kabul edilir', () => {
    for (const bad of ['', ' ', 'abc', '38,5', '38.5N', '0x26', 'NaN', 'Infinity', '1e999', '3 8', '--38', '.', '1-2']) {
      expect(read(gpx(`<wpt lat="${bad}" lon="39.25"/>`)), `lat ${bad}`).toBe('malformed');
      expect(read(gpx(`<wpt lat="38.5" lon="${bad}"/>`)), `lon ${bad}`).toBe('malformed');
    }
    for (const good of ['38.5', '+38.5', ' 38.50 ', '3.85E1', '38.500001', '&#51;8.5']) {
      expect(read(gpx(`<wpt lat="${good}" lon="39.25"/>`)), good).toEqual(['Adsız nokta 38.5 39.25']);
    }
    // İzin noktası okunmaz.
    expect(read(gpx(`${point}<trk><trkseg><trkpt lat="abc"/></trkseg></trk>`))).toEqual(['Bağ 38.5 39.25']);
  });

  it('UTF-8 olmayan dosya GPX sayılmaz', () => {
    const latin = Uint8Array.from(named('Ba\u00f0'), (char) => char.charCodeAt(0));
    expect(shown(readGpx(latin))).toBe('not-gpx');
    const utf16 = new Uint8Array(new Uint16Array(Array.from(`\uFEFF${named('Bağ')}`, (char) => char.charCodeAt(0))).buffer);
    expect(shown(readGpx(utf16))).toBe('not-gpx');
    // UTF-8 içinde yazılmış tek vekil harf de geçersizdir.
    const [head, tail] = named('#').split('#').map(encode);
    expect(shown(readGpx(new Uint8Array([...head, 0xed, 0xa0, 0x80, ...tail])))).toBe('not-gpx');
  });

  it('nerede kesilirse kesilsin yarım dosya nokta vermez', () => {
    const text = ourFile([{ name: 'Bağ & "ev"', lat: 38.5, lon: 39.25 }], true).trimEnd();
    expect(read(text)).toHaveLength(1);
    const root = text.indexOf('<gpx') + 4;
    for (let length = 0; length < text.length; length += 1) {
      expect(read(text.slice(0, length)), `ilk ${length} harf`).toBe(length < root ? 'not-gpx' : 'malformed');
    }
  });
});

describe('sınırlar', () => {
  it('2 MB okunur, bir bayt fazlası okunmaz', () => {
    const text = named('Bağ');
    const exact = `${text}${' '.repeat(MAX_GPX_BYTES - encode(text).length)}`;
    expect(MAX_GPX_BYTES).toBe(2 * 1024 * 1024);
    expect(read(exact)).toEqual(['Bağ 38.5 39.25']);
    expect(read(`${exact} `)).toBe('too-large');
  });

  it('2.000 nokta kabul edilir, 2.001 edilmez; yinelenenler de sayılır', () => {
    const points = (count: number) => Array.from({ length: count }, (_, index) => ({ name: `Yer ${index}`, lat: 38.5, lon: 39.25 }));
    const at = (count: number) => readGpx(encode(ourFile(points(count))));
    expect(MAX_GPX_POINTS).toBe(2000);
    expect(at(2000)).toMatchObject({ ok: true, points: { length: 2000 } });
    expect(at(2001)).toStrictEqual({ ok: false, error: 'too-many-points' });
    expect(read(gpx(wpt(points(1)[0]).repeat(2000)))).toEqual(['Yer 0 38.5 39.25']);
    expect(read(gpx(wpt(points(1)[0]).repeat(2001)))).toBe('too-many-points');
  });

  it('büyük dosyanın içeriği hiç istenmez; okunamayan dosya hata kodu döndürür, hata fırlatmaz', async () => {
    const buffer = async () => encode(named('Bağ')).buffer as ArrayBuffer;
    expect(shown(await readGpxFile({ size: MAX_GPX_BYTES, arrayBuffer: buffer }))).toEqual(['Bağ 38.5 39.25']);
    const arrayBuffer = vi.fn(buffer);
    expect(shown(await readGpxFile({ size: MAX_GPX_BYTES + 1, arrayBuffer }))).toBe('too-large');
    expect(arrayBuffer).not.toHaveBeenCalled();
    // Boyunu eksik söyleyen dosya da okununca geri çevrilir.
    expect(shown(await readGpxFile({ size: 0, arrayBuffer: async () => new ArrayBuffer(MAX_GPX_BYTES + 1) }))).toBe('too-large');
    expect(shown(await readGpxFile({ size: 10, arrayBuffer: () => Promise.reject(new Error('erişim yok')) }))).toBe('malformed');
  });
});

describe('noktanın adı ve yeri', () => {
  it('boş, yalnızca boşluk ya da yalnızca görünmeyen karakter olan ad “Adsız nokta”dır', () => {
    for (const name of ['', '   ', '\n\t\u00a0', '&#1;\u0007\u0085', '\u200b\u200d', '\u202e', '&#xFFFE;', '<![CDATA[]]>']) {
      expect(nameOf(name), JSON.stringify(name)).toBe('Adsız nokta');
    }
    expect(read(gpx('<wpt lat="38.5" lon="39.25"><name/></wpt>'))).toEqual(['Adsız nokta 38.5 39.25']);
  });

  it('denetim karakterleri ve yazı yönünü çeviren işaretler atılır, boşluklar teke iner', () => {
    expect(nameOf(' Ha\u0000r\u0007put\u009f \r\n\t  Kale&#27;si\u007f\uffff ')).toBe('Harput Kalesi');
    expect(nameOf('Harput\u202e \u2066Kalesi\u2069')).toBe('Harput Kalesi');
    expect(nameOf('Aile 👨‍👩‍👧')).toBe('Aile 👨‍👩‍👧');
  });

  it('80 harfe kesilir; vekil çift ortadan bölünmez, sonda boşluk kalmaz', () => {
    expect(nameOf('a'.repeat(200))).toBe('a'.repeat(80));
    expect(nameOf(`${'a'.repeat(79)}😀b`)).toBe('a'.repeat(79));
    expect(nameOf(`${'a'.repeat(78)}😀b`)).toBe(`${'a'.repeat(78)}😀`);
    expect(nameOf(`${'a'.repeat(79)} b`)).toBe('a'.repeat(79));
    expect(nameOf('😀'.repeat(100))).toBe('😀'.repeat(40));
  });

  it('nokta beş ondalığa yuvarlanır; aynı ad ve aynı yuvarlanmış nokta bire iner', () => {
    const at = (name: string, lat: number, lon = 39.25) => `<wpt lat="${lat}" lon="${lon}"><name>${name}</name></wpt>`;
    expect(read(gpx([at('Bağ', 38.500001), at(' Bağ ', 38.499996), at('Bağ', 38.50001), at('bağ', 38.5), at('Bağ', 38.5, 39.2500049)].join('')))).toEqual([
      'Bağ 38.5 39.25',
      'Bağ 38.50001 39.25',
      'bağ 38.5 39.25',
    ]);
  });
});

describe('bozuk dosyaya dayanıklılık', () => {
  const CODES = ['too-many-points', 'not-gpx', 'malformed', 'no-points', 'tracks-only'];

  it('rastgele bozulmuş 2.000 dosyada her zaman geçerli noktalar ya da kod döner', () => {
    const random = randomOf(20261223);
    const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
    const sources = [
      ourFile([{ name: 'Bağ & "ev"', lat: 38.5, lon: 39.25 }, { name: 'Çay 😀', lat: 40.1, lon: 29.7 }], true),
      '\uFEFF<g:gpx xmlns:g="x">\r\n<!-- not --><g:wpt lat=\'38.5\' lon=\'39.25\'><g:name><![CDATA[A & B]]>&#x131;</g:name></g:wpt><g:trk/></g:gpx>',
      gpx('<wpt lat="38.5" lon="39.25"/><wpt lat="1e1" lon="-.5"><ele>1</ele><name>x&lt;y</name><extensions><name>z</name></extensions></wpt>'),
    ].map(encode);
    const tokens = ['<', '>', '&', '"', "'", '/', '/>', '</', '<!', '<!--', '-->', '<![CDATA[', ']]>', '<?', '?>', '&#', ';', '&#x0;', '<!DOCTYPE', '<wpt', '</wpt>', '<name>', '</name>', '</gpx>', '\u0000', '\ufffe', 'lat="', ' ', '=', '😀'].map(encode);
    const outcomes = new Map<string, number>();
    for (let round = 0; round < 2000; round += 1) {
      let bytes = [...pick(sources)];
      // Çoğunda tek bozukluk: çok bozulan dosya hep aynı yerde düşerdi.
      for (let change = Math.floor(random() * random() * 5); change >= 0; change -= 1) {
        const from = Math.floor(random() * bytes.length);
        const to = Math.min(bytes.length, from + Math.floor(random() * 40));
        const kinds: (() => number[])[] = [
          () => bytes.slice(0, from),
          () => [...bytes.slice(0, from), ...bytes.slice(to)],
          () => [...bytes.slice(0, to), ...bytes.slice(from)],
          () => [...bytes.slice(0, from), ...pick(tokens), ...bytes.slice(from)],
          () => [...bytes.slice(0, from), ...pick(tokens), ...bytes.slice(to)],
          () => bytes.with(Math.min(from, bytes.length - 1), Math.floor(random() * 256)),
        ];
        bytes = bytes.length === 0 ? [60] : pick(kinds)();
      }
      const result = readGpx(Uint8Array.from(bytes));
      if (result.ok) {
        expect(result.points.length).toBeGreaterThan(0);
        for (const { name, lat, lon } of result.points) {
          expect(name).not.toBe('');
          expect(name.length).toBeLessThanOrEqual(80);
          expect(name).not.toMatch(/\p{Cs}/u);
          expect(Number.isFinite(lat) && Number.isFinite(lon)).toBe(true);
        }
      } else {
        expect(CODES).toContain(result.error);
      }
      const outcome = result.ok ? 'ok' : result.error;
      outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
    }
    // Bozucu gerçekten bozuyor ve hepsini aynı yoldan düşürmüyor.
    expect(outcomes.get('ok')).toBeGreaterThan(100);
    expect(outcomes.get('malformed')).toBeGreaterThan(500);
    expect(outcomes.get('not-gpx')).toBeGreaterThan(20);
  });

  // 2 MB'ı dolduran dosya: baş ve son parça, arası yinelenen parçayla.
  const filled = (head: string, unit: string, tail = '') => {
    const room = MAX_GPX_BYTES - encode(head + tail).length;
    return encode(`${head}${unit.repeat(Math.floor(room / encode(unit).length))}${tail}`);
  };
  const nameHead = '<gpx><wpt lat="38.5" lon="39.25"><name>';
  const nameTail = '</name></wpt></gpx>';
  const worst: Record<string, [bytes: () => Uint8Array, outcome: string]> = {
    'yalnızca <': [() => filled('', '<'), 'not-gpx'],
    'kökün içinde yalnızca <': [() => filled('<gpx>', '<'), 'malformed'],
    '100.000 öznitelik': [
      () => encode(gpx(`<wpt ${Array.from({ length: 100_000 }, (_, index) => `a${index}="b"`).join(' ')} lat="38.5" lon="39.25"/>`)),
      'Adsız nokta',
    ],
    'kökte 2 MB öznitelik': [() => filled('<gpx', ' a="&lt;"', '></gpx>'), 'no-points'],
    'çok uzun ad': [() => filled(nameHead, 'a', nameTail), 'a'.repeat(80)],
    'emojili çok uzun ad': [() => filled(nameHead, '😀', nameTail), '😀'.repeat(40)],
    'yalnızca boşluk olan ad': [() => filled(nameHead, ' \n', nameTail), 'Adsız nokta'],
    'yalnızca denetim karakteri olan ad': [() => filled(nameHead, '\u0001', nameTail), 'Adsız nokta'],
    'varlıklardan ad': [() => filled(nameHead, '&amp;', nameTail), '&'.repeat(80)],
    'sıfırlardan başvuru': [() => filled(`${nameHead}&#`, '0', `;${nameTail}`), 'malformed'],
    'çok parçalı ad': [() => filled(nameHead, 'a<!---->', nameTail), 'a'.repeat(80)],
    'CDATA’lardan ad': [() => filled(nameHead, '<![CDATA[]]>', nameTail), 'Adsız nokta'],
    'çok uzun öğe adı': [() => filled('<gpx><', 'a', '/></gpx>'), 'no-points'],
    'çok uzun iki öğe adı': [() => encode(gpx(`<${'a:'.repeat(400_000)}></${'a:'.repeat(400_000)}>`)), 'no-points'],
    'çok derin öğe': [() => filled('<gpx>', '<a>'), 'malformed'],
    'çok derin ve kapanan öğe': [() => encode(gpx(`${'<a>'.repeat(290_000)}${'</a>'.repeat(290_000)}`)), 'no-points'],
    'boş öğeler': [() => filled('<gpx>', '<a/>', '</gpx>'), 'no-points'],
    'öğeler arasında metin': [() => filled('<gpx>', '<a>b</a>c', '</gpx>'), 'no-points'],
    'kapanmayan yorum': [() => filled('<gpx>', '<!-- '), 'malformed'],
    'kapanmayan etiket': [() => filled('<gpx><wpt', ' '), 'malformed'],
    'kapanmayan tırnak': [() => filled('<gpx><wpt lat="', '3'), 'malformed'],
    'çok uzun enlem': [() => filled('<gpx><wpt lon="39.25" lat="38.5', '0', '"/></gpx>'), 'Adsız nokta'],
    'çok uzun bozuk enlem': [() => filled('<gpx><wpt lon="39.25" lat="', '1', 'x"/></gpx>'), 'malformed'],
    'işlem yönergeleri': [() => filled('', '<?a?>', '<gpx/>'), 'no-points'],
    '30.000’den çok geçerli nokta': [() => filled('<gpx>', '<wpt lat="38.5" lon="39.25"><name>Yer</name></wpt>\n', '</gpx>'), 'too-many-points'],
    'nokta olmayan öğeler': [() => filled('<gpx>', '<trkpt lat="38.5" lon="39.25"><name>&#65;</name></trkpt>\n', '</gpx>'), 'no-points'],
  };
  for (const [name, [make, outcome]] of Object.entries(worst)) {
    it(`2 MB’lık en kötü dosya 500 ms’nin altında sonuç ya da kod verir: ${name}`, () => {
      const bytes = make();
      expect(bytes.length).toBeLessThanOrEqual(MAX_GPX_BYTES);
      expect(bytes.length).toBeGreaterThan(1_000_000);
      let fastest = Infinity;
      // Yavaş çıkarsa yeniden ölçülür: makine o an yüklüyse tek ölçüm yanıltırdı.
      for (let attempt = 0; attempt < 3 && fastest >= 500; attempt += 1) {
        const start = performance.now();
        const result = readGpx(bytes);
        fastest = Math.min(fastest, performance.now() - start);
        expect(result.ok ? result.points[0].name : result.error).toBe(outcome);
      }
      expect(fastest).toBeLessThan(500);
    });
  }
});
