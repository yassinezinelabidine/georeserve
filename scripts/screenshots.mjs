/**
 * Capture README screenshots with headless Chrome/Edge through the DevTools protocol.
 * Usage: start `npm run dev`, then run `node scripts/screenshots.mjs`.
 * Override the browser with CHROME_PATH if needed.
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.APP_URL || 'http://localhost:5173';
const OUT = path.resolve('docs', 'screenshots');
const PORT = 9222;

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const browserPath = candidates.find((candidate) => fs.existsSync(candidate));
if (!browserPath) throw new Error('Chrome/Edge introuvable — définissez CHROME_PATH');

fs.mkdirSync(OUT, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'georeserve-shots-'));

const browser = spawn(browserPath, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--window-size=1440,1000',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForChrome() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await sleep(250);
  }
  throw new Error('Chrome DevTools ne répond pas');
}

async function openTarget() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
  return target.webSocketDebuggerUrl;
}

function connect(url) {
  const ws = new WebSocket(url);
  let nextId = 0;
  const pending = new Map();
  const listeners = new Map();

  const ready = new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
      return;
    }
    const handlers = listeners.get(message.method) || [];
    for (const handler of handlers) handler(message.params);
  };

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const once = (method, timeoutMs = 15000) => new Promise((resolve, reject) => {
    const handler = (params) => {
      clearTimeout(timer);
      listeners.set(method, (listeners.get(method) || []).filter((h) => h !== handler));
      resolve(params);
    };
    const timer = setTimeout(() => reject(new Error(`Timeout: ${method}`)), timeoutMs);
    listeners.set(method, [...(listeners.get(method) || []), handler]);
  });

  return { ready, send, once, close: () => ws.close() };
}

async function main() {
  await waitForChrome();
  const cdp = connect(await openTarget());
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const viewport = { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false };
  const setViewport = (height = viewport.height) =>
    cdp.send('Emulation.setDeviceMetricsOverride', { ...viewport, height });

  async function navigate(url) {
    const loaded = cdp.once('Page.loadEventFired');
    await cdp.send('Page.navigate', { url });
    await loaded;
    await sleep(1200);
  }

  async function capture(name) {
    await setViewport();
    const { cssContentSize } = await cdp.send('Page.getLayoutMetrics');
    const height = Math.min(Math.ceil(cssContentSize.height), 4000);
    await setViewport(height);
    await sleep(300);
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: true,
    });
    fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
    await setViewport();
    console.log(`✓ ${name}.png (${height}px)`);
  }

  // Public login page.
  await navigate(`${BASE}/login`);
  await capture('login');

  // Sign in as the demo admin through the real API.
  const login = await cdp.send('Runtime.evaluate', {
    expression: `fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@georeserve.tn', password: 'Admin@123' })
    }).then((r) => r.status)`,
    awaitPromise: true,
    returnByValue: true,
  });
  if (login.result.value !== 200) throw new Error(`Login failed: ${login.result.value}`);

  const pages = [
    ['/', 'dashboard'],
    ['/animaux', 'animals'],
    ['/documents', 'documents'],
    ['/statistiques', 'stats'],
  ];
  for (const [route, name] of pages) {
    await navigate(`${BASE}${route}`);
    await capture(name);
  }

  // Public page in a clean session.
  await cdp.send('Network.clearBrowserCookies');
  await navigate(`${BASE}/decouverte`);
  await capture('discovery');

  cdp.close();
  console.log(`Screenshots written to ${OUT}`);
}

try {
  await main();
} finally {
  try {
    execFileSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {
    browser.kill();
  }
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {
    // Chrome may still hold the profile for a moment on Windows; harmless.
  }
}
