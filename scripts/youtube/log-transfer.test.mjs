import { describe, expect, it } from 'vitest';
import { BEGIN_MARKER, END_MARKER, decodeFromLog, encodeForLog } from './log-transfer.mjs';

const SAMPLE = {
  note: 'Elazığ\'da "Harput" kahvaltısı',
  lines: 'birinci satır\nikinci satır\r\nüçüncü — ŞÇĞİÖÜ ışığı',
  plate: 23,
  list: [1, 2, { iç: 'içe "tırnak" \\ ters bölü' }],
};

// GitHub günlüğündeki gibi her satırın başına zaman damgası ekler.
function withTimestamps(lines) {
  return lines.map((line, index) => `2026-12-12T20:31:${String(index % 60).padStart(2, '0')}.1234567Z ${line}`);
}

describe('encodeForLog / decodeFromLog', () => {
  it('Türkçe harf, satır sonu ve tırnak içeren nesneyi aynen geri verir', () => {
    expect(decodeFromLog(encodeForLog(SAMPLE).join('\n'))).toEqual(SAMPLE);
  });

  it('zaman damgası, ANSI renk kodları ve ilgisiz satırlar arasında da çözer', () => {
    const block = encodeForLog(SAMPLE, { lineLength: 20 }).map((line, index) =>
      index % 3 === 0 ? `\u001b[36m${line}\u001b[0m  ` : line,
    );
    const log = withTimestamps([
      '##[group]Run node scripts/fetch-youtube.mjs',
      'Gezi Kanalı: taranan 120, eşleşen 4',
      'Bilgi: aşağıdaki blok kodlanmış veridir',
      ...block,
      'Toplam: 1 kanal',
      '##[endgroup]',
    ]).join('\r\n');
    expect(decodeFromLog(log)).toEqual(SAMPLE);
  });

  it('günlükte iki tam blok varsa sonrakini döndürür', () => {
    const first = { sira: 'ilk' };
    const second = { sira: 'son' };
    const log = withTimestamps(['başla', ...encodeForLog(first), 'ara satır', ...encodeForLog(second), 'bitti']).join(
      '\n',
    );
    expect(decodeFromLog(log)).toEqual(second);
  });

  it('işareti yalnızca anan satırı (komutun yankısı) işaret saymaz', () => {
    const log = withTimestamps([
      `echo "${BEGIN_MARKER}"`,
      ...encodeForLog(SAMPLE),
      `echo "${END_MARKER}"`,
      `echo "${BEGIN_MARKER}"`,
    ]).join('\n');
    expect(decodeFromLog(log)).toEqual(SAMPLE);
    expect(() => decodeFromLog(withTimestamps([`echo "${BEGIN_MARKER}"`, 'QUJD', `echo "${END_MARKER}"`]).join('\n'))).toThrow(
      /bulunamadı/,
    );
  });

  it('bozuk base64 satırında hata verir', () => {
    const lines = encodeForLog(SAMPLE, { lineLength: 16 });
    lines[2] = `${lines[2].slice(0, 5)}!!${lines[2].slice(7)}`;
    expect(() => decodeFromLog(lines.join('\n'))).toThrow(/tanınmayan satır|bozuk/);
  });

  it('içeriği değişmiş base64 verisinde hata verir', () => {
    const lines = encodeForLog(SAMPLE, { lineLength: 16 });
    lines[3] = lines[3].split('').reverse().join('');
    expect(() => decodeFromLog(lines.join('\n'))).toThrow(/bozuk/);
  });

  it('sha256 özeti tutmazsa hata verir', () => {
    const lines = encodeForLog(SAMPLE);
    const shaIndex = lines.findIndex((line) => line.startsWith('sha256:'));
    lines[shaIndex] = `sha256:${'0'.repeat(64)}`;
    expect(() => decodeFromLog(lines.join('\n'))).toThrow(/sha256/);
  });

  it('blok yoksa hata verir', () => {
    expect(() => decodeFromLog(withTimestamps(['yalnızca sıradan', 'günlük satırları']).join('\n'))).toThrow(
      /bulunamadı/,
    );
  });

  it('boş blokta hata verir', () => {
    expect(() => decodeFromLog([BEGIN_MARKER, END_MARKER].join('\n'))).toThrow(/boş/);
  });

  it('satırlar lineLength sınırını aşmaz ve yalnızca base64 harfleri içerir', () => {
    const big = { items: Array.from({ length: 300 }, (_, index) => ({ index, text: `öğe ${index} — ${Math.random()}` })) };
    for (const lineLength of [100, 37]) {
      const lines = encodeForLog(big, { lineLength });
      expect(lines[0]).toBe(BEGIN_MARKER);
      expect(lines.at(-1)).toBe(END_MARKER);
      expect(lines.at(-2)).toMatch(/^sha256:[0-9a-f]{64}$/);
      const chunks = lines.slice(1, -2);
      expect(chunks.length).toBeGreaterThan(1);
      for (const chunk of chunks) {
        expect(chunk.length).toBeLessThanOrEqual(lineLength);
        expect(chunk).toMatch(/^[A-Za-z0-9+/=]+$/);
      }
      expect(decodeFromLog(lines.join('\n'))).toEqual(big);
    }
  });
});
