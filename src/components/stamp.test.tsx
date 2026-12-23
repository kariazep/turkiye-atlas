// Damga ve boş çerçeve: ekran okuyucudan gizli, renkleri tema adıyla, harfleri yerinde.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { provinces } from '../data/provinces';
import { Stamp, StampFrame } from './Stamp';

const lettersOf = (html: string) => [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, letter]) => letter).join('');
const count = (html: string, tag: string) => html.split(`<${tag} `).length - 1;

const drawings = {
  'büyük damga': renderToStaticMarkup(<Stamp plate={27} size="large" date="2026-11-14" />),
  'küçük damga': renderToStaticMarkup(<Stamp plate={27} size="small" date="2026-11-14" />),
  'başlanmış ilin çerçevesi': renderToStaticMarkup(<StampFrame plate={27} size="small" started />),
  'gidilmemiş ilin çerçevesi': renderToStaticMarkup(<StampFrame plate={27} size="large" started={false} />),
};

describe('damga ve boş çerçeve', () => {
  it.each(Object.entries(drawings))('%s ekran okuyucudan gizlidir; rengi yalnızca tema adıyla gelir', (_name, html) => {
    expect(html).toMatch(/^<svg aria-hidden="true"/);
    expect(html).not.toMatch(/#[0-9a-f]{3}|rgb|hsl|style=|NaN|undefined/i);
    for (const [, value] of html.matchAll(/ (?:fill|stroke)="([^"]*)"/g)) {
      expect(['none', 'currentColor']).toContain(value);
    }
  });

  it('dolu damga vurgu rengindedir, boş çerçeve ikincil yazı renginde', () => {
    expect(drawings['büyük damga']).toContain('text-accent');
    expect(drawings['küçük damga']).toContain('text-accent');
    expect(drawings['başlanmış ilin çerçevesi']).toContain('text-ink-muted');
    expect(drawings['başlanmış ilin çerçevesi']).not.toContain('opacity');
    expect(drawings['gidilmemiş ilin çerçevesi']).toMatch(/text-ink-muted opacity-45/);
  });

  it('büyük damga adı ve tarihi yazar; tarihsizde yalnızca adı, boş harf öğesi bırakmadan', () => {
    expect(lettersOf(drawings['büyük damga'])).toBe('GAZİANTEP14.11.2026');
    const undated = renderToStaticMarkup(<Stamp plate={27} size="large" />);
    expect(lettersOf(undated)).toBe('GAZİANTEP');
    expect(count(undated, 'text')).toBe(9);
    expect(undated).not.toContain('></text>');
  });

  it('küçük damgada ve boş çerçevede yazı yoktur', () => {
    for (const name of ['küçük damga', 'başlanmış ilin çerçevesi', 'gidilmemiş ilin çerçevesi'] as const) {
      expect(count(drawings[name], 'text'), name).toBe(0);
    }
  });

  it('damga iki halka ve bir dolu biçim, çerçeve tek kesikli halka ve dolgusuz biçimdir; çerçeve eğilmez', () => {
    expect([count(drawings['küçük damga'], 'circle'), count(drawings['küçük damga'], 'path')]).toEqual([2, 1]);
    expect(drawings['küçük damga']).toContain('<g transform="rotate(5)">');
    expect(drawings['küçük damga']).toMatch(/<path [^>]*fill="currentColor"/);
    const frame = drawings['başlanmış ilin çerçevesi'];
    expect([count(frame, 'circle'), count(frame, 'path')]).toEqual([1, 1]);
    expect(frame).toMatch(/<circle [^>]*stroke-dasharray=/);
    expect(frame).not.toContain('rotate');
    expect(frame).not.toContain('fill="currentColor"');
  });

  it('verilen sınıf kendi sınıflarına eklenir', () => {
    expect(renderToStaticMarkup(<Stamp plate={1} size="small" className="mx-auto" />)).toMatch(/class="[^"]*size-stamp-small[^"]* mx-auto"/);
    expect(renderToStaticMarkup(<StampFrame plate={1} size="large" started className="mx-auto" />)).toMatch(/class="[^"]*size-stamp [^"]* mx-auto"/);
  });

  it('81 küçük damga birlikte çizilir, hepsi birbirinden farklıdır', () => {
    const html = provinces.map(({ plate }) => renderToStaticMarkup(<Stamp plate={plate} size="small" />));
    expect(new Set(html).size).toBe(81);
  });
});
