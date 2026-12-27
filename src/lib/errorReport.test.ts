import { describe, expect, it } from 'vitest';
import { strings } from '../strings';
import { MAX_MESSAGE_LENGTH, formatErrorReport, summarizeError } from './errorReport';

const labels = strings.errorScreen.report;

describe('formatErrorReport', () => {
  it('yalnızca sürümü, hatanın adını ve iletisini, bileşen yığınını ve son arka plan hatasını yazar', () => {
    // Hata nesnesine iliştirilen kullanıcı verisi ve nedeni (cause) metne girmez.
    const error = Object.assign(new TypeError('okunamadı', { cause: new Error('gizli neden') }), { note: 'gizli not' });
    const text = formatErrorReport({
      version: '1.2.3',
      error,
      componentStack: '\n    at Screen\n    at App\n',
      background: { name: 'RangeError', message: 'sınır dışı' },
    });
    expect(text.split('\n')).toEqual([
      `${labels.version}: 1.2.3`,
      `${labels.name}: TypeError`,
      `${labels.message}: okunamadı`,
      `${labels.componentStack}:`,
      'at Screen',
      '    at App',
      `${labels.background}: RangeError: sınır dışı`,
    ]);
    expect(text).not.toContain('gizli');
  });

  it('yığın ve arka plan hatası yoksa o satırlar yazılmaz', () => {
    const text = formatErrorReport({ version: 'yerel', error: new Error('x'), componentStack: '', background: null });
    expect(text.split('\n')).toHaveLength(3);
  });

  it('uzun iletileri sınırda keser', () => {
    const exact = 'a'.repeat(MAX_MESSAGE_LENGTH);
    const long = `${exact}fazlası`;
    const report = (message: string) =>
      formatErrorReport({ version: '1', error: new Error(message), componentStack: '', background: { name: 'Error', message } });
    expect(report(long).split('\n').slice(2)).toEqual([
      `${labels.message}: ${exact}…`,
      `${labels.background}: Error: ${exact}…`,
    ]);
    expect(report(exact)).not.toContain('…');
  });

  it('Error olmayan ve metne çevrilemeyen değerler de özetlenir', () => {
    expect(summarizeError('koptu')).toEqual({ name: 'string', message: 'koptu' });
    expect(summarizeError(null)).toEqual({ name: 'object', message: 'null' });
    expect(summarizeError(Object.create(null))).toEqual({ name: 'object', message: '' });
  });
});
