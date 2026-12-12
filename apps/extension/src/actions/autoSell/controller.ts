import { saveActionStatus } from '../../storage/status';
import { canConfirmSale, findSaleConfirmation, isSellButtonReady, readInventory, readSaleSummary, readSellButton } from './dom';
import type { ActionSettings, ActionStatus, AutoSellState } from './types';

export const CLICK_GUARD_MS = 5_000;
export const DEBOUNCE_MS = 100;
export const SAFETY_INTERVAL_MS = 1_000;
// Automatic in-flight states must resolve within this window; otherwise the cycle is
// assumed lost (modal never opened, sale silently failed, cooldown missed) and rearmed.
export const STAGE_TIMEOUT_MS = 15_000;
// If the sale modal is still open this long after a confirmation click (seen when the
// game tab is in the background), click confirm again, at most MAX_CONFIRM_RETRIES times.
export const CONFIRM_RETRY_MS = 2_000;
export const MAX_CONFIRM_RETRIES = 2;
// After this many sale cycles in a row time out with no sale, stop clicking entirely
// until the user turns Auto Sell off and on again, instead of looping forever.
export const MAX_FAILED_CYCLES = 3;
// The Sell button's countdown runs client-side and can reach zero slightly before the
// server's cooldown ends; a sale sent in that gap is silently rejected (modal closes,
// nothing sold). Wait this long after the cooldown ends before clicking Sell.
export const POST_COOLDOWN_GRACE_MS = 3_000;
const tabState = (): string => (typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'tab hidden' : 'tab visible');
const TIMED_STATES: readonly AutoSellState[] = ['opening-sale', 'waiting-for-confirmation', 'confirming-sale', 'waiting-for-cooldown'];
export interface AutoSellController { update(settings: ActionSettings['autoSell']): void; stop(): void; evaluate(): void }

