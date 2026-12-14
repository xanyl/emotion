import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Config} from '@remotion/cli/config';

const findLocalBrowser = (): string | null => {
  const envPath = process.env.REMOTION_BROWSER_EXECUTABLE || process.env.CHROME_EXECUTABLE;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  // Check Playwright cached Chromium on macOS/Linux/Windows
  const pwCache =
    process.platform === 'win32'
      ? path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')
      : process.platform === 'darwin'
        ? path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
        : path.join(os.homedir(), '.cache', 'ms-playwright');

  if (fs.existsSync(pwCache)) {
    const entries = fs
      .readdirSync(pwCache)
      .filter((n) => n.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const entry of entries) {
      const macArm = path.join(
        pwCache,
        entry,
        'chrome-mac-arm64',
        'Google Chrome for Testing.app',
        'Contents',
        'MacOS',
        'Google Chrome for Testing',
      );
      const macX64 = path.join(
        pwCache,
        entry,
        'chrome-mac',
        'Google Chrome for Testing.app',
        'Contents',
        'MacOS',
        'Google Chrome for Testing',
      );
      const linuxBin = path.join(pwCache, entry, 'chrome-linux', 'chrome');
      const winBin = path.join(pwCache, entry, 'chrome-win', 'chrome.exe');
      for (const binPath of [macArm, macX64, linuxBin, winBin]) {
        if (fs.existsSync(binPath)) return binPath;
      }
    }
  }
  return null;
};

const detectLowVramNvidia = (): number | null => {
  if (process.platform === 'darwin') {
    return null;
  }
  try {
    const out = execFileSync(
      'nvidia-smi',
      ['--query-gpu=memory.total', '--format=csv,noheader,nounits'],
      {encoding: 'utf8', timeout: 800, stdio: ['ignore', 'pipe', 'ignore']},
    );
    const vramMb = parseInt(out.trim().split(/\r?\n/)[0] || '', 10);
    return Number.isFinite(vramMb) ? vramMb : null;
  } catch {
    return null;
  }
};

const resolveHardwareSafeConcurrency = (): number => {
  const envRaw = process.env.REMOTION_CONCURRENCY || process.env.EMOTION_REMOTION_CONCURRENCY;
  if (envRaw) {
    const parsed = parseInt(envRaw, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  const cpuCount = Math.max(1, os.cpus().length || 2);
  const totalRamGb = os.totalmem() / 1024 ** 3;
  const vramMb = detectLowVramNvidia();

  // Cap concurrency <= 2 on low-VRAM (<= 4GB, e.g. GTX 1050 Ti) or <= 8GB RAM machines
  if (totalRamGb <= 8.5 || (vramMb !== null && vramMb <= 4096)) {
    return Math.min(2, cpuCount);
  }

  return Math.max(1, Math.min(4, Math.floor(cpuCount / 2)));
};

const browser = findLocalBrowser();
if (browser) {
  Config.setBrowserExecutable(browser);
}
Config.setConcurrency(resolveHardwareSafeConcurrency());
Config.setOverwriteOutput(true);
