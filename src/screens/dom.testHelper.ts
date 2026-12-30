// Yalnızca testlerin kullandığı küçük DOM taklidi: gerçek react-dom istemcisini tarayıcısız çalıştırmaya yetecek kadarı
// (ağaç, olaylar, odak, <dialog>). Yerleşim, klavye ve gerçek odak denenmez. Uygulama kodundan içe aktarılmaz.
// react-dom özellik denetimini yüklenirken yapar: taklit önce kurulur, istemci sonra yüklenir.
import { act, type ReactNode } from 'react';
import { vi } from 'vitest';
import { parseRoute, sameRoute } from '../lib/route';

type Listener = (event: object) => void;

export class FakeNode {
  nodeType: number;
  nodeName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  nodeValue: string | null = null;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  attributes = new Map<string, string>();
  style = { setProperty: () => {} };
  listeners: { type: string; run: Listener; capture: boolean }[] = [];
  opener: FakeNode | null = null;
  scrollTop = 0;

  constructor(nodeType: number, name: string) {
    this.nodeType = nodeType;
    this.nodeName = name.toUpperCase();
  }
  get ownerDocument() { return fakeDocument; }
  get tagName() { return this.nodeName; }
  get firstChild(): FakeNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): FakeNode | null { return this.childNodes.at(-1) ?? null; }
  get isConnected(): boolean { return fakeDocument.contains(this); }
  // <select>: react-dom seçili seçeneği buradan işaretler.
  get options() { return this.descendants().filter((node) => node.nodeName === 'OPTION'); }
  get open() { return this.attributes.has('open'); }
  get textContent(): string { return this.nodeValue ?? this.childNodes.map((node) => node.textContent).join(''); }
  set textContent(text: string) {
    [...this.childNodes].forEach((node) => this.removeChild(node));
    this.appendChild(fakeDocument.createTextNode(text));
  }

  appendChild(node: FakeNode) { return this.insertBefore(node, null); }
  insertBefore(node: FakeNode, before: FakeNode | null) {
    node.parentNode?.removeChild(node);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(node: FakeNode) {
    // Odaklı öğe sökülünce odak gövdeye düşer.
    if (node.contains(fakeDocument.activeElement)) {
      fakeDocument.activeElement = fakeDocument.body;
    }
    this.childNodes.splice(this.childNodes.indexOf(node), 1);
    node.parentNode = null;
    return node;
  }
  contains(node: FakeNode | null): boolean {
    return node !== null && (node === this || this.contains(node.parentNode));
  }
  descendants(): FakeNode[] { return this.childNodes.flatMap((node) => [node, ...node.descendants()]); }
  querySelector(tag: string) { return this.descendants().find((node) => node.nodeName === tag.toUpperCase()) ?? null; }
  getAttribute(name: string) { return this.attributes.get(name.toLowerCase()) ?? null; }
  // Etiket adı (gezinme bağlantıları) ya da react-dom'un tek sorgusu: bir radyo seçilince aynı addaki ötekileri bulur
  // (input[name="…"][type="radio"]).
  querySelectorAll(selector: string) {
    if (/^[a-z]+$/.test(selector)) {
      return this.descendants().filter((node) => node.nodeName === selector.toUpperCase());
    }
    const name = /^input\[name="(.*)"\]\[type="radio"\]$/.exec(selector)?.[1];
    return this.descendants().filter((node) => {
      const input = node as FakeNode & { type?: string; name?: string };
      return node.nodeName === 'INPUT' && input.type === 'radio' && input.name === name;
    });
  }

  setAttribute(name: string, value: string) { this.attributes.set(name.toLowerCase(), String(value)); }
  removeAttribute(name: string) { this.attributes.delete(name.toLowerCase()); }

  addEventListener(type: string, run: Listener, options?: boolean | { capture?: boolean }) {
    this.listeners.push({ type, run, capture: typeof options === 'object' ? options.capture === true : options === true });
  }
  removeEventListener(type: string, run: Listener) {
    this.listeners = this.listeners.filter((item) => item.type !== type || item.run !== run);
  }
  path(): FakeNode[] { return [this, ...(this.parentNode?.path() ?? [])]; }
  // detail: dokunuşla gelen tıklamada 1, klavyeyle üretilende 0 (tarayıcıdaki gibi).
  // fields: olaya özgü ek alanlar (ör. basılan tuş).
  dispatch(type: string, bubbles = true, detail = type === 'click' ? 1 : 0, fields: object = {}) {
    const path = this.path();
    let stopped = false;
    const event = {
      type,
      target: this,
      bubbles,
      button: 0,
      detail,
      timeStamp: Date.now(),
      defaultPrevented: false,
      preventDefault() { event.defaultPrevented = true; },
      stopPropagation() { stopped = true; },
      ...fields,
    };
    const run = (node: FakeNode, capture: boolean) => {
      if (!stopped) {
        node.listeners.filter((item) => item.type === type && item.capture === capture).forEach((item) => item.run(event));
      }
    };
    [...path].reverse().forEach((node) => run(node, true));
    (bubbles ? path : [this]).forEach((node) => run(node, false));
    return event;
  }

  // Yerleşim yoktur; kaydırmayı düzelten kodun testi yeri kendisi verir.
  getBoundingClientRect() { return { top: 0 }; }
  scrollIntoView() {}

  // Kapalı <dialog>'un içi ve açık olanın dışı odaklanamaz.
  focus() {
    const modal = fakeDocument.descendants().find((node) => node.nodeName === 'DIALOG' && node.open);
    const inClosed = fakeDocument.descendants().some((node) => node.nodeName === 'DIALOG' && !node.open && node.contains(this));
    const focusable = this.attributes.has('tabindex') || this.isTabStop();
    if (this.isConnected && focusable && !inClosed && (!modal || modal.contains(this))) {
      fakeDocument.activeElement = this;
    }
  }
  isTabStop() {
    return /^(BUTTON|INPUT|TEXTAREA|A)$/.test(this.nodeName) && !this.attributes.has('disabled');
  }
  // HTML standardı: ilk klavyeyle odaklanabilir öğe odaklanır; kapanınca odak açan öğeye döner, "close" sonra gelir.
  showModal() {
    this.opener = fakeDocument.activeElement;
    this.setAttribute('open', '');
    this.descendants().find((node) => node.isTabStop())?.focus();
  }
  close() {
    if (this.open) {
      this.removeAttribute('open');
      fakeDocument.activeElement = fakeDocument.body;
      this.opener?.focus();
      setTimeout(() => this.dispatch('close', false), 0);
    }
  }
}