export const createAutoSellController = (initial: ActionSettings['autoSell'], write: (status: ActionStatus) => Promise<void> = saveActionStatus): AutoSellController => {
  let settings = initial; let state: AutoSellState = 'disabled'; let observer: MutationObserver | null = null;
  let debounce: ReturnType<typeof setTimeout> | null = null; let safety: ReturnType<typeof setInterval> | null = null;
  let lastClickAt = 0; let disposed = false; let cycleActive = false; let signature = ''; let stageSince = Date.now();
  let lastConfirmAt = 0; let confirmRetries = 0; let failedCycles = 0; let halted = false; let cooldownEndedAt = 0; let lastSummary = '';
  let status: ActionStatus = { connected: true, state, inventory: { current: null, capacity: null }, threshold: settings.threshold,
    sellButton: { found: false, ready: false, disabled: false, classes: [], cooldownText: null }, confirmationFound: false,
    lastEvaluation: null, lastSellClick: null, lastConfirmation: null, lastSale: null, lastError: null, logs: [] };
  const persist = (): void => { void write(structuredClone(status)).catch(() => undefined); };
  const log = (message: string): void => { status.logs = [...status.logs, { at: new Date().toISOString(), message }].slice(-50); console.info(`[BIC AutoSell] ${message}`); };
  const transition = (next: AutoSellState): void => { if (state !== next) { log(`state: ${state} -> ${next}`); state = next; status.state = next; stageSince = Date.now(); } };
  const clearRuntime = (): void => { observer?.disconnect(); observer = null; if (debounce) clearTimeout(debounce); debounce = null; if (safety) clearInterval(safety); safety = null; };
  const schedule = (): void => { if (!settings.enabled || disposed) return; if (debounce) clearTimeout(debounce); debounce = setTimeout(() => { debounce = null; evaluate(); }, DEBOUNCE_MS); };
  const inspect = () => {
    const inventory = readInventory(); const button = readSellButton(); const ready = button ? isSellButtonReady(button) : false; const modal = findSaleConfirmation();
    status = { ...status, connected: true, state, threshold: settings.threshold, inventory: inventory ?? { current: null, capacity: null },
      sellButton: { found: Boolean(button), ready, disabled: Boolean(button && (button.disabled || button.hasAttribute('disabled'))), classes: button ? [...button.classList] : [], cooldownText: button && !ready ? button.textContent?.trim() || null : null },
      confirmationFound: Boolean(modal), lastEvaluation: new Date().toISOString() };
    return { inventory, button, ready, modal };
  };
  const evaluate = (): void => {
    if (disposed || !settings.enabled) return;
    try {
      const { inventory, button, ready, modal } = inspect();
      if (halted) { persist(); return; }
      const modalPendingConfirmation = Boolean(modal) && (state === 'opening-sale' || state === 'waiting-for-confirmation');
      if (TIMED_STATES.includes(state) && !modalPendingConfirmation && Date.now() - stageSince > STAGE_TIMEOUT_MS) {
        const details = `${tabState()}, modal ${modal ? 'open' : 'closed'}, inventory ${inventory ? `${inventory.current}/${inventory.capacity}` : 'unknown'}, button ${!button ? 'missing' : ready ? 'ready' : 'cooldown'}, last modal "${lastSummary || 'none'}"`;
        failedCycles += 1; cycleActive = false;
        if (failedCycles >= MAX_FAILED_CYCLES) {
          halted = true;
          status.lastError = `Stopped: ${failedCycles} sale attempts in a row had no effect (${details}). Turn Auto Sell off and on to try again.`;
          log(`halted: ${status.lastError}`); transition('error'); persist(); return;
        }
        status.lastError = `Stuck in ${state} for over ${STAGE_TIMEOUT_MS / 1000}s; rearmed, failed cycle ${failedCycles}/${MAX_FAILED_CYCLES} (${details})`;
        log(`recovered: ${status.lastError}`); transition('waiting-for-threshold');
      }
      if (state === 'waiting-for-manual-confirmation') {
        if (modal) { persist(); return; }
        if (button && !ready) { cycleActive = false; failedCycles = 0; status.lastConfirmation = new Date().toISOString(); status.lastSale = status.lastConfirmation; transition('cooldown'); log('cooldown started'); }
        else { cycleActive = false; transition('waiting-for-threshold'); log('blocked: confirmation cancelled'); }
      }
      if (state === 'waiting-for-cooldown' || state === 'confirming-sale') {
        if (button && !ready) { cycleActive = false; failedCycles = 0; status.lastSale = new Date().toISOString(); transition('cooldown'); log('cooldown started'); }
        else {
          if (state === 'waiting-for-cooldown' && modal && settings.autoConfirm && confirmRetries < MAX_CONFIRM_RETRIES && Date.now() - lastConfirmAt >= CONFIRM_RETRY_MS && canConfirmSale(modal)) {
            confirmRetries += 1; modal.confirm.click(); lastConfirmAt = Date.now(); status.lastConfirmation = new Date(lastConfirmAt).toISOString();
            log(`confirmation retry ${confirmRetries}/${MAX_CONFIRM_RETRIES} (${tabState()}, modal still open)`);
          }
          persist(); return;
        }
      }
      if (state === 'cooldown') {
        if (!button || !ready) { persist(); return; }
        if (cooldownEndedAt < stageSince) { cooldownEndedAt = Date.now(); log(`cooldown finished; waiting ${POST_COOLDOWN_GRACE_MS / 1000}s before selling`); }
        cycleActive = false;
      }
      if (state === 'opening-sale' || state === 'waiting-for-confirmation') {
        if (!modal) { transition('waiting-for-confirmation'); persist(); return; }
        lastSummary = readSaleSummary(modal); log(`confirmation detected: "${lastSummary}"`);
        if (!settings.autoConfirm) { transition('waiting-for-manual-confirmation'); persist(); return; }
        transition('confirming-sale'); const current = findSaleConfirmation();
        if (!settings.enabled || !current || current.card !== modal.card || !canConfirmSale(current)) {
          transition('error'); status.lastError = 'Confirmation became invalid'; cycleActive = false; persist(); return;
        }
        current.confirm.click(); lastConfirmAt = Date.now(); confirmRetries = 0; status.lastConfirmation = new Date(lastConfirmAt).toISOString(); log(`confirmation click (${tabState()})`); transition('waiting-for-cooldown'); persist(); return;
      }
      if (!inventory || inventory.current <= settings.threshold) { cycleActive = false; if (inventory) failedCycles = 0; transition('waiting-for-threshold'); persist(); return; }
      if (!button || !ready) { transition(button ? 'cooldown' : 'waiting-for-sell-button'); persist(); return; }
      if (Date.now() - cooldownEndedAt < POST_COOLDOWN_GRACE_MS) { persist(); return; }
      if (cycleActive || Date.now() - lastClickAt < CLICK_GUARD_MS) { log('blocked: click guard'); persist(); return; }
      const freshButton = readSellButton(); const freshInventory = readInventory();
      if (!settings.enabled || !freshButton || !isSellButtonReady(freshButton) || !freshInventory || freshInventory.current <= settings.threshold) { log('blocked: DOM changed before click'); persist(); return; }
      cycleActive = true; transition('opening-sale'); freshButton.click(); lastClickAt = Date.now(); status.lastSellClick = new Date(lastClickAt).toISOString(); log(`sell click (${tabState()})`); persist();
    } catch (error) { cycleActive = false; transition('error'); status.lastError = error instanceof Error ? error.message : String(error); log(`blocked: ${status.lastError}`); persist(); }
  };
  const start = (): void => {
    if (observer || disposed) return;
    observer = new MutationObserver(() => { const inventory = document.querySelector('#inv-count')?.textContent ?? ''; const button = readSellButton(); const modal = findSaleConfirmation(); const next = `${inventory}|${button?.disabled}|${button?.className}|${Boolean(modal)}`; if (next !== signature) { signature = next; schedule(); } });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'disabled'] });
    safety = setInterval(evaluate, SAFETY_INTERVAL_MS); log('started'); schedule(); persist();
  };
  const stopRuntime = (): void => { clearRuntime(); cycleActive = false; transition('disabled'); log('stopped'); persist(); };
  const update = (next: ActionSettings['autoSell']): void => {
    if (!next.enabled && halted) { halted = false; failedCycles = 0; log('halt cleared'); }
    settings = next; status.threshold = next.threshold; if (!next.enabled) stopRuntime(); else { start(); schedule(); } };
  update(initial);
  return { update, evaluate, stop: () => { disposed = true; stopRuntime(); status.connected = false; persist(); } };
};
