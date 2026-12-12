import { useEffect, useState } from 'react';
import type { ActionSettings, ActionStatus } from '../actions/autoSell/types';
import { ACTION_SETTINGS_KEY, DEFAULT_ACTION_SETTINGS, loadActionSettings, saveActionSettings } from '../storage/settings';
import { ACTION_STATUS_KEY, emptyActionStatus, loadActionStatus } from '../storage/status';
import { STALL_ALERT_KEY, emptyStallStatus, loadStallStatus, type StallAlertStatus } from '../storage/stallAlert';

type Page = 'AUTOMATIONS' | 'SETTINGS' | 'DEBUG';
const stateLabel: Record<ActionStatus['state'], string> = {
  disabled: 'Disabled', 'waiting-for-threshold': 'Waiting', 'waiting-for-sell-button': 'Waiting', 'opening-sale': 'Selling',
  'waiting-for-confirmation': 'Selling', 'waiting-for-manual-confirmation': 'Waiting', 'confirming-sale': 'Selling',
  'waiting-for-cooldown': 'Selling', cooldown: 'Cooldown', error: 'Error'
};
const value = (input: string | null): string => input ?? 'Never';
const time = (input: string | null): string => input ? new Date(input).toLocaleTimeString() : '—';

export function App() {
  const [page, setPage] = useState<Page>('AUTOMATIONS');
  const [settings, setSettings] = useState<ActionSettings>(DEFAULT_ACTION_SETTINGS);
  const [status, setStatus] = useState<ActionStatus>(emptyActionStatus());
  const [stall, setStall] = useState<StallAlertStatus>(emptyStallStatus());
  useEffect(() => {
    void Promise.all([loadActionSettings(), loadActionStatus(), loadStallStatus()]).then(([nextSettings, nextStatus, nextStall]) => { setSettings(nextSettings); setStatus(nextStatus); setStall(nextStall); });
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area !== 'local') return;
      if (changes[ACTION_SETTINGS_KEY]?.newValue) setSettings(changes[ACTION_SETTINGS_KEY].newValue as ActionSettings);
      if (changes[ACTION_STATUS_KEY]?.newValue) setStatus(changes[ACTION_STATUS_KEY].newValue as ActionStatus);
      if (changes[STALL_ALERT_KEY]?.newValue) setStall(changes[STALL_ALERT_KEY].newValue as StallAlertStatus);
    };
    chrome.storage.onChanged.addListener(listener); return () => chrome.storage.onChanged.removeListener(listener);
  }, []);
  const updateAutoSell = (patch: Partial<ActionSettings['autoSell']>): void => {
    const next = { ...settings, autoSell: { ...settings.autoSell, ...patch } }; setSettings(next); void saveActionSettings(next);
  };
  const updateStallAlert = (patch: Partial<ActionSettings['stallAlert']>): void => {
    const next = { ...settings, stallAlert: { ...settings.stallAlert, ...patch } }; setSettings(next); void saveActionSettings(next);
  };
  const stopAll = (): void => updateAutoSell({ enabled: false });
  return <div className="app">
    <aside><div className="brand"><b>B</b><span>Baiak<br/><strong>Companion</strong></span></div><nav>{(['AUTOMATIONS', 'SETTINGS', 'DEBUG'] as Page[]).map((item) => <button key={item} aria-current={page === item ? 'page' : undefined} onClick={() => setPage(item)}>{item}</button>)}</nav><footer>LOCAL · ACTION-FIRST</footer></aside>
    <main>
      {page === 'AUTOMATIONS' && <><header><small>AUTOMATIONS</small><h1>Auto Sell</h1></header><section className="card settings">
        <label><span>Enable Auto Sell</span><input aria-label="Enable Auto Sell" type="checkbox" checked={settings.autoSell.enabled} onChange={(event) => updateAutoSell({ enabled: event.target.checked })}/></label>
        <label><span>Confirm sales automatically</span><input aria-label="Confirm sales automatically" type="checkbox" checked={settings.autoSell.autoConfirm} onChange={(event) => updateAutoSell({ autoConfirm: event.target.checked })}/></label>
        <label><span>Threshold</span><input aria-label="Threshold" type="number" min="0" step="1" value={settings.autoSell.threshold} onChange={(event) => updateAutoSell({ threshold: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}/></label>
        <dl><div><dt>Status</dt><dd>{stateLabel[status.state]}</dd></div><div><dt>Inventory</dt><dd>{status.inventory.current ?? '—'} / {status.inventory.capacity ?? '—'}</dd></div><div><dt>Sell button</dt><dd>{!status.sellButton.found ? 'Not found' : status.sellButton.ready ? 'Ready' : 'Cooldown'}</dd></div><div><dt>Cooldown</dt><dd>{status.sellButton.cooldownText ?? '—'}</dd></div><div><dt>Last sale</dt><dd>{value(status.lastSale)}</dd></div>{status.state === 'error' && status.lastError && <div><dt>Error</dt><dd>{status.lastError}</dd></div>}</dl>
      </section><header><small>ALERTS</small><h1>Inventory full alert</h1></header><section className="card settings">
        <p>Notifies you when the inventory stays full, meaning the game's own Auto Vender stopped selling. Read-only: it never clicks.</p>
        <label><span>Enable alert</span><input aria-label="Enable inventory full alert" type="checkbox" checked={settings.stallAlert.enabled} onChange={(event) => updateStallAlert({ enabled: event.target.checked })}/></label>
        <label><span>Minutes full before alerting</span><input aria-label="Minutes full before alerting" type="number" min="1" max="120" step="1" value={settings.stallAlert.minutes} onChange={(event) => updateStallAlert({ minutes: Math.min(120, Math.max(1, Math.floor(Number(event.target.value) || 1))) })}/></label>
        <dl><div><dt>Alert</dt><dd>{!settings.stallAlert.enabled ? 'Off' : stall.active ? 'ACTIVE' : 'OK'}</dd></div><div><dt>Full since</dt><dd>{time(stall.fullSince)}</dd></div><div><dt>Last check</dt><dd>{time(stall.checkedAt)}</dd></div></dl>
      </section><button className="danger" onClick={stopAll}>STOP ALL AUTOMATIONS</button></>}
      {page === 'SETTINGS' && <><header><small>SETTINGS</small><h1>Local settings</h1></header><section className="card"><p>Settings and operational status are stored separately in chrome.storage.local.</p></section><button className="danger" onClick={stopAll}>STOP ALL AUTOMATIONS</button></>}
      {page === 'DEBUG' && <><header><small>DEBUG</small><h1>Action diagnostics</h1></header><section className="card debug"><dl>
        <div><dt>Content script</dt><dd>{status.connected ? 'Connected' : 'Not connected'}</dd></div><div><dt>AutoSell state</dt><dd>{status.state}</dd></div><div><dt>Inventory</dt><dd>{status.inventory.current ?? '—'} / {status.inventory.capacity ?? '—'}</dd></div><div><dt>Threshold</dt><dd>{status.threshold}</dd></div><div><dt>Sell button</dt><dd>found: {String(status.sellButton.found)} · ready: {String(status.sellButton.ready)} · disabled: {String(status.sellButton.disabled)} · classes: {status.sellButton.classes.join(' ') || 'none'}</dd></div><div><dt>Confirmation</dt><dd>{status.confirmationFound ? 'found' : 'not found'}</dd></div><div><dt>Last evaluation</dt><dd>{value(status.lastEvaluation)}</dd></div><div><dt>Last sell click</dt><dd>{value(status.lastSellClick)}</dd></div><div><dt>Last confirmation</dt><dd>{value(status.lastConfirmation)}</dd></div><div><dt>Last error</dt><dd>{value(status.lastError)}</dd></div>
      </dl><h2>Recent logs</h2><ol className="logs">{status.logs.map((entry, index) => <li key={`${entry.at}-${index}`}><time>{entry.at}</time> {entry.message}</li>)}</ol></section></>}
    </main>
  </div>;
}
