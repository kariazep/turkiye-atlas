// Anahtar: erişilebilir adı ve durumu, dokunulan alan, durumun renksiz de ayrılması ve değişmesi.
import { act, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { classesOf, descendants, nameProblems, parseMarkup, textOf, textProblems, touchProblems, widthProblems, type Element } from '../screens/a11yRules.testHelper';
import { mount, page } from '../screens/dom.testHelper';
import { Switch } from './Switch';

const draw = (checked: boolean, disabled?: boolean): Element =>
  parseMarkup(renderToStaticMarkup(<Switch label="Notlarım" description="4 notun dosyaya girer" checked={checked} disabled={disabled} onChange={() => {}} />));
const buttonOf = (root: Element) => descendants(root).filter(({ tag }) => tag === 'button')[0];
// Oluk ve içindeki topuz.
function trackOf(root: Element) {
  const track = descendants(root).filter(({ attrs }) => attrs['aria-hidden'] === 'true')[0];
  return { track: classesOf(track), knob: classesOf(descendants(track)[0]) };
}
const byId = (root: Element, id: string) => descendants(root).filter(({ attrs }) => attrs.id === id);

let cleanup = () => {};
afterEach(() => cleanup());

describe('çizim', () => {
  it('switch rolünde tek düğmedir; durumu aria-checked söyler', () => {
    for (const checked of [true, false]) {
      const button = buttonOf(draw(checked));
      expect(button.attrs).toMatchObject({ type: 'button', role: 'switch', 'aria-checked': String(checked) });
    }
  });

  it('adı etiketi, açıklaması alttaki satırdır; ikisi ayrı bağlanır', () => {
    const root = draw(true);
    const { attrs } = buttonOf(root);
    expect([attrs['aria-labelledby'], attrs['aria-describedby']].map((id) => byId(root, id).map(textOf))).toEqual([['Notlarım'], ['4 notun dosyaya girer']]);
  });

  it('satırın dışındaki bir uyarı da açıklamasına bağlanabilir; önce kendi açıklaması okunur', () => {
    const root = parseMarkup(
      renderToStaticMarkup(
        <>
          <Switch label="Konum" description="2 noktan var" checked={false} describedBy="uyari" onChange={() => {}} />
          <p id="uyari">Evin gibi bir yerin noktası da gider.</p>
        </>,
      ),
    );
    const ids = buttonOf(root).attrs['aria-describedby'].split(' ');
    expect(ids.map((id) => byId(root, id).map(textOf))).toEqual([['2 noktan var'], ['Evin gibi bir yerin noktası da gider.']]);
  });

  it('bütün satır dokunulur ve en az 48 yüksektir; yazı büyüyünce uzar', () => {
    const root = draw(true);
    expect(classesOf(buttonOf(root))).toEqual(expect.arrayContaining(['min-h-touch', 'w-full']));
    expect(descendants(root).filter(({ tag }) => tag === 'button')).toHaveLength(1);
    expect(root.children).toEqual([buttonOf(root)]);
    for (const problems of [touchProblems, widthProblems, nameProblems, textProblems]) {
      expect(problems(root)).toEqual([]);
    }
  });

  it('durum yalnızca renkle değil topuzun yeriyle ve oluğun doluluğuyla da ayrılır', () => {
    const [on, off] = [trackOf(draw(true)), trackOf(draw(false))];
    expect(on.track).toEqual(expect.arrayContaining(['justify-end', 'border-accent', 'bg-accent']));
    expect(on.knob).toContain('bg-on-accent');
    expect(off.track).toEqual(expect.arrayContaining(['justify-start', 'border-ink-muted']));
    expect(off.track.filter((name) => name.startsWith('bg-'))).toEqual([]);
    expect(off.knob).toContain('bg-ink-muted');
  });

  it('pasifken soluktur ve dokunuşa kapalıdır', () => {
    expect(buttonOf(draw(true, true)).attrs).toHaveProperty('disabled');
    expect(classesOf(buttonOf(draw(true, true)))).toContain('opacity-50');
    expect(buttonOf(draw(true)).attrs).not.toHaveProperty('disabled');
  });
});

describe('değişme', () => {
  function open(disabled = false) {
    const onChange = vi.fn<(checked: boolean) => void>();
    function Host() {
      const [checked, setChecked] = useState(true);
      return (
        <Switch
          label="Notlarım"
          description="4 notun dosyaya girer"
          checked={checked}
          disabled={disabled}
          onChange={(next) => {
            onChange(next);
            setChecked(next);
          }}
        />
      );
    }
    cleanup = mount(<Host />);
    const button = page.querySelector('button');
    // detail 0: klavyenin (Boşluk, Enter) ürettiği tıklama.
    const press = (detail: number) => act(() => void button?.dispatch('click', true, detail));
    return { onChange, press, checked: () => button?.attributes.get('aria-checked') };
  }

  it('dokunuşla ve klavyeyle öteki duruma geçer', () => {
    const { onChange, press, checked } = open();
    press(1);
    expect(checked()).toBe('false');
    press(0);
    expect(checked()).toBe('true');
    expect(onChange.mock.calls).toEqual([[false], [true]]);
  });

  it('pasifken değişmez', () => {
    const { onChange, press, checked } = open(true);
    press(1);
    expect(checked()).toBe('true');
    expect(onChange).not.toHaveBeenCalled();
  });
});
