// Testlerin sahte saati: beklenecek başka iş kalmayınca saat sıradaki zamanlayıcıya atlar, gerçekte beklenmez.

export function fakeClock(start = '2027-02-03T05:17:00Z') {
  const startMs = Date.parse(start);
  let now = startMs;
  const timers = new Set();
  const clock = {
    now: () => now,
    after(ms, fn) {
      const timer = { at: now + ms, fn };
      timers.add(timer);
      return () => timers.delete(timer);
    },
  };
  // İşi sahte saatle sonuna kadar yürütür.
  async function run(promise) {
    let done = false;
    const mark = () => {
      done = true;
    };
    promise.then(mark, mark);
    for (;;) {
      await new Promise((resolve) => setImmediate(resolve));
      if (done) return promise;
      const next = [...timers].sort((a, b) => a.at - b.at)[0];
      if (next === undefined) continue;
      timers.delete(next);
      now = Math.max(now, next.at);
      next.fn();
    }
  }
  return { clock, run, elapsed: () => now - startMs, pending: () => timers.size };
}
