// Yazdırma işinin adı.
import { describe, expect, it } from 'vitest';
import { bookJobName } from './jobName';

const trip = (title: string) => bookJobName({ kind: 'trip', title });

describe('yazdırma işinin adı', () => {
  it('yılda “Türkiye Atlası 2026”, gezide gezinin adıdır', () => {
    expect(bookJobName({ kind: 'year', title: '2026' })).toBe('Türkiye Atlası 2026');
    expect(trip('Karadeniz 2026')).toBe('Karadeniz 2026');
    expect(trip('Şile, Ağva & “İğneada”')).toBe('Şile, Ağva & “İğneada”');
  });

  it('eğik çizgi, denetim karakteri ve satır sonu taşımaz', () => {
    expect(trip('Ankara/Konya')).toBe('Ankara-Konya');
    expect(trip('../../Depo')).toBe('..-..-Depo');
    expect(trip('  Doğu\n\tturu\u0000 \u0085 2026\u2028')).toBe('Doğu turu 2026');
    const every = Array.from({ length: 0xa0 }, (_, code) => String.fromCharCode(code)).join('');
    expect(trip(every)).not.toMatch(/[/\p{Cc}]/u);
  });

  it('80 harfe kesilir; harf ortadan bölünmez, sonda boşluk kalmaz', () => {
    expect(trip('x'.repeat(80))).toHaveLength(80);
    expect(trip('x'.repeat(81))).toBe('x'.repeat(80));
    expect(trip(`${'x'.repeat(79)} yaz`)).toBe('x'.repeat(79));
    expect(trip('🏔'.repeat(90))).toBe('🏔'.repeat(80));
  });

  it('hiçbir zaman boş değildir: boş adlı iş yazdırılamazdı', () => {
    expect([trip('\u0001'), trip('   '), trip('/')]).toEqual(['Türkiye Atlası', 'Türkiye Atlası', '-']);
  });
});
