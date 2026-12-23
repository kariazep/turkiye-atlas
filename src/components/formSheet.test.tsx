// Ortak form sayfası: kaydetme, vazgeçme, yazılanların sorulmadan silinmemesi, iki adımlı silme ve odak. Gerçek
// react-dom istemcisi küçük bir DOM taklidiyle çalışır; klavye ve yerleşim telefonda denenir.
import { act, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page } from '../screens/dom.testHelper';
import { descendants, fromFake, headingProblems, nameProblems, textProblems, touchProblems, widthProblems } from '../screens/a11yRules.testHelper';
import { closeOpenOverlay, isOverlayOpen } from '../lib/overlay';
import { BottomSheet } from './BottomSheet';
import { FormField } from './FormField';
import { FormSheet, type FormResult } from './FormSheet';

const OPEN = 'Yeni gezi';
const DELETION = { label: 'Geziyi sil', warning: 'Ziyaretlerin durur.' };

let unmount = () => {};
let log: string[] = [];

interface ScreenProps {
  initialName?: string;
  deletable?: boolean;
  // Kapanınca açan düğme listeden kalkar.
  openerGoes?: boolean;
}

function Screen({ initialName = '', deletable = false, openerGoes = false }: ScreenProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initialName);
  const [saved, setSaved] = useState(false);
  return (
    <main tabIndex={-1}>
      <h1>Geziler</h1>
      {saved && openerGoes ? null : <button type="button" className="min-h-touch" onClick={() => setOpen(true)}>{OPEN}</button>}
      {open ? (
        <FormSheet
          title="Gezi formu"
          isDirty={name !== initialName}
          canSave={name.trim() !== ''}
          onSave={() => {
            log.push(`kaydet ${name}`);
            setSaved(true);
          }}
          deletion={deletable ? DELETION : undefined}
          onClosing={() => log.push('kapanıyor')}
          onClosed={(result: FormResult) => {
            log.push(result);
            setOpen(false);
          }}
        >
          <FormField label="AD" value={name} onChange={setName} />
        </FormSheet>
      ) : null}
    </main>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
  log = [];
});
afterEach(() => {
  unmount();
  unmount = () => {};
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const dialog = () => page.querySelector('dialog');
const button = (text: string) =>
  (dialog() ?? page).descendants().find((node) => node.nodeName === 'BUTTON' && node.textContent === text);
const sheetText = () => dialog()?.textContent ?? '';
const focused = () => `${page.activeElement.nodeName} ${page.activeElement.textContent}`;

async function tap(text: string) {
  const target = button(text);
  expect(target, text).toBeDefined();
  await act(async () => {
    target?.focus();
    target?.dispatch('click');
  });
}
async function type(value: string) {
  const input = page.querySelector('input');
  await act(async () => {
    input?.focus();
    // react-dom, değerin değiştiğini öğenin value'sundan anlar.
    Object.assign(input ?? {}, { value });
    input?.dispatch('input');
  });
}
// Android geri tuşu.
const back = async () => {
  await act(async () => void expect(closeOpenOverlay()).toBe(true));
  await wait(0);
};
// Tarayıcının kapatma isteği (Esc): "cancel" engellenmezse sayfa kapanır. forced: olay engellenemez.
const escape = async (forced = false) => {
  let prevented = false;
  await act(async () => {
    prevented = dialog()?.dispatch('cancel', false, 0, { cancelable: !forced }).defaultPrevented ?? false;
    if (!prevented) {
      dialog()?.close();
    }
  });
  await wait(0);
  return prevented;
};

async function start(props: ScreenProps = {}) {
  unmount = mount(<Screen {...props} />);
  await tap(OPEN);
  await wait(350);
}

const QUESTION = 'Yazdıkların silinsin mi?';

describe('açılış', () => {
  it('odak başlıktadır, yazı alanında değil; düğmeler kayan bölümün dışındadır', async () => {
    await start();
    expect(focused()).toBe('H2 Gezi formu');
    const [body, footer] = dialog()?.childNodes ?? [];
    expect(body.attributes.get('class')).toContain('overflow-y-auto');
    expect(footer.attributes.get('class')).toContain('shrink-0');
    expect(footer.textContent).toBe('VazgeçKaydet');
  });

  it('açan düğmeye çift dokunuşun ikincisi kaydetmez ve kapatmaz', async () => {
    unmount = mount(<Screen initialName="Karadeniz" />);
    await tap(OPEN);
    await wait(349);
    await tap('Kaydet');
    await tap('Vazgeç');
    expect(log).toEqual([]);
    await wait(1);
    await tap('Kaydet');
    expect(log).toEqual(['kaydet Karadeniz', 'kapanıyor']);
  });
});

describe('kaydetme', () => {
  it('kaydedilemezken “Kaydet” etkin değildir', async () => {
    await start();
    expect(button('Kaydet')?.attributes.has('disabled')).toBe(true);
    await type('Karadeniz');
    expect(button('Kaydet')?.attributes.has('disabled')).toBe(false);
  });

  it('dokunulduğu an bir kez kaydeder; çift dokunuş ikinci kez kaydetmez, çağıran kaydedildiğini kapanıştan sonra öğrenir', async () => {
    await start();
    await type('Karadeniz');
    const save = button('Kaydet');
    await act(async () => {
      save?.dispatch('click');
      save?.dispatch('click');
    });
    expect(log).toEqual(['kaydet Karadeniz', 'kapanıyor']);
    await wait(0);
    expect(log).toEqual(['kaydet Karadeniz', 'kapanıyor', 'saved']);
    expect(dialog()).toBeNull();
    expect(focused()).toBe(`BUTTON ${OPEN}`);
  });

  it('“Kaydet” ile kapanış arasında gelen geri tuşu soru açmaz', async () => {
    await start();
    await type('Karadeniz');
    await act(async () => {
      button('Kaydet')?.dispatch('click');
      closeOpenOverlay();
    });
    expect(sheetText()).not.toContain(QUESTION);
    await wait(0);
    expect(log.at(-1)).toBe('saved');
  });

  it('açan düğme kaydedince kalktıysa odak ekranın ana bölgesine geçer', async () => {
    await start({ openerGoes: true });
    await type('Karadeniz');
    await tap('Kaydet');
    await wait(0);
    expect(page.activeElement === page.querySelector('main')).toBe(true);
  });
});

describe('vazgeçme', () => {
  it.each([
    ['“Vazgeç”', () => tap('Vazgeç')],
    ['geri tuşu', back],
    ['tarayıcının kapatması', escape],
    ['tarayıcının engellenemeyen kapatması', () => escape(true)],
  ])('değişiklik yokken %s sormadan kapatır', async (_name, leave) => {
    await start();
    await leave();
    await wait(0);
    expect(log.filter((item) => item !== 'kapanıyor')).toEqual(['cancelled']);
    expect(dialog()).toBeNull();
    expect(isOverlayOpen()).toBe(false);
    expect(focused()).toBe(`BUTTON ${OPEN}`);
  });

  it.each([
    ['“Vazgeç”', () => tap('Vazgeç')],
    ['geri tuşu', back],
    ['tarayıcının kapatması', escape],
    ['tarayıcının engellenemeyen kapatması', () => escape(true)],
  ])('değişiklik varken %s soruyu gösterir, yazılan durur', async (_name, leave) => {
    await start();
    await type('Karadeniz');
    await leave();
    await wait(0);
    expect(log).toEqual([]);
    expect(dialog()?.open).toBe(true);
    const [body, footer] = dialog()?.childNodes ?? [];
    expect(footer.textContent).toBe(`${QUESTION}Yazdıklarımı silForma dön`);
    expect(focused()).toBe(`P ${QUESTION}`);
    // Soru açıkken form dokunulmaz ve okunmazdır.
    expect(body.attributes.has('inert')).toBe(true);
    await wait(350);
    await tap('Forma dön');
    expect(focused()).toBe('BUTTON Vazgeç');
    expect(body.attributes.has('inert')).toBe(false);
    await wait(350);
    await tap('Kaydet');
    expect(log[0]).toBe('kaydet Karadeniz');
  });

  it.each([
    ['geri tuşu', back],
    ['tarayıcının kapatması', escape],
    ['tarayıcının engellenemeyen kapatması', () => escape(true)],
  ])('soru açıkken %s forma döndürür', async (_name, leave) => {
    await start();
    await type('Karadeniz');
    await back();
    await leave();
    expect(dialog()?.open).toBe(true);
    expect(sheetText()).not.toContain(QUESTION);
    expect(focused()).toBe('BUTTON Vazgeç');
    expect(log).toEqual([]);
  });

  it('“Yazdıklarımı sil” kaydetmeden kapatır; “Vazgeç”e çift dokunuşun ikincisi ona düşmez', async () => {
    await start();
    await type('Karadeniz');
    await tap('Vazgeç');
    await tap('Yazdıklarımı sil');
    expect(log).toEqual([]);
    await wait(350);
    await tap('Yazdıklarımı sil');
    await wait(0);
    expect(log).toEqual(['kapanıyor', 'cancelled']);
    expect(focused()).toBe(`BUTTON ${OPEN}`);
  });

  it('dışına dokunmak formu kapatmaz, soru da açmaz', async () => {
    await start();
    for (const name of ['', 'Karadeniz']) {
      await type(name);
      await act(async () => void dialog()?.dispatch('click'));
      await wait(0);
      expect(dialog()?.open).toBe(true);
      expect(sheetText()).not.toContain(QUESTION);
    }
    expect(log).toEqual([]);
  });
});

describe('silme bölümü', () => {
  it('silinecek şey yokken çizilmez', async () => {
    await start();
    expect(button(DELETION.label)).toBeUndefined();
  });

  it('iki adımlıdır: açıklama ve onay gelir, odak “Vazgeç”tedir; vazgeçilince silme düğmesine döner', async () => {
    await start({ initialName: 'Karadeniz', deletable: true });
    await tap(DELETION.label);
    expect(sheetText()).toContain(DELETION.warning);
    expect(focused()).toBe('BUTTON Vazgeç');
    const warning = page.descendants().find((node) => node.attributes.get('id') === page.activeElement.attributes.get('aria-describedby'));
    expect(warning?.textContent).toBe(DELETION.warning);
    await wait(350);
    await tap('Vazgeç');
    expect(sheetText()).not.toContain(DELETION.warning);
    expect(focused()).toBe(`BUTTON ${DELETION.label}`);
    expect(log).toEqual([]);
  });

  it.each([
    ['geri tuşu', back],
    ['tarayıcının kapatması', escape],
  ])('onay açıkken %s yalnızca onayı kapatır, ikincisi formu', async (_name, leave) => {
    await start({ initialName: 'Karadeniz', deletable: true });
    await tap(DELETION.label);
    await leave();
    expect(sheetText()).not.toContain(DELETION.warning);
    expect(dialog()?.open).toBe(true);
    expect(focused()).toBe(`BUTTON ${DELETION.label}`);
    expect(log).toEqual([]);
    await leave();
    expect(log).toEqual(['kapanıyor', 'cancelled']);
  });

  it('onayın üstünde soru açıldıysa geri tuşu önce soruyu, sonra onayı kapatır', async () => {
    await start({ initialName: 'Karadeniz', deletable: true });
    await type('Ege');
    await tap(DELETION.label);
    await wait(350);
    const footer = dialog()?.childNodes[1];
    await act(async () => void footer?.querySelector('button')?.dispatch('click'));
    expect(sheetText()).toContain(QUESTION);
    await back();
    expect(sheetText()).not.toContain(QUESTION);
    expect(sheetText()).toContain(DELETION.warning);
    await back();
    expect(sheetText()).not.toContain(DELETION.warning);
    expect(log).toEqual([]);
  });

  it('çift dokunuş onayı atlamaz; onaylanınca yazılanlar sorulmadan kapanır ve çağıran silmeyi kapanıştan sonra yapar', async () => {
    await start({ initialName: 'Karadeniz', deletable: true });
    await type('Ege');
    await tap(DELETION.label);
    await tap(DELETION.label);
    await wait(0);
    expect(log).toEqual([]);
    await wait(350);
    await tap(DELETION.label);
    expect(log).toEqual(['kapanıyor']);
    await wait(0);
    expect(log).toEqual(['kapanıyor', 'deleted']);
  });
});

describe('sayfadan sayfaya geçiş', () => {
  function Lists() {
    const [shown, setShown] = useState<'none' | 'lists' | 'form'>('none');
    const next = useRef<'none' | 'form'>('none');
    return (
      <main tabIndex={-1}>
        <button type="button" onClick={() => setShown('lists')}>Listelerini düzenle</button>
        {shown === 'lists' ? (
          <BottomSheet title="Listelerin" closeText="Kapat" onClosing={() => {}} onClosed={() => { setShown(next.current); next.current = 'none'; }}>
            <button type="button" onClick={() => { next.current = 'form'; closeOpenOverlay(); }}>Yeni liste</button>
          </BottomSheet>
        ) : null}
        {shown === 'form' ? (
          <FormSheet title="Yeni liste" isDirty={false} canSave onSave={() => log.push('kaydet')} onClosing={() => {}} onClosed={(result) => { log.push(result); setShown('lists'); }}>
            {null}
          </FormSheet>
        ) : null}
      </main>
    );
  }

  it.each([['Kaydet', ['kaydet', 'saved']], ['Vazgeç', ['cancelled']]])(
    'sayfa kapanıp form açılır, “%s” ile ilk sayfa geri gelir; son kapanışta odak ilk düğmededir',
    async (leave, expected) => {
      unmount = mount(<Lists />);
      const dialogs = () => page.descendants().filter((node) => node.nodeName === 'DIALOG').map((node) => node.querySelector('h2')?.textContent);
      await tap('Listelerini düzenle');
      await wait(350);
      await tap('Yeni liste');
      await wait(0);
      expect(dialogs()).toEqual(['Yeni liste']);
      expect(isOverlayOpen()).toBe(true);
      await wait(350);
      await tap(leave);
      await wait(0);
      expect(log).toEqual(expected);
      expect(dialogs()).toEqual(['Listelerin']);
      await back();
      expect(dialogs()).toEqual([]);
      expect(focused()).toBe('BUTTON Listelerini düzenle');
    },
  );
});

describe('erişilebilirlik', () => {
  const problems = () => {
    const root = fromFake(page.body);
    return [touchProblems, widthProblems, nameProblems, textProblems, headingProblems].flatMap((rule) => rule(root));
  };

  it('temiz, sorulu ve silme onaylı hâlde hedefler, adlar ve başlıklar kurala uyar', async () => {
    await start({ initialName: 'Karadeniz', deletable: true });
    expect(descendants(fromFake(page.body)).filter(({ tag }) => tag === 'button')).toHaveLength(4);
    expect(problems()).toEqual([]);
    await tap(DELETION.label);
    expect(problems()).toEqual([]);
    await type('Ege');
    // İlki silme onayını kapatır.
    await back();
    await back();
    expect(sheetText()).toContain(QUESTION);
    expect(problems()).toEqual([]);
  });
});
