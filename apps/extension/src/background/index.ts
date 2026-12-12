import { STALL_ALERT_KEY, type StallAlertStatus } from '../storage/stallAlert';

// Two jobs only: make the toolbar icon open the side panel, and turn the stall alert
// written by the content script into a system notification + toolbar badge.
// No messaging, tabs or network access.
const enablePanelOnActionClick = (): void => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error: unknown) => {
    console.error('[BIC] failed to set side panel behavior', error);
  });
};

const STALL_NOTIFICATION_ID = 'bic-stall-alert';

export const showStallAlert = (status: StallAlertStatus): void => {
  const inventory = status.inventory ? `${status.inventory.current}/${status.inventory.capacity}` : 'cheio';
  const since = status.fullSince ? new Date(status.fullSince).toLocaleTimeString() : '?';
  void chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
  void chrome.action.setBadgeText({ text: '!' });
  chrome.notifications.create(STALL_NOTIFICATION_ID, {
    type: 'basic', iconUrl: 'icon-128.png', priority: 2, requireInteraction: true,
    title: 'Baiak Idle: inventário cheio',
    message: `Inventário ${inventory} desde ${since}. O Auto Vender do jogo parece ter parado.`
  });
};

export const clearStallAlert = (): void => {
  void chrome.action.setBadgeText({ text: '' });
  chrome.notifications.clear(STALL_NOTIFICATION_ID);
};

export const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
  const change = changes[STALL_ALERT_KEY]; if (area !== 'local' || !change) return;
  const next = change.newValue as StallAlertStatus | undefined; const previous = change.oldValue as StallAlertStatus | undefined;
  if (next?.active && !previous?.active) showStallAlert(next);
  else if (!next?.active && previous?.active) clearStallAlert();
};

enablePanelOnActionClick();
chrome.runtime.onInstalled.addListener(enablePanelOnActionClick);
chrome.storage.onChanged.addListener(onStorageChanged);
