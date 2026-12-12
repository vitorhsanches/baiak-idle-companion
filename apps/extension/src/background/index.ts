// Only job: make the toolbar icon open the side panel. Runs on every worker start
// so the behavior survives reloads and updates. No messaging, tabs or network access.
const enablePanelOnActionClick = (): void => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error: unknown) => {
    console.error('[BIC] failed to set side panel behavior', error);
  });
};

enablePanelOnActionClick();
chrome.runtime.onInstalled.addListener(enablePanelOnActionClick);
