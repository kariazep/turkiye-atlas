import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RatingInput } from './Rating';

describe('puan girişi', () => {
  it('dairelerin kabı sola kayar; ilk daire etiketle hizalanır', () => {
    const markup = renderToStaticMarkup(<RatingInput rating={undefined} onRate={() => {}} labelId="puan" />);
    const group = /<div role="group"[^>]*>/.exec(markup)?.[0] ?? '';
    // Daire 20 pikseldir, dokunma hedefi 48: daire solda (48 − 20) / 2 = 14 piksel içeride durur, kap o kadar geri çekilir.
    expect(/class="([^"]*)"/.exec(group)?.[1]?.split(' ')).toContain('-ml-3.5');
  });
});
