// Kılavuz ne zaman ayrıştırılır: bozuk bir kılavuz uygulamanın açılışını değil, yalnızca yardım ekranını etkilesin.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../App';
import { parseHelpText } from '../lib/helpText';
import { HelpScreen } from './HelpScreen';

vi.mock('../lib/helpText', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/helpText')>();
  return { ...original, parseHelpText: vi.fn(original.parseHelpText) };
});

// Vitest sayacı her testten önce sıfırlar; yükleme sırasındaki çağrılar burada okunur.
const callsOnLoad = vi.mocked(parseHelpText).mock.calls.length;

beforeEach(() => {
  // Açılış ekranındaki günün kaydı tarihe bağlıdır.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

it('kılavuz uygulama yüklenip çizilirken değil, yardım ekranının ilk çiziminde ve bir kez ayrıştırılır', () => {
  expect(callsOnLoad).toBe(0);
  expect(renderToStaticMarkup(<App />)).toContain('<main');
  expect(parseHelpText).not.toHaveBeenCalled();
  const first = renderToStaticMarkup(<HelpScreen />);
  expect(first).toContain('<h2');
  expect(parseHelpText).toHaveBeenCalledTimes(1);
  expect(renderToStaticMarkup(<HelpScreen />)).toBe(first);
  expect(parseHelpText).toHaveBeenCalledTimes(1);
});
