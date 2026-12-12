/* global process */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { contentScriptViolations } from './verify-content.mjs';
const outputDirectory = resolve('dist/extension');
const fail = (message) => { throw new Error(`Build verification failed: ${message}`); };
const read = (file) => readFileSync(file, 'utf8');
const listFiles = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const path = resolve(directory, entry.name);
  return entry.isDirectory() ? listFiles(path) : [path];
});
if (!existsSync(outputDirectory)) fail('dist/extension is missing');
const manifestPath = resolve(outputDirectory, 'manifest.json');
if (!existsSync(manifestPath)) fail('manifest.json is missing');
const manifest = JSON.parse(read(manifestPath));
if (manifest.manifest_version !== 3) fail('manifest is not V3');
if (JSON.stringify(manifest.permissions) !== JSON.stringify(['sidePanel', 'storage', 'notifications'])) fail('permissions are not minimal');
for (const forbidden of ['host_permissions', 'cookies', 'tabs', 'scripting', 'webRequest', '<all_urls>']) if (JSON.stringify(manifest).includes(forbidden)) fail(`forbidden manifest capability: ${forbidden}`);
if (manifest.content_scripts?.length !== 1) fail('exactly one content script is required');
const contentScript = manifest.content_scripts[0];
if (JSON.stringify(contentScript.matches) !== JSON.stringify(['https://baiakidle.com/jogar', 'https://baiakidle.com/jogar/*'])) fail('content script route is not minimal');
if (contentScript.run_at !== 'document_idle' || 'world' in contentScript) fail('content script must use the default isolated world at document_idle');
if (JSON.stringify(manifest.background) !== JSON.stringify({ service_worker: 'background.js', type: 'module' })) fail('background must be the single local background.js worker');
const builtBackground = existsSync(resolve(outputDirectory, 'background.js')) ? read(resolve(outputDirectory, 'background.js')) : '';
if (!builtBackground.includes('setPanelBehavior')) fail('background.js must enable opening the side panel from the toolbar icon');
for (const forbidden of ['chrome.tabs', 'chrome.scripting', 'onMessage', 'sendMessage']) if (builtBackground.includes(forbidden)) fail(`background.js must stay minimal: found ${forbidden}`);
if (!existsSync(resolve(outputDirectory, 'icon-128.png'))) fail('icon-128.png (stall alert notification icon) is missing');
for (const entry of [manifest.side_panel?.default_path, manifest.background.service_worker, ...contentScript.js]) if (typeof entry !== 'string' || !existsSync(resolve(outputDirectory, entry))) fail(`missing manifest entry: ${entry}`);
const builtContentScript = read(resolve(outputDirectory, 'content.js'));
const contentViolations = contentScriptViolations(builtContentScript);
if (contentViolations.length) fail(`content.js is not self-contained: ${contentViolations.join(', ')}`);
process.stdout.write('Content script self-contained: passed\n');
const files = listFiles(outputDirectory);
for (const file of files) {
  const name = relative(outputDirectory, file);
  if (name.endsWith('.map')) fail(`source map emitted: ${name}`);
  if (/\.(?:js|html)$/i.test(name)) {
    const content = read(file);
    for (const forbidden of ['document.cookie', 'localStorage', 'sessionStorage', 'XMLHttpRequest', 'WebSocket', 'fetch(', 'chrome.cookies', 'chrome.webRequest', 'chrome.debugger', 'world: MAIN', 'eval(', 'new Function']) if (content.includes(forbidden)) fail(`forbidden runtime pattern ${forbidden} in ${name}`);
    if (/\b(?:importScripts|import)\s*\(\s*['"]https?:\/\//.test(content)) fail(`remote script import in ${name}`);
    if (/<(?:script|link)\b[^>]+(?:src|href)=['"]https?:\/\//i.test(content)) fail(`remote HTML asset in ${name}`);
  }
}
for (const directory of ['apps/extension/src']) for (const file of listFiles(resolve(directory))) {
  if (!/\.(?:ts|tsx)$/.test(file) || /\.test\.(?:ts|tsx)$/.test(file)) continue;
  const content = read(file);
  for (const forbidden of ['document.cookie', 'localStorage', 'sessionStorage', 'XMLHttpRequest', 'WebSocket', 'fetch(', 'chrome.cookies', 'chrome.webRequest', 'chrome.debugger', 'world: MAIN', 'eval(', 'new Function']) if (content.includes(forbidden)) fail(`forbidden source pattern ${forbidden} in ${relative('.', file)}`);
}
process.stdout.write(`Build verified: ${files.length} files, Manifest V3, local-only runtime.\n`);
