// Shared headless Chrome, so a screenshot costs a page instead of a browser start. Run once in the background: node tools/chrome.mjs
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { ROOT } from './server.mjs';
export const PORT = 9355;
export const ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--mute-audio'];
export const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export async function getBrowser() {
  try { const b = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null, protocolTimeout: 300000 }); return { browser: b, shared: true }; } catch { /* fall through */ }
  return { browser: await puppeteer.launch({ executablePath: EXE, headless: true, args: ARGS, protocolTimeout: 300000 }), shared: false };
}
if (process.argv[1] && process.argv[1].endsWith('chrome.mjs')) {
  const start = async () => {
    const b = await puppeteer.launch({ executablePath: EXE, headless: true, args: [...ARGS, `--remote-debugging-port=${PORT}`], userDataDir: path.join(ROOT, 'node_modules/.chrome-shared') });
    console.log('chrome up on', PORT, new Date().toISOString());
    b.on('disconnected', () => { console.log('chrome gone, restarting'); setTimeout(start, 1500); });
  };
  await start();
}
