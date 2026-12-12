import { createAutoSellController } from '../actions/autoSell/controller';
import type { ActionSettings } from '../actions/autoSell/types';
import { createStallWatcher } from '../actions/stallAlert/watcher';
import { ACTION_SETTINGS_KEY, loadActionSettings, normalizeActionSettings } from '../storage/settings';
console.info('[BIC] content script started');
let controller: ReturnType<typeof createAutoSellController> | null = null;
let watcher: ReturnType<typeof createStallWatcher> | null = null; let disposed = false;
const apply = (settings: ActionSettings): void => {
  if (disposed) return;
  if (controller) controller.update(settings.autoSell); else controller = createAutoSellController(settings.autoSell);
  if (watcher) watcher.update(settings.stallAlert); else watcher = createStallWatcher(settings.stallAlert);
};
void loadActionSettings().then(apply);
const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
  if (area !== 'local' || !changes[ACTION_SETTINGS_KEY]) return;
  apply(normalizeActionSettings(changes[ACTION_SETTINGS_KEY].newValue));
};
chrome.storage.onChanged.addListener(onChanged);
window.addEventListener('pagehide', () => {
  disposed = true; controller?.stop(); controller = null; watcher?.stop(); watcher = null;
  chrome.storage.onChanged.removeListener(onChanged);
}, { once: true });
