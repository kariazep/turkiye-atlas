// Aylık kontrolün saati: bekleme ve süre sınırı. Saat dışarıdan verilir; testler sahte saat kullanır.

export const realClock = {
  now: () => Date.now(),
  // fn'i ms sonra çağırır; dönen işlev çağrıyı iptal eder.
  after(ms, fn) {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
};

export class TimeLimitError extends Error {
  constructor() {
    super('süre doldu');
    this.name = 'TimeLimitError';
  }
}

// Bekler; bekleme sırasında signal kesilirse kesilme nedenini fırlatır.
export function pause(clock, ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const stop = () => {
      cancel();
      reject(signal.reason);
    };
    const cancel = clock.after(ms, () => {
      signal?.removeEventListener('abort', stop);
      resolve();
    });
    signal?.addEventListener('abort', stop, { once: true });
  });
}

// İşi süre sınırıyla çalıştırır. Süre dolunca işe verilen signal kesilir ve TimeLimitError fırlatılır; iş kesilmeyi
// geç fark etse de yarım sonucu dönmez.
export async function withTimeLimit(clock, ms, work) {
  const controller = new AbortController();
  let cancel;
  const expired = new Promise((_, reject) => {
    cancel = clock.after(ms, () => {
      const error = new TimeLimitError();
      controller.abort(error);
      reject(error);
    });
  });
  try {
    return await Promise.race([work(controller.signal), expired]);
  } finally {
    cancel();
  }
}

// Saatin Türkiye'deki günü, YYYY-AA-GG.
export function turkeyDate(ms) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(ms);
}
