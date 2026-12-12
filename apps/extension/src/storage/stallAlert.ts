// Stall alert status, written by the content script and read by the background worker
// (notification + badge) and the side panel.
export const STALL_ALERT_KEY = 'companion.alerts.stall';
export interface StallAlertStatus {
  active: boolean; fullSince: string | null; raisedAt: string | null;
  inventory: { current: number; capacity: number } | null; checkedAt: string | null;
}
export const emptyStallStatus = (): StallAlertStatus => ({ active: false, fullSince: null, raisedAt: null, inventory: null, checkedAt: null });
export const loadStallStatus = async (): Promise<StallAlertStatus> => {
  const values = await chrome.storage.local.get(STALL_ALERT_KEY); const value = values[STALL_ALERT_KEY];
  return value && typeof value === 'object' ? value as StallAlertStatus : emptyStallStatus();
};
export const saveStallStatus = async (status: StallAlertStatus): Promise<void> => { await chrome.storage.local.set({ [STALL_ALERT_KEY]: status }); };
