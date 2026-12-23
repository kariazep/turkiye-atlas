import { describe, expect, it } from 'vitest';
import { NAME_SIZE, nameWidth, placeNames, type NameAnchor } from './names';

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

  it('ad çerçeveden taşmaz; büyük yazıda daha çok yer ister', () => {
    // Kenara yakın noktanın adı çerçeveye sığacak kadar içeri kayar; çerçeveden geniş ad yazılmaz.
    for (const x of [0, frame.width]) {
      const [name] = placeNames([area('Kahramanmaraş', x, 140)], [], frame, 1);
      const half = nameWidth('Kahramanmaraş', NAME_SIZE) / 2;
      expect(name.x).toBeCloseTo(x === 0 ? half : frame.width - half, 9);
    }
    expect(texts([area('Kahramanmaraş '.repeat(5), 0, 140)])).toEqual([]);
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
