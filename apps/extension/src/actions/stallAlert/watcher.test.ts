import { createStallWatcher, STALL_CHECK_INTERVAL_MS } from './watcher';
import type { StallAlertStatus } from '../../storage/stallAlert';

let writes: StallAlertStatus[]; let watcher: ReturnType<typeof createStallWatcher> | undefined;
const setInventory = (text: string): void => { document.body.innerHTML = `<b id="inv-count">${text}</b>`; };
const start = (minutes = 5, enabled = true) => { watcher = createStallWatcher({ enabled, minutes }, async (status) => { writes.push(status); }); return watcher; };
const last = () => writes.at(-1);
const advance = (ms: number) => { vi.advanceTimersByTime(ms); };

describe('stall alert watcher', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-12T12:00:00Z')); writes = []; document.body.innerHTML = ''; vi.spyOn(console, 'info').mockImplementation(() => undefined); });
  afterEach(() => { watcher?.stop(); watcher = undefined; vi.restoreAllMocks(); vi.useRealTimers(); });
  it('does nothing when disabled', () => { setInventory('33 / 33'); start(5, false); advance(10 * 60_000); expect(writes).toHaveLength(0); });
  it('stays quiet while the inventory is not full', () => { setInventory('20 / 33'); start(); advance(10 * 60_000); expect(last()?.active).toBe(false); expect(last()?.fullSince).toBeNull(); });
  it('does not alert before the configured minutes', () => { setInventory('33 / 33'); start(5); advance(5 * 60_000 - STALL_CHECK_INTERVAL_MS); expect(last()?.active).toBe(false); expect(last()?.fullSince).toBe('2026-12-12T12:00:00.000Z'); });
  it('alerts after staying full for the configured minutes', () => { setInventory('33 / 33'); start(5); advance(5 * 60_000); expect(last()?.active).toBe(true); expect(last()?.inventory).toEqual({ current: 33, capacity: 33 }); expect(last()?.raisedAt).toBe('2026-12-12T12:05:00.000Z'); });
  it('a sale in between restarts the countdown', () => { setInventory('33 / 33'); start(5); advance(4 * 60_000); setInventory('0 / 33'); advance(STALL_CHECK_INTERVAL_MS); setInventory('33 / 33'); advance(4 * 60_000); expect(last()?.active).toBe(false); advance(60_000 + STALL_CHECK_INTERVAL_MS); expect(last()?.active).toBe(true); });
  it('clears the alert once the inventory is no longer full', () => { setInventory('33 / 33'); start(1); advance(60_000); expect(last()?.active).toBe(true); setInventory('3 / 33'); advance(STALL_CHECK_INTERVAL_MS); expect(last()?.active).toBe(false); expect(last()?.raisedAt).toBeNull(); });
  it('treats a missing counter as not full', () => { start(1); advance(5 * 60_000); expect(last()?.active).toBe(false); });
  it('disabling clears an active alert', () => { setInventory('33 / 33'); const w = start(1); advance(60_000); expect(last()?.active).toBe(true); w.update({ enabled: false, minutes: 1 }); expect(last()?.active).toBe(false); });
  it('does not rewrite storage when only the check time changes', () => { setInventory('20 / 33'); start(); const count = writes.length; advance(10 * STALL_CHECK_INTERVAL_MS); expect(writes).toHaveLength(count); });
  it('never clicks anything', () => { document.body.innerHTML = '<b id="inv-count">33 / 33</b><button id="sell-all">venda</button>'; const click = vi.spyOn(document.querySelector<HTMLButtonElement>('#sell-all')!, 'click'); start(1); advance(10 * 60_000); expect(click).not.toHaveBeenCalled(); });
});
