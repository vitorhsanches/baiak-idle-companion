# Architecture

```text
Chrome Side Panel
        ↓
chrome.storage.local
        ↓
Static Content Script
        ↓
AutoSell Controller
        ↓
Visible Baiak Idle DOM
```

The side panel edits settings and reads operational status. The content script owns one AutoSell controller, listens for settings changes, and cleans up on `pagehide`. The controller owns one debounced MutationObserver and one safety timer while enabled. The content script also owns a read-only stall watcher: when `#inv-count` stays full for the configured number of minutes (meaning the game's own Auto Vender has stopped selling), it writes an alert status to `chrome.storage.local`. A minimal background service worker calls `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` so the toolbar icon opens the side panel, and listens to `chrome.storage.onChanged` for that alert to show a system notification and a toolbar badge (the only reason for the `notifications` permission); it has no messaging, tab access, or role in action execution, and no analysis pipeline participates either.
