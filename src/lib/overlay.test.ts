import { describe, expect, it, vi } from 'vitest';
import { closeDialog, closeOpenOverlay, isOverlayOpen, openDialog, registerOverlay } from './overlay';

describe('açık sayfa kaydı', () => {
  it('sayfa yokken bir şey kapatmaz; kayıtlı sayfayı kapatır; kayıt silinince unutur', () => {
    expect(closeOpenOverlay()).toBe(false);
    const close = vi.fn();
    const unregister = registerOverlay(close);
    expect(closeOpenOverlay()).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
    unregister();
    expect(closeOpenOverlay()).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('eski kaydın silinmesi yeni açılan sayfayı unutturmaz', () => {
    const unregisterOld = registerOverlay(vi.fn());
    const close = vi.fn();
    const unregister = registerOverlay(close);
    unregisterOld();
    expect(closeOpenOverlay()).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
    unregister();
  });
});

describe('açık sayfa sorusu', () => {
  it('yalnızca kayıtlı sayfa varken evet der; sormak sayfayı kapatmaz', () => {
    expect(isOverlayOpen()).toBe(false);
    const close = vi.fn();
    const unregister = registerOverlay(close);
    expect(isOverlayOpen()).toBe(true);
    expect(close).not.toHaveBeenCalled();
    unregister();
    expect(isOverlayOpen()).toBe(false);
  });
});

describe('dialog açma ve kapatma', () => {
  const fake = (parts: object) => ({ open: false, setAttribute: vi.fn(), ...parts }) as unknown as HTMLDialogElement;

  it('showModal ile açar; zaten açıksa yeniden açmaz', () => {
    const showModal = vi.fn();
    openDialog(fake({ showModal }));
    openDialog(fake({ showModal, open: true }));
    expect(showModal).toHaveBeenCalledTimes(1);
  });

  it('showModal yoksa open özniteliğiyle açar, çökmez', () => {
    const dialog = fake({});
    openDialog(dialog);
    expect(vi.mocked(dialog.setAttribute).mock.calls).toEqual([['open', '']]);
  });

  it('kapatınca bitişi "close" olayına bırakır; close yoksa bitişi kendisi bildirir', () => {
    const close = vi.fn();
    const onClosed = vi.fn();
    closeDialog(fake({ close }), onClosed);
    expect(close).toHaveBeenCalledTimes(1);
    expect(onClosed).not.toHaveBeenCalled();
    closeDialog(fake({}), onClosed);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});
