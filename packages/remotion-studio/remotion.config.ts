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
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  // Check Playwright cached Chromium on macOS/Linux
  const pwCache = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  if (fs.existsSync(pwCache)) {
    const entries = fs.readdirSync(pwCache).filter((n) => n.startsWith('chromium-')).sort().reverse();
    for (const entry of entries) {
      const macArm = path.join(pwCache, entry, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing');
      const macX64 = path.join(pwCache, entry, 'chrome-mac', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing');
      if (fs.existsSync(macArm)) return macArm;
      if (fs.existsSync(macX64)) return macX64;
    }
  }
  return null;
};

const browser = findLocalBrowser();
if (browser) {
  Config.setBrowserExecutable(browser);
}
Config.setOverwriteOutput(true);
