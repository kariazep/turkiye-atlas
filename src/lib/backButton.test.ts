import { describe, expect, it, vi } from 'vitest';
import { handleBackButton, registerBackButton } from './backButton';
import { closeOpenOverlay, registerOverlay } from './overlay';

describe('handleBackButton', () => {
  it('geri gidilebiliyorsa bir giriş geri gider, küçültmez', () => {
    const goBack = vi.fn();
    const minimize = vi.fn();
    handleBackButton({ canGoBack: true }, { closeOverlay: () => false, goBack, minimize });
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(minimize).not.toHaveBeenCalled();
  });

  it('ilk girişteyse uygulamayı küçültür, geri gitmez', () => {
    const goBack = vi.fn();
    const minimize = vi.fn();
    handleBackButton({ canGoBack: false }, { closeOverlay: () => false, goBack, minimize });
    expect(minimize).toHaveBeenCalledTimes(1);
    expect(goBack).not.toHaveBeenCalled();
  });

  it('açık sayfa varken yalnızca sayfayı kapatır; sayfa kapandıktan sonra eski davranış sürer', () => {
    const goBack = vi.fn();
    const minimize = vi.fn();
    let unregister = () => {};
    const closeSheet = vi.fn(() => unregister());
    unregister = registerOverlay(closeSheet);
    const actions = { closeOverlay: closeOpenOverlay, goBack, minimize };

    handleBackButton({ canGoBack: true }, actions);
    expect(closeSheet).toHaveBeenCalledTimes(1);
    expect(goBack).not.toHaveBeenCalled();
    expect(minimize).not.toHaveBeenCalled();

    handleBackButton({ canGoBack: true }, actions);
    handleBackButton({ canGoBack: false }, actions);
    expect(closeSheet).toHaveBeenCalledTimes(1);
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(minimize).toHaveBeenCalledTimes(1);
  });
});

describe('registerBackButton', () => {
  it('yerel platform dışında hiçbir şey kaydetmez ve güvenle temizlenir', () => {
    const cleanup = registerBackButton();
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
  });
});
