import { readInventory } from '../autoSell/dom';
import type { StallAlertSettings } from '../autoSell/types';
import { emptyStallStatus, saveStallStatus, type StallAlertStatus } from '../../storage/stallAlert';

// Watches the inventory counter and raises an alert when the inventory stays full for too
// long, which means the game's own Auto Vender (or any sale) has stopped working. It only
// reads the page; it never clicks anything.
export const STALL_CHECK_INTERVAL_MS = 5_000;

export interface StallWatcher { update(settings: StallAlertSettings): void; stop(): void; check(): void }

export const createStallWatcher = (initial: StallAlertSettings, write: (status: StallAlertStatus) => Promise<void> = saveStallStatus): StallWatcher => {
  let settings = initial; let timer: ReturnType<typeof setInterval> | null = null; let fullSince = 0;
  let status = emptyStallStatus(); let lastWritten = '';
  const persist = (): void => {
    // Only write when something the background or side panel cares about changed.
    const key = JSON.stringify({ ...status, checkedAt: null });
    if (key === lastWritten) return; lastWritten = key;
    void write(structuredClone(status)).catch(() => undefined);
  };
  const reset = (): void => { fullSince = 0; status = { ...emptyStallStatus(), checkedAt: new Date().toISOString() }; };
  const check = (): void => {
    if (!settings.enabled) return;
    const inventory = readInventory(); const now = Date.now();
    status.checkedAt = new Date(now).toISOString(); status.inventory = inventory;
    if (!inventory || inventory.capacity <= 0 || inventory.current < inventory.capacity) {
      if (status.active) console.info('[BIC StallAlert] inventory no longer full; alert cleared');
      fullSince = 0; status = { ...status, active: false, fullSince: null, raisedAt: null }; persist(); return;
    }
    if (!fullSince) { fullSince = now; status.fullSince = new Date(now).toISOString(); }
    if (!status.active && now - fullSince >= settings.minutes * 60_000) {
      status.active = true; status.raisedAt = new Date(now).toISOString();
      console.info(`[BIC StallAlert] inventory full (${inventory.current}/${inventory.capacity}) for ${settings.minutes} min; alert raised`);
    }
    persist();
  };
  const start = (): void => { if (timer || !settings.enabled) return; reset(); persist(); timer = setInterval(check, STALL_CHECK_INTERVAL_MS); check(); };
  const halt = (): void => { if (timer) clearInterval(timer); timer = null; reset(); persist(); };
  start();
  return {
    update(next) {
      const minutesChanged = next.minutes !== settings.minutes; settings = next;
      if (!settings.enabled) { halt(); return; }
      if (!timer) { start(); return; }
      if (minutesChanged) check();
    },
    stop: halt,
    check
  };
};
