// Paylaş düğmesinin davranışı: aynı anda tek iş, sonuç metni, iptalde sessizlik.
import { act, useLayoutEffect } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '../../screens/dom.testHelper';
import type { ShareFile } from './shareFile';
import type { ShareRequest } from './shareMenu';
import { useShare } from './useShare';

const platform = vi.hoisted(() => ({ native: true, share: null as unknown as (request: ShareRequest) => Promise<unknown> }));

vi.mock('./shareFile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./shareFile')>()),
  platformShareDeps: () => ({
    native: platform.native,
    now: () => 1,
    loadShare: async () => ({ share: (request: ShareRequest) => platform.share(request) }),
    loadCacheFiles: async () => ({
      list: async () => [],
      write: async (path: string) => `file:///cache/${path}`,
      removeFolder: async () => {},
      removeFile: async () => {},
    }),
    download: () => {},
  }),
}));

const FILE: ShareFile = {
  name: 'turkiye-atlasi-2026.png',
  content: { kind: 'text', text: '', mimeType: 'image/png' },
  title: 't',
  dialogTitle: 'd',
};
const DONE = { text: 'Dosya, seçtiğin uygulamaya verildi.', tone: 'info' };
const FAILED = { text: 'Dosya hazırlanamadı. Yeniden dene.', tone: 'error' };
const MENU_FAILED = { text: 'Dosya paylaşma menüsüne verilemedi. Yeniden dene.', tone: 'error' };

type Share = ReturnType<typeof useShare>;
const seen: Record<string, Share> = {};
let unmount: () => void;

function Probe({ id }: { id: string }) {
  const share = useShare();
  useLayoutEffect(() => {
    seen[id] = share;
  });
  return null;
}

beforeEach(() => {
  platform.native = true;
  platform.share = async () => ({});
  unmount = mount(<><Probe id="a" /><Probe id="b" /></>);
});

afterEach(() => unmount());

const run = (id: string, prepare: Parameters<Share['share']>[0] = () => FILE) => act(() => seen[id].share(prepare));

describe('useShare', () => {
  it('dosya verilince sonucu yazar, yalnızca o düğmenin altında', async () => {
    expect(seen.a).toMatchObject({ working: false, status: null });
    await run('a');
    expect(seen.a).toMatchObject({ working: false, status: DONE });
    expect(seen.b.status).toBeNull();
  });

  it('menü kapatılınca hiçbir şey yazmaz, önceki sonucu da siler', async () => {
    await run('a');
    platform.share = () => Promise.reject(new Error('Share canceled'));
    await run('a');
    expect(seen.a).toMatchObject({ working: false, status: null });
  });

  it('menü açılamazsa hatayı yazar; yeniden denenebilir', async () => {
    platform.share = () => Promise.reject(new Error('Unsupported url'));
    await run('a');
    expect(seen.a).toMatchObject({ working: false, status: MENU_FAILED });
    platform.share = async () => ({});
    await run('a');
    expect(seen.a.status).toEqual(DONE);
  });

  it('tanınmayan menü reddi sessiz kalmaz: menüye verilemediğini yazar', async () => {
    for (const message of ['Failed to find configured root that contains /data/cache/a.png', '']) {
      platform.share = () => Promise.reject(new Error(message));
      await run('a');
      expect(seen.a, message).toMatchObject({ working: false, status: MENU_FAILED });
    }
  });

  it('dosyanın hazırlanması hata verirse aynı hata metni yazılır, menü açılmaz', async () => {
    const menu = vi.fn();
    platform.share = menu;
    await run('a', () => {
      throw new Error('eşzamanlı');
    });
    expect(seen.a).toMatchObject({ working: false, status: FAILED });
    await run('b', () => Promise.reject(new Error('eşzamansız')));
    expect(seen.b).toMatchObject({ working: false, status: FAILED });
    expect(menu).not.toHaveBeenCalled();
  });

  it('geliştirmede indirildiğini yazar', async () => {
    platform.native = false;
    await run('a');
    expect(seen.a.status).toEqual({ text: 'Dosya indirildi.', tone: 'info' });
  });

  it('bir iş sürerken ikincisi başlamaz; bütün paylaş düğmeleri kapanır, eski sonuç silinir', async () => {
    await run('a');
    const menu = vi.fn();
    let close = () => {};
    platform.share = () => new Promise<void>((resolve) => {
      menu();
      close = resolve;
    });
    let first: Promise<void> | undefined;
    await act(async () => {
      first = seen.a.share(() => FILE);
      // Aynı dokunuşun ikinci kez gelmesi: ekran henüz yeniden çizilmedi.
      void seen.a.share(() => FILE);
    });
    expect([seen.a.working, seen.b.working]).toEqual([true, true]);
    expect(seen.a.status).toBeNull();
    const prepare = vi.fn(() => FILE);
    await run('b', prepare);
    expect(prepare).not.toHaveBeenCalled();
    expect(menu).toHaveBeenCalledTimes(1);
    await act(async () => {
      close();
      await first;
    });
    expect([seen.a.working, seen.b.working]).toEqual([false, false]);
    platform.share = async () => ({});
    await run('b', prepare);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(seen.b.status).toEqual(DONE);
  });

  it('ekran iş sürerken kapanırsa sonraki ekran iş bitince yeniden paylaşabilir', async () => {
    let close = () => {};
    platform.share = () => new Promise<void>((resolve) => {
      close = resolve;
    });
    await act(async () => {
      void seen.a.share(() => FILE);
    });
    unmount();
    unmount = mount(<Probe id="c" />);
    expect(seen.c).toMatchObject({ working: true, status: null });
    await act(async () => close());
    expect(seen.c).toMatchObject({ working: false, status: null });
  });

  it('sunucu çiziminde boştadır', () => {
    function Text() {
      const { working, status } = useShare();
      return <p>{JSON.stringify({ working, status })}</p>;
    }
    expect(renderToStaticMarkup(<Text />)).toContain('{&quot;working&quot;:false,&quot;status&quot;:null}');
  });
});
