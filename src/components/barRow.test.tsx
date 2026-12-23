import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BarRow } from './BarRow';

const draw = (ratio: number) => renderToStaticMarkup(<BarRow name="Yer" value="6, gereken 5" ratio={ratio} />);
const fill = (markup: string) => /style="width:([^"]+)"/.exec(markup)?.[1];

describe('çubuk satırı', () => {
  it('ad ve sayı metindir; çubuk ekran okuyucudan gizlidir', () => {
    const markup = draw(0.5);
    expect(markup).toMatch(/<span[^>]*>Yer<\/span><span[^>]*>6, gereken 5<\/span>/);
    expect(markup).toMatch(/<span aria-hidden="true" class="[^"]*\bh-1\b[^"]*\bbg-track\b[^"]*"><span class="[^"]*\bbg-accent\b/);
  });

  it('ayraç verilirse ad ile sayı arasında yalnızca okunur', () => {
    const markup = renderToStaticMarkup(<BarRow name="Kale" value="9/103" spokenSeparator=", " ratio={0.1} />);
    expect(markup).toContain('Kale<span class="sr-only">, </span></span>');
    expect(markup.replace(/<[^>]+>/g, '')).toBe('Kale, 9/103');
  });

  it('dolu bölüm orana göredir, aşan değerde tamdır', () => {
    expect([0.25, 1, 1.2].map((ratio) => fill(draw(ratio)))).toEqual(['25%', '100%', '100%']);
  });

  it('sıfırda dolu bölüm çizilmez; sıfırdan büyük pay en az 2 pikseldir', () => {
    for (const ratio of [0, Number.NaN]) {
      expect(draw(ratio)).not.toContain('bg-accent');
    }
    expect(draw(0.001)).toMatch(/class="[^"]*\bmin-w-0\.5\b[^"]*" style="width:0\.1%"/);
  });

  it('adres verilirse satır en az 44 yüksekliğinde bir bağlantıdır', () => {
    const markup = renderToStaticMarkup(<BarRow name="Elazığ" value="21 kayıt" ratio={1} to={{ name: 'passportProvince', plate: 23 }} />);
    expect(markup).toMatch(/^<a href="#\/pasaport\/23" class="[^"]*\bmin-h-touch-min\b/);
    expect(draw(1)).not.toContain('<a ');
  });
});
