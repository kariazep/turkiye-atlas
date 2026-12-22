// Geri al çubuğu: ne zaman görünür, ne kadar kalır, ne yazar.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { readyState, type Undoable } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { MarkSheetProvider } from './MarkSheet';
import { Screen } from './Screen';
import { UNDO_VISIBLE_MS, undoRemainingMs, undoText } from './undoLogic';

const AT = 1_000_000;
const undoable = (label: Undoable['label'], key?: string): Undoable => ({
  journal: EMPTY_JOURNAL,
  label,
  at: AT,
  ...(key && { scope: { key, index: 0 } }),
});
const wish = undoable('wish-added');

describe('süre', () => {
  // Kapalı sayfa; openedAt verilmezse işlem sayfa açıkken yapılmıştır.
  const closed = (closedAt: number | null, openedAt = closedAt === null ? null : AT - 1000) => ({
    open: false,
    openedAt,
    closedAt,
  });

  it('geri alınacak işlem yokken ve işaret sayfası açıkken görünmez', () => {
    expect(undoRemainingMs(null, closed(AT), AT)).toBeNull();
    expect(undoRemainingMs(wish, { open: true, openedAt: AT - 1000, closedAt: null }, AT)).toBeNull();
  });

  it('sayfa kapandığı an 6 saniye başlar', () => {
    expect(UNDO_VISIBLE_MS).toBe(6000);
    expect(undoRemainingMs(wish, closed(AT + 60_000), AT + 60_000)).toBe(6000);
    expect(undoRemainingMs(wish, closed(AT + 60_000), AT + 64_000)).toBe(2000);
    expect(undoRemainingMs(wish, closed(AT + 60_000), AT + 66_000)).toBe(0);
    expect(undoRemainingMs(wish, closed(AT + 60_000), AT + 90_000)).toBe(0);
  });

  it('sayfa açılmadan ya da kapandıktan sonra yapılan işlemde işlem anından başlar', () => {
    expect(undoRemainingMs(wish, closed(null), AT + 1000)).toBe(5000);
    expect(undoRemainingMs(wish, closed(AT - 5000, AT - 9000), AT + 1000)).toBe(5000);
  });

  it('sayfayı açan işlem de (aynı an) kapanışta başlar', () => {
    expect(undoRemainingMs(wish, { open: true, openedAt: AT, closedAt: null }, AT)).toBeNull();
    expect(undoRemainingMs(wish, closed(AT + 60_000, AT), AT + 60_000)).toBe(6000);
  });

  it('sayfa açılmadan önceki işlemin süresi sayfa açılıp kapanınca yeniden başlamaz, açıkken de geçer', () => {
    expect(undoRemainingMs(wish, closed(AT + 3000, AT + 1000), AT + 3000)).toBe(3000);
    expect(undoRemainingMs(wish, closed(AT + 60_000, AT + 1000), AT + 60_000)).toBe(0);
    // Önceki sayfanın kapanış anı da saklıyken.
    expect(undoRemainingMs(wish, { open: true, openedAt: AT + 1000, closedAt: AT + 500 }, AT + 2000)).toBe(4000);
  });

  it('saat geri alınırsa bile 6 saniyeyi geçmez', () => {
    expect(undoRemainingMs(wish, closed(null), AT - 3_600_000)).toBe(6000);
  });
});

describe('metin', () => {
  it('etikete ve kayıt türüne göre', () => {
    expect(undoText(undoable('visit-first', 'yer:a'))).toBe('Gittim olarak işaretlendi');
    expect(undoText(undoable('visit-first', 'mekan:a'))).toBe('Gittim olarak işaretlendi');
    expect(undoText(undoable('visit-first', 'lezzet:a'))).toBe('Yedim olarak işaretlendi');
    expect(undoText(undoable('visit-added', 'lezzet:a'))).toBe('Ziyaret eklendi');
    expect(undoText(undoable('visit-added'))).toBe('Ziyaret eklendi');
    expect(undoText(wish)).toBe('İstek listene eklendi');
    expect(undoText(undoable('wish-removed'))).toBe('İstekten çıkarıldı');
    expect(undoText(undoable('visit-removed'))).toBe('Ziyaret silindi');
  });
});

describe('çubuk', () => {
  const render = (current: Undoable | null, sheetOpen = false, saveState: 'idle' | 'error' = 'idle') =>
    renderToStaticMarkup(
      <JournalProvider initialState={{ ...readyState(EMPTY_JOURNAL), undoable: current, saveState }}>
        <MarkSheetProvider initialTarget={sheetOpen ? { type: 'yer', id: '23-harput-kalesi' } : undefined}>
          <Screen>içerik</Screen>
        </MarkSheetProvider>
      </JournalProvider>,
    );

  it('durum bölgesinde metin ve en az 44 yüksek “Geri al”', () => {
    const markup = render(wish);
    const bar = /<div role="status">([\s\S]*?)<\/button>/.exec(markup)?.[1] ?? '';
    expect(bar).toContain('bg-ink');
    expect(bar).toContain('text-paper');
    expect(bar).toContain('>İstek listene eklendi</span>');
    expect(bar).toMatch(/<button [^>]*min-h-touch-min[^>]*>Geri al$/);
  });

  it('işlem yokken ve işaret sayfası açıkken durum bölgesi boştur', () => {
    expect(render(null)).toContain('<div role="status"></div>');
    expect(render(wish, true)).toContain('<div role="status"></div>');
  });

  it('kaydetme hatası çubuğuyla üst üste binmez: ikisi aynı kapta alt altadır', () => {
    const markup = render(wish, false, 'error');
    const bars = markup.slice(markup.indexOf('data-bottom-bars'), markup.indexOf('<nav data-bottom-nav'));
    expect(bars).toContain('flex-col');
    expect(bars).toContain('role="status"');
    expect(bars).toContain('role="alert"');
    expect(bars.match(/fixed/g)).toHaveLength(1);
  });
});
