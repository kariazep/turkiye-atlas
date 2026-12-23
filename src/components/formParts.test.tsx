// Formların küçük parçaları ve seçim düğmesi: çizim ve değişmeyen eski görünümler.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormField } from './FormField';
import { ListSwatch, type ListColor } from './ListSwatch';
import { Picker } from './Picker';
import { ViewToggle } from './ViewToggle';

const noop = () => {};
const options = [
  { value: '', text: 'Hepsi' },
  { value: 'a', text: 'Karadeniz 2026' },
];
const LINE = 'min-h-touch w-full border-0 border-b border-ink-muted bg-transparent font-sans text-body text-ink';
const LABEL = 'font-sans text-label font-semibold tracking-label text-ink-muted';
const without = (markup: string) => markup.replace(/ (?:id|for)="[^"]*"/g, '');

describe('FormField', () => {
  it('metin ve tarih alanı büyük harfli etiketine bağlı, altı çizgilidir', () => {
    const text = renderToStaticMarkup(<FormField label="AD" value="Ege" maxLength={60} onChange={noop} />);
    expect(/<label for="([^"]+)"/.exec(text)?.[1]).toBe(/<input [^>]*id="([^"]+)"/.exec(text)?.[1]);
    expect(without(text)).toContain(`<div class="flex flex-col gap-1"><label class="${LABEL}">AD</label><input `);
    for (const part of ['type="text"', 'autoComplete="off"', 'maxLength="60"', `class="${LINE}"`, 'value="Ege"']) {
      expect(text).toContain(part);
    }
    const date = renderToStaticMarkup(<FormField type="date" label="BAŞLANGIÇ" value="" min="1900-01-01" max="2100-12-31" onChange={noop} />);
    for (const part of ['type="date"', 'min="1900-01-01"', 'max="2100-12-31"', `class="${LINE}"`, 'value=""']) {
      expect(date).toContain(part);
    }
  });

  it('not alanı çerçeveli ve üç satırdır; içindeki işaretler düz metindir', () => {
    const note = renderToStaticMarkup(<FormField type="note" label="NOT" value={'<b>"5"'} maxLength={1000} onChange={noop} />);
    expect(note).toMatch(/<textarea [^>]*rows="3"/);
    expect(note).toContain('&lt;b&gt;&quot;5&quot;');
  });

  it('geçersizken nedenini yazan metne bağlanır; geçerliyken öznitelik yazılmaz', () => {
    const field = (invalid: boolean) =>
      renderToStaticMarkup(<FormField label="AD" value="x" invalid={invalid} describedBy="neden" onChange={noop} />);
    expect(field(true)).toContain('aria-invalid="true" aria-describedby="neden"');
    expect(field(false)).not.toContain('aria-invalid');
  });
});

describe('Picker', () => {
  it('bugünkü görünümü değişmedi', () => {
    const chip = (active: boolean) => renderToStaticMarkup(<Picker label="İlçe" value="a" active={active} options={options} onChange={noop} />);
    const markup = (look: string) =>
      '<div class="flex min-w-0 max-w-full flex-col items-start gap-1"><label class="font-sans text-meta text-ink-muted">İlçe</label>' +
      `<select class="min-h-touch-min max-w-full rounded-full border bg-paper px-3.5 font-sans text-body font-medium ${look}">` +
      '<option value="">Hepsi</option><option value="a" selected="">Karadeniz 2026</option></select></div>';
    expect(without(chip(false))).toBe(markup('border-ink text-ink'));
    expect(without(chip(true))).toBe(markup('border-accent text-accent'));
  });

  it('form görünümü formun öteki alanları gibidir', () => {
    const form = renderToStaticMarkup(<Picker appearance="form" label="GEZİ" value="a" options={options} onChange={noop} />);
    expect(/<label for="([^"]+)"/.exec(form)?.[1]).toBe(/<select id="([^"]+)"/.exec(form)?.[1]);
    expect(without(form)).toContain(`<div class="flex flex-col gap-1"><label class="${LABEL}">GEZİ</label><select class="${LINE}">`);
  });

  it.each(['chip', 'form'] as const)('%s görünümünde pasif liste soluktur ve seçtirmez', (appearance) => {
    const markup = renderToStaticMarkup(<Picker appearance={appearance} disabled label="İLÇE" value="" options={options} onChange={noop} />);
    expect(markup).toMatch(/<select [^>]*disabled=""/);
    expect(markup).toContain('disabled:opacity-50');
  });
});

describe('ViewToggle', () => {
  it('seçenek verilmezse Liste ve Harita’dır', () => {
    const markup = renderToStaticMarkup(<ViewToggle value="map" onChange={noop} />);
    const button = (pressed: boolean, look: string, text: string) =>
      `<button type="button" aria-pressed="${pressed}" class="min-h-touch-min rounded-full px-3.5 font-sans text-body font-medium ${look}">${text}</button>`;
    expect(markup).toBe(
      '<div role="group" aria-label="Görünüm" class="flex max-w-full rounded-full border border-ink">' +
        `${button(false, 'text-ink active:bg-paper-alt', 'Liste')}${button(true, 'bg-accent text-on-accent', 'Harita')}</div>`,
    );
  });

  it('verilen seçenekleri aynı biçimde çizer', () => {
    const modes = [
      { value: 'list', text: 'Çizelge' },
      { value: 'calendar', text: 'Takvim' },
    ] as const;
    const markup = renderToStaticMarkup(<ViewToggle<'list' | 'calendar'> options={modes} value="calendar" onChange={noop} />);
    expect([...markup.matchAll(/aria-pressed="(\w+)"[^>]*>([^<]+)</g)].map((match) => match.slice(1))).toEqual([
      ['false', 'Çizelge'],
      ['true', 'Takvim'],
    ]);
  });
});

describe('ListSwatch', () => {
  const colors: readonly ListColor[] = ['navy', 'pine', 'mustard', 'purple', 'teal', 'brown'];
  const swatch = (color: ListColor | null) => renderToStaticMarkup(<ListSwatch color={color} />);

  it('18 piksellik, köşesi çubuklarınki gibi bir karedir; ekran okuyucudan gizlidir', () => {
    for (const color of [...colors, null]) {
      expect(swatch(color)).toMatch(/^<span aria-hidden="true" class="inline-block size-4\.5 shrink-0 rounded-bar [\w -]+"><\/span>$/);
    }
  });

  it('altı rengin altısı da kendi zeminiyle çizilir; hazır listenin karesi yalnızca çerçevedir', () => {
    expect(colors.map((color) => /bg-list-\w+/.exec(swatch(color))?.[0])).toEqual([
      'bg-list-navy',
      'bg-list-pine',
      'bg-list-mustard',
      'bg-list-purple',
      'bg-list-teal',
      'bg-list-brown',
    ]);
    expect(swatch(null)).toContain('border border-ink-muted');
    expect(swatch(null)).not.toContain('bg-');
  });
});
