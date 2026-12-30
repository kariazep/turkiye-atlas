// Sistem yazı boyunun ölçülmesi, taklit belge ve kök öğeyle.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTextZoom, platformTextZoomDeps, type TextZoomDeps } from './textZoom';

interface Probe {
  style: { setProperty: (name: string, value: string) => void };
  remove: () => void;
}

// computed: gizli öğenin hesaplanan yazı boyu; işlev verilirse çağrılır (hata atabilir).
function fake(computed: string | (() => string)) {
  const attached = new Set<Probe>();
  const probeStyle: Record<string, string> = {};
  const written: [string, string][] = [];
  const measured: { attached: boolean; style: Record<string, string> }[] = [];
  const probe: Probe = {
    style: { setProperty: (name, value) => void (probeStyle[name] = value) },
    remove: () => void attached.delete(probe),
  };
  const deps = {
    document: { createElement: () => probe, body: { appendChild: (element: Probe) => void attached.add(element) } },
    computedFontSize: (element: Probe) => {
      measured.push({ attached: attached.has(element), style: { ...probeStyle } });
      return typeof computed === 'function' ? computed() : computed;
    },
    root: { style: { setProperty: (name: string, value: string) => void written.push([name, value]) } },
  } as unknown as TextZoomDeps;
  return { deps, attached, written, measured };
}

const failing = () => {
  throw new Error('ölçülemedi');
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sistem yazı boyu', () => {
  it('görünmeyen 100px’lik öğe belgedeyken ölçülür, sonra kaldırılır', () => {
    const { deps, attached, measured } = fake('200px');
    applyTextZoom(deps);
    expect(measured).toEqual([{ attached: true, style: { position: 'absolute', visibility: 'hidden', 'font-size': '100px' } }]);
    expect(attached.size).toBe(0);
  });

  it.each([
    ['200px', '2'],
    ['100px', '1'],
    ['115px', '1.15'],
    ['85px', '0.85'],
    ['133.333px', '1.33'],
    ['1000px', '3'],
    ['10px', '0.5'],
  ])('%s ölçülünce --text-zoom %s yazılır', (computed, expected) => {
    const { deps, written } = fake(computed);
    applyTextZoom(deps);
    expect(written).toEqual([['--text-zoom', expected]]);
  });

  it.each(['', 'auto', '0px', '-100px', 'Infinitypx'])('geçersiz ölçümde (%j) değişken yazılmaz, öğe kaldırılır', (computed) => {
    const { deps, written, attached } = fake(computed);
    expect(() => applyTextZoom(deps)).not.toThrow();
    expect(written).toEqual([]);
    expect(attached.size).toBe(0);
  });

  it('ölçüm hata verirse hata yukarı çıkmaz, değişken yazılmaz, öğe kaldırılır', () => {
    const { deps, written, attached } = fake(failing);
    expect(() => applyTextZoom(deps)).not.toThrow();
    expect(written).toEqual([]);
    expect(attached.size).toBe(0);
  });

  it('uygulamada belge, hesaplanan stil ve kök öğe kullanılır', () => {
    const { deps, written } = fake('200px');
    const computed = vi.fn(() => ({ fontSize: '200px' }));
    vi.stubGlobal('document', { ...deps.document, documentElement: deps.root });
    vi.stubGlobal('getComputedStyle', computed);
    applyTextZoom(platformTextZoomDeps());
    expect(computed).toHaveBeenCalledTimes(1);
    expect(written).toEqual([['--text-zoom', '2']]);
  });
});
