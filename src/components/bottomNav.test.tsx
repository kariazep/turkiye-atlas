// Alt gezinmenin yazısı seçilen yazı boyuyla büyümez: yüksekliği sabittir, büyüyen etiket içeriğin üstüne taşardı.
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { NavigationProvider } from '../lib/navigation';
import { BottomNav } from './BottomNav';

it('dört etiket de ölçeklenmeyen yazı boyunu kullanır; öğe yüksekliği ve dolgu değişmez', () => {
  const markup = renderToStaticMarkup(
    <NavigationProvider>
      <BottomNav active="map" />
    </NavigationProvider>,
  );
  const links = [...markup.matchAll(/<a [^>]*class="([^"]*)"/g)].map((match) => match[1].split(' '));
  expect(links).toHaveLength(4);
  for (const classes of links) {
    expect(classes).toContain('text-nav');
    expect(classes).toContain('min-h-nav-item');
    expect(classes.filter((name) => /^text-(title|heading|item|hook|body|meta|label)$/.test(name))).toEqual([]);
  }
  // 8 üst + 52 öğe + 8 alt = 68 (--spacing-bottom-nav).
  expect(markup).toContain('class="grid grid-cols-4 px-2 py-2"');
});
