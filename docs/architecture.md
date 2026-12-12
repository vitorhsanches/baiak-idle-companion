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

The side panel edits settings and reads operational status. The content script owns one AutoSell controller, listens for settings changes, and cleans up on `pagehide`. The controller owns one debounced MutationObserver and one safety timer while enabled. A minimal background service worker only calls `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` so the toolbar icon opens the side panel; it has no messaging, tab access, or role in action execution, and no analysis pipeline participates either.