// Tek seçimli listenin seçeneği: biri seçilince ötekiler bırakılır (react-dom yalnızca yeni seçileni işaretler).
class FakeOption extends FakeNode {
  private chosen = false;
  get value() { return this.attributes.get('value') ?? this.textContent; }
  get selected() { return this.chosen; }
  set selected(on: boolean) {
    if (on) {
      this.parentNode?.options.forEach((option) => Object.assign(option, { chosen: false }));
    }
    this.chosen = on;
  }
}

class FakeDocument extends FakeNode {
  documentElement = new FakeNode(1, 'html');
  body = new FakeNode(1, 'body');
  activeElement: FakeNode = this.body;
  visibilityState = 'visible';
  oninput = null;
  get defaultView() { return window; }
  createElement(name: string) { return name === 'option' ? new FakeOption(1, name) : new FakeNode(1, name); }
  createElementNS(_namespace: string, name: string) { return new FakeNode(1, name); }
  createTextNode(text: string) { return Object.assign(new FakeNode(3, '#text'), { nodeValue: text }); }
}

const fakeDocument: FakeDocument = new FakeDocument(9, '#document');
fakeDocument.appendChild(fakeDocument.documentElement).appendChild(fakeDocument.body);

// Oturum geçmişi tarayıcıdaki gibidir: her giriş kendi durumunu ve adresini tutar. pushState ve replaceState olay
// üretmez; geri, ileri ve elle yazılan adres önce "popstate", sonra "hashchange" gönderir. Geri ve ileri eşzamansızdır.
interface HistoryEntry {
  state: unknown;
  hash: string;
}
const fakeLocation = { hash: '' };
let entries: HistoryEntry[] = [{ state: null, hash: '' }];
let position = 0;
const fakeHistory = {
  get state() { return entries[position].state; },
  get length() { return entries.length; },
  pushState(state: unknown, _title: string, hash = fakeLocation.hash) {
    entries = [...entries.slice(0, position + 1), { state: structuredClone(state), hash }];
    position += 1;
    fakeLocation.hash = hash;
  },
  replaceState(state: unknown, _title: string, hash = fakeLocation.hash) {
    entries[position] = { state: structuredClone(state), hash };
    fakeLocation.hash = hash;
  },
  back() { queueMicrotask(() => traverse(-1)); },
  forward() { queueMicrotask(() => traverse(1)); },
};
function traverse(delta: number) {
  if (entries[position + delta]) {
    position += delta;
    announceEntry();
  }
}
function announceEntry() {
  fakeLocation.hash = entries[position].hash;
  fakeWindow.dispatchEvent(new Event('popstate'));
  fakeWindow.dispatchEvent(new Event('hashchange'));
}

const fakeWindow = Object.assign(new EventTarget(), {
  document: fakeDocument,
  HTMLIFrameElement: class {},
  location: fakeLocation,
  history: fakeHistory,
  scrollTo() {},
});
vi.stubGlobal('window', fakeWindow);
vi.stubGlobal('document', fakeDocument);
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
const { createRoot } = await import('react-dom/client');

// Ağacı yeni bir geçmişle ve adresle çizer; dönen işlev söker.
export function mount(node: ReactNode, hash = ''): () => void {
  entries = [{ state: null, hash }];
  position = 0;
  fakeLocation.hash = hash;
  const container = fakeDocument.body.appendChild(new FakeNode(1, 'div'));
  const root = createRoot(container as unknown as Element);
  act(() => root.render(node));
  return () => {
    act(() => root.unmount());
    fakeDocument.body.removeChild(container);
  };
}

// Adres çubuğuna yazılan adres: durumu olmayan yeni bir giriş.
export function enterAddress(hash: string) {
  return act(async () => {
    entries = [...entries.slice(0, position + 1), { state: null, hash }];
    position += 1;
    announceEntry();
  });
}

// Tarayıcının geri düğmesi: verilen adres önceki girişinse o giriş durumuyla birlikte geri gelir; değilse adres elle
// yazılmış sayılır (yeni giriş). Gezinme adresi kısa biçimiyle yazar; karşılaştırma rotaya göredir.
export function browserBack(hash: string) {
  const previous = entries[position - 1];
  return previous && sameRoute(parseRoute(previous.hash), parseRoute(hash)) ? act(async () => fakeHistory.back()) : enterAddress(hash);
}

// Tarayıcının ileri düğmesi.
export function browserForward() {
  return act(async () => fakeHistory.forward());
}

export const page = fakeDocument;

// Uygulama arka plana geçer; meanwhile çalışır (ör. saat ilerler) ve uygulama yeniden öne gelir.
export function returnFromBackground(meanwhile: () => void) {
  return act(async () => {
    fakeDocument.visibilityState = 'hidden';
    fakeDocument.dispatch('visibilitychange');
    meanwhile();
    fakeDocument.visibilityState = 'visible';
    fakeDocument.dispatch('visibilitychange');
  });
}
