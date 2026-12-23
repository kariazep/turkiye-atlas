import { describe, expect, it } from 'vitest';
import { NAME_SIZE, nameWidth, placeNames, type AreaAt, type NameAnchor } from './names';

const frame = { width: 312, height: 281 };
const area = (text: string, x: number, y: number): NameAnchor => ({ key: text, text, x, y, square: false });
const center = (text: string, x: number, y: number): NameAnchor => ({ ...area(text, x, y), square: true });
const texts = (anchors: NameAnchor[], marks: { x: number; y: number }[] = [], scale = 1) =>
  placeNames(anchors, marks, frame, scale).map(({ text }) => text);

describe('haritadaki adların yeri', () => {
  it('alan adı noktasına, il merkezinin adı karesinin altına yazılır', () => {
    expect(placeNames([area('Palu', 100, 100)], [], frame, 1)).toEqual([{ key: 'Palu', text: 'Palu', x: 100, y: 100 }]);
    const [name] = placeNames([center('Elazığ', 100, 100)], [], frame, 1);
    expect(name.x).toBe(100);
    expect(name.y).toBeGreaterThan(100 + 3 + NAME_SIZE / 2);
  });

  it('noktanın üstünde işaret varsa ad işaretin altına iner', () => {
    const [name] = placeNames([area('Palu', 100, 100)], [{ x: 100, y: 100 }], frame, 1);
    expect(name.x).toBe(100);
    expect(name.y).toBeGreaterThanOrEqual(100 + 18 + NAME_SIZE / 2);
  });

  it('ad işaretin öteki yanına geçmez', () => {
    // Nokta işaretin sağında; altı ve üstü başka işaretlerle dolu: sol yan boş olsa da oraya yazılmaz.
    const marks = [{ x: 100, y: 100 }, { x: 116, y: 58 }, { x: 116, y: 142 }, { x: 160, y: 100 }];
    expect(texts([area('Beykoz', 110, 100)], marks)).toEqual([]);
    expect(texts([area('Beykoz', 100, 100)], marks)).toEqual(['Beykoz']);
  });

  it('adı yazılmayan merkezin karesi yer kaplamaz; yazılan merkezin karesine ad binmez', () => {
    // Ankara'nın altı, üstü ve yanları komşu merkezlerle dolu: önce gelen ad yine yazılır, altında kalan merkez yazılmaz.
    const around = [center('B', 100, 112), center('C', 100, 88), center('D', 125, 100), center('E', 75, 100)];
    const placed = placeNames([center('Ankara', 100, 100), ...around], [], frame, 1);
    expect(placed[0].text).toBe('Ankara');
    expect(placed.map(({ text }) => text)).not.toContain('B');
    const written = [center('Ankara', 100, 100), ...around].filter(({ text }) => placed.some((name) => name.text === text));
    for (const { text, x, y } of placed) {
      for (const square of written) {
        const apart = Math.abs(x - square.x) >= nameWidth(text, NAME_SIZE) / 2 + 3 || Math.abs(y - square.y) >= NAME_SIZE / 2 + 3;
        expect(apart, `${text} ${square.text}`).toBe(true);
      }
    }
  });

  it('adlar birbirine binmez, önce gelen yerini korur; sığmayan yazılmaz', () => {
    const near = [area('Karakoçan', 100, 100), area('Kovancılar', 104, 103)];
    const placed = placeNames(near, [], frame, 1);
    expect(placed[0]).toMatchObject({ x: 100, y: 100 });
    for (const [i, a] of placed.entries()) {
      for (const b of placed.slice(i + 1)) {
        const apart =
          Math.abs(a.y - b.y) >= NAME_SIZE || Math.abs(a.x - b.x) >= (nameWidth(a.text, NAME_SIZE) + nameWidth(b.text, NAME_SIZE)) / 2;
        expect(apart, `${a.text} ${b.text}`).toBe(true);
      }
    }
    const crowd = Array.from({ length: 12 }, (_, index) => area(`Kovancılar ${index}`, 100, 100));
    expect(texts(crowd).length).toBeLessThan(crowd.length);
    expect(texts(crowd)[0]).toBe('Kovancılar 0');
  });

  // x = 130'un solunda "batı", sağında "doğu", 200'den sonra alansız (ör. deniz). "Zeytinburnu"nun yarısı yaklaşık 44 piksel.
  const areaAt: AreaAt = ({ x }) => (x < 130 ? 'batı' : x < 200 ? 'doğu' : null);
  const place = (anchor: NameAnchor, marks: { x: number; y: number }[] = [], chosen?: readonly string[]) =>
    placeNames([anchor], marks, frame, 1, areaAt, chosen)[0];

  it('adın ortası komşu alana düşmez: kendi alanına ya da alansız yere kayar, yer yoksa yazılmaz', () => {
    // Nokta işaretin altında, solu da dolu: boş kalan yerler komşu alandadır.
    const marks = [{ x: 122, y: 100 }, { x: 95, y: 62 }, { x: 80, y: 100 }, { x: 95, y: 138 }];
    const anchor = area('Zeytinburnu', 122, 100);
    expect(placeNames([anchor], marks, frame, 1)[0].x).toBeGreaterThan(130);
    expect(place(anchor, marks)).toBeUndefined();
    expect(place(anchor, marks.slice(0, 1)).x).toBeLessThan(130);
    expect(place(area('Adalar', 195, 100), [{ x: 195, y: 100 }, { x: 180, y: 66 }, { x: 180, y: 134 }]).x).toBeGreaterThan(200);
  });

  it('il merkezinin adı da önce kendi alanını arar; bulamazsa komşuya yazılır, karesi yerini gösterir', () => {
    const below = { x: 128, y: 110 };
    const [free, named] = [center('Bolu', 125, 100), { ...center('Bolu', 125, 100), area: 'doğu' }];
    expect(place(free, [below]).x).toBeLessThan(130);
    // Alanı verilen merkezin noktası kendi alanının dışında olabilir (kıyı).
    expect(place(named, [below]).x).toBeGreaterThan(130);
    const crowded = [{ x: 112, y: 122 }, { x: 112, y: 78 }];
    expect(place(free, crowded).x).toBeGreaterThan(130);
  });

  it('başkasının adı seçili alana ucuyla da taşmaz; seçili alanınki serbesttir', () => {
    const beside = area('Zeytinburnu', 120, 100);
    expect(place(beside)?.x).toBe(120);
    expect(place(beside, [], ['doğu']).x + nameWidth('Zeytinburnu', NAME_SIZE) / 2).toBeLessThanOrEqual(130);
    expect(place(area('Zeytinburnu', 60, 100), [], ['doğu'])).toMatchObject({ x: 60, y: 100 });
    expect(place(area('Fatih', 135, 100), [], ['doğu'])).toMatchObject({ x: 135, y: 100 });
  });

  it('ince bir şeridi de sayılır: adın ortası ve uçları dışarıda kalsa da kutusu seçili alana giremez', () => {
    // Seçili alan, adın solundaki yarının ortasından geçen dikey şerittir.
    const strip: AreaAt = ({ x }) => (x > 88 && x < 104 ? 'şerit' : 'batı');
    const anchor = { ...area('Zeytinburnu', 120, 100), area: 'batı' };
    expect(placeNames([anchor], [], frame, 1, strip)[0].x).toBe(120);
    expect(placeNames([anchor], [], frame, 1, strip, ['şerit'])[0].x - nameWidth('Zeytinburnu', NAME_SIZE) / 2).toBeGreaterThanOrEqual(104);
  });

  it('kutusunun küçük bir köşesi seçili alana değen ad yerinde kalır', () => {
    const corner: AreaAt = ({ x, y }) => (x > 160 && y > 105 ? 'köşe' : 'batı');
    expect(placeNames([area('Zeytinburnu', 120, 100)], [], frame, 1, corner, ['köşe'])[0]).toMatchObject({ x: 120, y: 100 });
  });

  it('il merkezinin adı seçili komşu alana yazılmaz, başka yer yoksa hiç yazılmaz; merkezin alanı seçiliyse serbesttir', () => {
    const crowded = [{ x: 112, y: 122 }, { x: 112, y: 78 }];
    const bolu = center('Bolu', 125, 100);
    expect(place(bolu, crowded).x).toBeGreaterThan(130);
    expect(place(bolu, crowded, ['doğu'])).toBeUndefined();
    expect(place(bolu, crowded, ['batı']).x).toBeGreaterThan(130);
    expect(place(bolu, crowded, ['batı', 'doğu']).x).toBeGreaterThan(130);
  });

  it('ad çerçeveden taşmaz; büyük yazıda daha çok yer ister', () => {
    // Kenara yakın noktanın adı çerçeveye sığacak kadar içeri kayar; çerçeveden geniş ad yazılmaz.
    for (const x of [0, frame.width]) {
      const [name] = placeNames([area('Kahramanmaraş', x, 140)], [], frame, 1);
      const half = nameWidth('Kahramanmaraş', NAME_SIZE) / 2;
      expect(name.x).toBeCloseTo(x === 0 ? half : frame.width - half, 9);
    }
    expect(texts([area('Kahramanmaraş '.repeat(5), 0, 140)])).toEqual([]);
    expect(texts([area('Kahramanmaraş', 0, 140)], [{ x: 20, y: 140 }, { x: 60, y: 115 }, { x: 60, y: 165 }])).toEqual([]);
    const width = nameWidth('Şanlıurfa', NAME_SIZE);
    expect(texts([area('Şanlıurfa', width / 2 + 1, 140)])).toEqual(['Şanlıurfa']);
    expect(placeNames([area('Şanlıurfa', width / 2 + 1, 140)], [], frame, 1.3)[0]?.x).not.toBe(width / 2 + 1);
  });

  it('aynı girdi aynı sonucu verir ve girdi değişmez', () => {
    const anchors = [center('Elazığ', 100, 100), area('Merkez', 102, 104)];
    const marks = [{ x: 101, y: 101 }];
    const copy = structuredClone({ anchors, marks });
    expect(placeNames(anchors, marks, frame, 1)).toEqual(placeNames(anchors, marks, frame, 1));
    expect({ anchors, marks }).toEqual(copy);
  });
});
