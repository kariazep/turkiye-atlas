// Harita hesabının sabitleri theme.css'teki ölçülerle aynıdır: hesap çizilenden ayrılmasın.
import { expect, it } from 'vitest';
import { CLUSTER_SIZE, MIN_MARK_DISTANCE, PIN_SIZE, POSITION_DOT_SIZE, POSITION_RING_SIZE, TEXT_SCALES } from '../../src/lib/map/constants.ts';
import { NAME_SIZE } from '../../src/lib/map/names.ts';
import { ruleOf } from './themeCss.testHelper.mjs';

it('iğne, küme, konum, dokunma hedefi, ad boyu ve yazı ölçeği temadakiyle tutar', () => {
  const theme = ruleOf('@theme');
  expect(theme['--spacing-pin']).toBe(`${PIN_SIZE}px`);
  expect(theme['--spacing-cluster']).toBe(`${CLUSTER_SIZE}px`);
  expect(theme['--spacing-map-dot']).toBe(`${POSITION_DOT_SIZE}px`);
  expect(theme['--spacing-map-position-ring']).toBe(`${POSITION_RING_SIZE}px`);
  expect(theme['--spacing-touch-min']).toBe(`${MIN_MARK_DISTANCE}px`);
  expect(theme['--text-label']).toBe(`calc(${NAME_SIZE}px * var(--text-scale))`);
  expect(ruleOf(':root')['--text-scale']).toBe(String(TEXT_SCALES.normal));
  expect(ruleOf(":root[data-text='large']")['--text-scale']).toBe(String(TEXT_SCALES.large));
  expect(ruleOf(":root[data-text='largest']")['--text-scale']).toBe(String(TEXT_SCALES.largest));
});
