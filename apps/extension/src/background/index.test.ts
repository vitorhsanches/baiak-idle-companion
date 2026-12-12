import type { StallAlertStatus } from '../storage/stallAlert';

const chromeMock = () => ({
  sidePanel: { setPanelBehavior: vi.fn(async () => undefined) },
  runtime: { onInstalled: { addListener: vi.fn() } },
  storage: { onChanged: { addListener: vi.fn() } },
  action: { setBadgeText: vi.fn(async () => undefined), setBadgeBackgroundColor: vi.fn(async () => undefined) },
  notifications: { create: vi.fn(), clear: vi.fn() }
});
const status = (active: boolean): StallAlertStatus => ({ active, fullSince: '2026-12-12T12:00:00.000Z', raisedAt: active ? '2026-12-12T12:05:00.000Z' : null, inventory: { current: 33, capacity: 33 }, checkedAt: null });

describe('background worker', () => {
  let chromeApi: ReturnType<typeof chromeMock>;
  beforeEach(() => { vi.resetModules(); chromeApi = chromeMock(); Object.defineProperty(globalThis, 'chrome', { configurable: true, value: chromeApi }); });
  it('enables the side panel and listens for alerts', async () => {
    await import('./index');
    expect(chromeApi.sidePanel.setPanelBehavior).toHaveBeenCalledWith({ openPanelOnActionClick: true });
    expect(chromeApi.storage.onChanged.addListener).toHaveBeenCalledOnce();
  });
  it('notifies and sets the badge when the alert turns on', async () => {
    const { onStorageChanged } = await import('./index');
    onStorageChanged({ 'companion.alerts.stall': { oldValue: status(false), newValue: status(true) } }, 'local');
    expect(chromeApi.notifications.create).toHaveBeenCalledOnce();
    expect(chromeApi.action.setBadgeText).toHaveBeenCalledWith({ text: '!' });
  });
  it('does not notify again while the alert stays on', async () => {
    const { onStorageChanged } = await import('./index');
    onStorageChanged({ 'companion.alerts.stall': { oldValue: status(true), newValue: status(true) } }, 'local');
    expect(chromeApi.notifications.create).not.toHaveBeenCalled();
  });
  it('clears the notification and badge when the alert turns off', async () => {
    const { onStorageChanged } = await import('./index');
    onStorageChanged({ 'companion.alerts.stall': { oldValue: status(true), newValue: status(false) } }, 'local');
    expect(chromeApi.notifications.clear).toHaveBeenCalledWith('bic-stall-alert');
    expect(chromeApi.action.setBadgeText).toHaveBeenCalledWith({ text: '' });
  });
  it('ignores other keys and areas', async () => {
    const { onStorageChanged } = await import('./index');
    onStorageChanged({ 'companion.alerts.stall': { newValue: status(true) } }, 'sync');
    onStorageChanged({ other: { newValue: status(true) } }, 'local');
    expect(chromeApi.notifications.create).not.toHaveBeenCalled();
  });
});
