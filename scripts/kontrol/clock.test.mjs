import { describe, expect, it } from 'vitest';
import { TimeLimitError, pause, withTimeLimit } from './clock.mjs';
import { fakeClock } from './fakeClock.testHelper.mjs';

describe('süre sınırı', () => {
  it('süresinde biten işin sonucunu verir ve zamanlayıcı bırakmaz', async () => {
    const { clock, run, elapsed, pending } = fakeClock();
    expect(await run(withTimeLimit(clock, 1000, (signal) => pause(clock, 400, signal).then(() => 'bitti')))).toBe('bitti');
    expect(elapsed()).toBe(400);
    expect(pending()).toBe(0);
  });

  it('süre dolunca işi keser; kesilmeyi dinlemeyen iş de beklenmez', async () => {
    const { clock, run, elapsed } = fakeClock();
    let seen;
    const work = withTimeLimit(clock, 1000, (signal) => {
      seen = signal;
      return new Promise((resolve) => clock.after(5000, resolve));
    });
    await expect(run(work)).rejects.toThrow(TimeLimitError);
    expect(elapsed()).toBe(1000);
    expect(seen.aborted).toBe(true);
  });

  it('bekleme kesilince kesilme nedeniyle biter', async () => {
    const { clock, run, pending } = fakeClock();
    const waiting = withTimeLimit(clock, 1000, (signal) => pause(clock, 60_000, signal));
    await expect(run(waiting)).rejects.toThrow(TimeLimitError);
    expect(pending()).toBe(0);
  });
});
