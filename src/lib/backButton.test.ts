import { describe, expect, it, vi } from 'vitest';
import { handleBackButton, registerBackButton } from './backButton';

describe('handleBackButton', () => {
  it('geri gidilebiliyorsa bir giriş geri gider, küçültmez', () => {
    const goBack = vi.fn();
    const minimize = vi.fn();
    handleBackButton({ canGoBack: true }, { goBack, minimize });
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(minimize).not.toHaveBeenCalled();
  });

  it('ilk girişteyse uygulamayı küçültür, geri gitmez', () => {
    const goBack = vi.fn();
    const minimize = vi.fn();
    handleBackButton({ canGoBack: false }, { goBack, minimize });
    expect(minimize).toHaveBeenCalledTimes(1);
    expect(goBack).not.toHaveBeenCalled();
  });
});

describe('registerBackButton', () => {
  it('yerel platform dışında hiçbir şey kaydetmez ve güvenle temizlenir', () => {
    const cleanup = registerBackButton();
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
  });
});
