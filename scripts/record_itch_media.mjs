import fs from 'fs';
import path from 'path';
import { spawn, spawnSync } from 'child_process';

const CHROME_BIN = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';
const DEV_URL = 'http://127.0.0.1:3000/?showcase=1';
const W = 1280;
const H = 720;
const FPS = 30;
const TRAILER_SECONDS = 42.0;
const TOTAL_FRAMES = Math.round(FPS * TRAILER_SECONDS); // 1260 frames

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// =========================================================================
// 1. SYNTHESIZE 42s STEREO RETRO CHIPTUNE WAV SOUNDTRACK
// =========================================================================
function generateTrailerAudioWav(durationSec, outWav) {
  const sampleRate = 44100;
  const totalSamples = Math.floor(durationSec * sampleRate);
  const pcm = new Int16Array(totalSamples * 2);

  // Epic D minor / F / C / G progression
  const bassNotes = [73.42, 73.42, 87.31, 65.41, 73.42, 73.42, 98.0, 82.41];
  const arpChords = [
    [293.66, 349.23, 440.0, 587.33], // Dm
    [349.23, 440.0, 523.25, 698.46], // F
    [261.63, 329.63, 392.0, 523.25], // C
    [392.0, 493.88, 587.33, 783.99], // G
  ];

  const tempoBpm = 132;
  const beatDur = 60 / tempoBpm;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const step = Math.floor(t / (beatDur / 2));
    const stepFrac = (t % (beatDur / 2)) / (beatDur / 2);
    const bar = Math.floor(step / 8);

    const envMaster =
      Math.min(1, t / 0.8) * Math.min(1, Math.max(0, (durationSec - t) / 1.4));

    // Intensity ramp during World Boss Battles (28s - 38s)
    const intensity = t >= 28.0 && t <= 38.0 ? 1.18 : t >= 23.0 ? 1.02 : 0.88;

    const bFreq = bassNotes[bar % bassNotes.length];
    const bEnv = Math.exp(-stepFrac * 3.4);
    const bassWave =
      Math.sin(2 * Math.PI * bFreq * t) * 0.55 +
      (Math.sin(4 * Math.PI * bFreq * t) > 0 ? 0.14 : -0.14);

    const chord = arpChords[bar % arpChords.length];
    const lFreq = chord[step % chord.length];
    const lEnv = Math.exp(-stepFrac * 4.4);
    const pulse = (t * lFreq) % 1 < 0.35 ? 1 : -1;
    const leadWave = pulse * lEnv * 0.22;

    const isKick = step % 2 === 0 && stepFrac < 0.35;
    const kickEnv = isKick ? Math.exp(-stepFrac * 18) : 0;
    const kick = Math.sin(2 * Math.PI * (120 - stepFrac * 90) * t) * kickEnv * 0.38;

    const pan = 0.5 + 0.22 * Math.sin(t * 1.4);
    const left = (bassWave * bEnv * 0.42 + kick + leadWave * (1 - pan)) * envMaster * intensity;
    const right = (bassWave * bEnv * 0.42 + kick + leadWave * pan) * envMaster * intensity;

    pcm[i * 2] = Math.max(-32767, Math.min(32767, Math.round(left * 14000)));
    pcm[i * 2 + 1] = Math.max(-32767, Math.min(32767, Math.round(right * 14000)));
  }

  const dataBytes = pcm.length * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);

  fs.writeFileSync(outWav, Buffer.concat([header, Buffer.from(pcm.buffer)]));
}

// =========================================================================
// 2. MINIMAL CDP CLIENT OVER NATIVE NODE 22 WEBSOCKET
// =========================================================================
class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), { once: true });
      this.ws.addEventListener('error', (err) => reject(err), { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Page JS Error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async capturePngBuffer() {
    const res = await this.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    });
    return Buffer.from(res.data, 'base64');
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function launchBrowser(debugPort) {
  const userDataDir = `/tmp/chrome-showcase-${process.pid}`;
  fs.rmSync(userDataDir, { recursive: true, force: true });
  const proc = spawn(
    CHROME_BIN,
    [
      '--headless',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--mute-audio',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      `--window-size=${W},${H}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let targetWs = null;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (r.ok) {
        const list = await r.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) {
          targetWs = page.webSocketDebuggerUrl;
          break;
        }
      }
    } catch {
      // wait
    }
    await sleep(150);
  }
  if (!targetWs) {
    proc.kill('SIGKILL');
    throw new Error('Timed out waiting for Chrome DevTools target');
  }

  const cdp = new CdpClient(targetWs);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: W,
    height: H,
    deviceScaleFactor: 1,
    mobile: false,
  });

  return { proc, cdp, userDataDir };
}

function easeInOut(t) {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

async function main() {
  const debugPort = 9336;
  console.log('Launching headless Chrome...');
  const { proc: chromeProc, cdp, userDataDir } = await launchBrowser(debugPort);

  try {
    console.log(`Navigating to ${DEV_URL}...`);
    await cdp.send('Page.navigate', { url: DEV_URL });

    let ready = false;
    for (let i = 0; i < 100; i++) {
      ready = await cdp.evalJs(`Boolean(window.__SHOWCASE__)`);
      if (ready) break;
      await sleep(200);
    }
    if (!ready) throw new Error('Timed out waiting for window.__SHOWCASE__');
    await sleep(800);

    // Strip dev bar and inject trailer overlay banner container
    await cdp.evalJs(`(() => {
      document.getElementById('ais-itch-dl-bar')?.remove();
      const old = document.getElementById('sc-banner-wrap');
      if (old) old.remove();
      const el = document.createElement('div');
      el.id = 'sc-banner-wrap';
      el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99999;font-family:monospace;';
      el.innerHTML = \`
        <div id="sc-caption" style="display:none;position:absolute;bottom:22px;left:50%;transform:translateX(-50%);background:rgba(8,11,22,0.88);border:2px solid rgba(245,158,11,0.8);padding:7px 18px;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,0.75);">
          <div id="sc-caption-title" style="color:#fde047;font-size:15px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;text-shadow:0 2px 4px #000;"></div>
          <div id="sc-caption-sub" style="color:#e2e8f0;font-size:11px;font-weight:600;letter-spacing:0.04em;margin-top:2px;"></div>
        </div>
        <div id="sc-endcard" style="display:none;position:absolute;inset:0;background:radial-gradient(circle at center, rgba(12,16,30,0.55) 0%, rgba(5,7,14,0.88) 100%);display:none;align-items:center;justify-content:center;flex-direction:column;text-align:center;">
          <div style="border:3px solid #f59e0b;background:rgba(9,12,22,0.92);padding:26px 46px;box-shadow:0 16px 48px rgba(0,0,0,0.85);">
            <div style="color:#fde047;font-size:34px;font-weight:900;letter-spacing:0.12em;text-shadow:0 3px 0 #78350f;">REALM OF THE ABYSS</div>
            <div style="color:#7dd3fc;font-size:14px;font-weight:700;letter-spacing:0.14em;margin-top:8px;">CO-OP BULLET-HELL PIXEL MMORPG</div>
            <div style="color:#cbd5e1;font-size:12px;margin-top:12px;letter-spacing:0.06em;">6 PRESTIGE CLASSES &bull; PLAYER HOUSING &bull; AUCTION HOUSE &bull; 3 WORLD BOSSES</div>
            <div style="margin-top:16px;display:inline-block;background:#f59e0b;color:#0b0f1c;font-size:13px;font-weight:900;padding:7px 20px;letter-spacing:0.1em;">PLAY FREE IN BROWSER ON ITCH.IO</div>
          </div>
        </div>
      \`;
      document.body.appendChild(el);
      window.__SC_UI__ = {
        setCaption(title, sub, pos = 'bottom') {
          const box = document.getElementById('sc-caption');
          const tEl = document.getElementById('sc-caption-title');
          const sEl = document.getElementById('sc-caption-sub');
          if (!title) { box.style.display = 'none'; return; }
          box.style.display = 'block';
          if (pos === 'top') {
            box.style.top = '18px';
            box.style.bottom = 'auto';
          } else if (pos === 'midtop') {
            box.style.top = '72px';
            box.style.bottom = 'auto';
          } else {
            box.style.top = 'auto';
            box.style.bottom = '20px';
          }
          tEl.textContent = title;
          sEl.textContent = sub || '';
          sEl.style.display = sub ? 'block' : 'none';
        },
        setEndcard(show, opacity = 1) {
          const ec = document.getElementById('sc-endcard');
          if (!show) { ec.style.display = 'none'; return; }
          ec.style.display = 'flex';
          ec.style.opacity = String(opacity);
        }
      };
    })()`);

    const wavPath = '/tmp/showcase_trailer_audio.wav';
    generateTrailerAudioWav(TRAILER_SECONDS, wavPath);
    const outMp4 = path.resolve(process.cwd(), 'realm-of-the-abyss-trailer.mp4');

    const mp4Proc = spawn(
      'ffmpeg',
      [
        '-y',
        '-f',
        'image2pipe',
        '-vcodec',
        'png',
        '-framerate',
        String(FPS),
        '-i',
        'pipe:0',
        '-i',
        wavPath,
        '-c:v',
        'libx264',
        '-profile:v',
        'baseline',
        '-level',
        '3.1',
        '-preset',
        'medium',
        '-crf',
        '19',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-shortest',
        outMp4,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'] }
    );
    let mp4Err = '';
    mp4Proc.stderr.on('data', (d) => (mp4Err += d.toString()));

    const pushFrame = async (pngBuf) => {
      if (!mp4Proc.stdin.write(pngBuf)) {
        await new Promise((r) => mp4Proc.stdin.once('drain', r));
      }
    };

    console.log(`Capturing ${TOTAL_FRAMES} live frames across 8 gameplay acts (42s)...`);

    let currentAct = '';
    let clickClaimDone = false;
    let ahSelectedSecond = false;
    let chestSat = false;
    let wbVictoryTriggered = false;
    let nexusBasePos = { x: 1600, y: 1600 };
    let landmarkBase = { x: 1600, y: 1600, name: '' };

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const t = f / FPS;

      // ACT 1 (0.0s - 3.0s): AUTHENTIC LOGIN SCREEN
      if (t < 3.0) {
        if (currentAct !== 'login') {
          currentAct = 'login';
          await cdp.evalJs(`(() => {
            window.__SC_UI__.setEndcard(false);
            window.__SC_UI__.setCaption(null);
            window.__SHOWCASE__.setManualStep(true);
            window.__SHOWCASE__.setCamera(null);
            window.__SHOWCASE__.showLogin();
          })()`);
          await sleep(140);
        }
        await cdp.evalJs(`window.__SHOWCASE__.step(1/${FPS})`);
      }
      // ACT 2 (3.0s - 8.0s): CHARACTER SELECT + PRESTIGE ASCENSION
      else if (t < 8.0) {
        const localT = t - 3.0;
        if (currentAct !== 'chars') {
          currentAct = 'chars';
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.showCharacterSelect();
            window.__SC_UI__.setCaption('CHARACTER ROSTER & PRESTIGE CLASSES', 'Max Level 20 heroes ascend into Mythic Prestige forms', 'bottom');
          })()`);
          await sleep(140);
        } else if (localT >= 1.8 && currentAct === 'chars') {
          currentAct = 'chars_hover';
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setHoverPrestige('sc_char_4');
            window.__SC_UI__.setCaption('PRESTIGE ASCENSION', 'Priest transforms into Hierophant — Celestial Oracle', 'bottom');
          })()`);
          await sleep(100);
        } else if (localT >= 3.8 && currentAct === 'chars_hover') {
          currentAct = 'chars_ascended';
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setHoverPrestige(null);
            window.__SHOWCASE__.prestigePreviewChar('sc_char_4');
            window.__SC_UI__.setCaption('ASCENDED!', 'New Prestige title, golden star crest & upgraded sprite', 'bottom');
          })()`);
          await sleep(100);
        }
        await cdp.evalJs(`window.__SHOWCASE__.step(1/${FPS})`);
      }
      // ACT 3 (8.0s - 13.0s): ABYSSAL HAVEN COURTYARD PAN
      else if (t < 13.0) {
        const localT = t - 8.0;
        if (currentAct !== 'haven') {
          currentAct = 'haven';
          nexusBasePos = await cdp.evalJs(`(() => {
            window.__SHOWCASE__.enterAbyssalHaven();
            window.__SC_UI__.setCaption('ABYSSAL HAVEN SOCIAL HUB', 'Realm Portal, Zone Teleporter, Professions Hall, World Chat & Pets', 'top');
            return window.__SHOWCASE__.getPlayerPos();
          })()`);
          await sleep(140);
        }
        const p = easeInOut(localT / 5.0);
        const camX = nexusBasePos.x - 110 + p * 220;
        const camY = nexusBasePos.y + 90 - p * 150;
        await cdp.evalJs(`(() => {
          window.__SHOWCASE__.setCamera(${camX}, ${camY});
          window.__SHOWCASE__.moveNexusSquad(${localT});
          window.__SHOWCASE__.step(1/${FPS});
        })()`);
      }
      // ACT 4 (13.0s - 17.0s): LIVE AUCTION HOUSE
      else if (t < 17.0) {
        const localT = t - 13.0;
        if (currentAct !== 'ah') {
          currentAct = 'ah';
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(null);
            window.__SHOWCASE__.openAuctionHouse();
            window.__SC_UI__.setCaption(null);
          })()`);
          await sleep(150);
        }
        if (localT >= 1.6 && !ahSelectedSecond) {
          ahSelectedSecond = true;
          await cdp.evalJs(`(() => {
            const buttons = Array.from(document.querySelectorAll('button'));
            const row = buttons.find((b) => b.textContent && b.textContent.includes('Astral'));
            if (row) row.click();
          })()`);
          await sleep(60);
        }
        await cdp.evalJs(`window.__SHOWCASE__.step(1/${FPS})`);
      }
      // ACT 5 (17.0s - 24.0s): PERSONAL HOUSING SHACK -> TIER 5 MANOR + CHAIR
      else if (t < 24.0) {
        const localT = t - 17.0;
        if (localT < 2.0) {
          if (currentAct !== 'house1') {
            currentAct = 'house1';
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.closeModals();
              window.__SHOWCASE__.enterHousingTier(1);
              window.__SC_UI__.setCaption('PERSONAL HOUSING — TIER 1 LITTLE SHACK', 'Start from a humble wooden shack and upgrade to a Grand Manor', 'top');
            })()`);
            await sleep(140);
          }
          const pos = await cdp.evalJs(`window.__SHOWCASE__.getPlayerPos()`);
          const p = easeInOut(localT / 2.0);
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${pos.x - 35 + p * 70}, ${pos.y - 15});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        } else if (localT < 5.0) {
          if (currentAct !== 'house_upg') {
            currentAct = 'house_upg';
            await cdp.evalJs(`(() => {
              window.__SC_UI__.setCaption(null);
              window.__SHOWCASE__.setCamera(null);
              window.__SHOWCASE__.openHousingUpgradeReady(5);
            })()`);
            await sleep(150);
          }
          if (localT >= 2.5 && !clickClaimDone) {
            clickClaimDone = true;
            await cdp.evalJs(`(() => {
              const btns = Array.from(document.querySelectorAll('button'));
              const claim = btns.find((b) => b.textContent && b.textContent.includes('Complete Upgrade'));
              if (claim) claim.click();
            })()`);
          }
          await sleep(30);
          await cdp.evalJs(`window.__SHOWCASE__.step(1/${FPS})`);
        } else {
          if (currentAct !== 'house5') {
            currentAct = 'house5';
            await cdp.evalJs(`(() => {
              const btns = Array.from(document.querySelectorAll('button'));
              const enterBtn = btns.find((b) => b.textContent && b.textContent.includes('Awesome'));
              if (enterBtn) enterBtn.click();
              window.__SHOWCASE__.closeModals();
              window.__SHOWCASE__.enterHousingTier(5);
              window.__SC_UI__.setCaption('TIER 5 COZY MANOR!', 'Crafting stations, garden trees, expanded chest & cozy furniture', 'top');
            })()`);
            await sleep(140);
          }
          if (localT >= 5.8 && !chestSat) {
            chestSat = true;
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.sitOnChair();
              window.__SC_UI__.setCaption('RELAX AT HOME', 'Sit on chairs, decorate & craft inside your Homestead', 'top');
            })()`);
          }
          const pos = await cdp.evalJs(`window.__SHOWCASE__.getPlayerPos()`);
          await cdp.evalJs(`window.__SHOWCASE__.setCamera(${pos.x}, ${pos.y})`);
          await cdp.evalJs(`window.__SHOWCASE__.step(1/${FPS})`);
        }
      }
      // ACT 6 (24.0s - 28.0s): OPEN-WORLD BIOMES — SHIPS & STRONGHOLDS
      else if (t < 28.0) {
        const localT = t - 24.0;
        if (currentAct !== 'biome') {
          currentAct = 'biome';
          landmarkBase = await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(null);
            const res = window.__SHOWCASE__.enterRealmLandmark('BEACH', 'ship');
            window.__SC_UI__.setCaption('EXPLORE 9 SEAMLESS BIOMES', 'Pirate Ships, Strongholds & Caverns with elite chest guards', 'top');
            return res;
          })()`);
          await sleep(140);
        }
        const p = easeInOut(localT / 4.0);
        await cdp.evalJs(`(() => {
          window.__SHOWCASE__.setCamera(${landmarkBase.x - 70 + p * 140}, ${landmarkBase.y - 20});
          window.__SHOWCASE__.step(1/${FPS});
        })()`);
      }
      // ACT 7 (28.0s - 39.0s): 3 WORLD BOSS FIGHTS + VICTORY LOOT
      else if (t < 39.0) {
        if (t < 31.5) {
          // World Boss 1: Kraken
          const localT = t - 28.0;
          if (currentAct !== 'wb1') {
            currentAct = 'wb1';
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.setCamera(null);
              window.__SHOWCASE__.startWorldBossFight('kraken');
              window.__SC_UI__.setCaption('WORLD BOSS 1/3 · ABYSSAL KRAKEN', 'Hourly global World Boss events with co-op bullet-hell combat', 'bottom');
            })()`);
            await sleep(140);
          }
          const volley = f % 5 === 0 ? 'true' : 'false';
          const cx = 55.5 * 32 + Math.sin(localT * 0.7) * 35;
          const cy = 29.8 * 32;
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${cx}, ${cy});
            window.__SHOWCASE__.stepWorldBossSquad(${localT}, ${volley});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        } else if (t < 35.0) {
          // World Boss 2: Golem
          const localT = t - 31.5;
          if (currentAct !== 'wb2') {
            currentAct = 'wb2';
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.startWorldBossFight('iron_golem');
              window.__SC_UI__.setCaption('WORLD BOSS 2/3 · IRON TITAN GOLEM', 'Shatter colosseum shields & dodge magma anvil slams', 'bottom');
            })()`);
            await sleep(140);
          }
          const volley = f % 5 === 0 ? 'true' : 'false';
          const cx = 55.5 * 32 + Math.cos(localT * 0.6) * 35;
          const cy = 29.8 * 32;
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${cx}, ${cy});
            window.__SHOWCASE__.stepWorldBossSquad(${localT + 2.0}, ${volley});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        } else {
          // World Boss 3: Spider + Victory
          const localT = t - 35.0;
          if (currentAct !== 'wb3') {
            currentAct = 'wb3';
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.startWorldBossFight('giant_spider');
              window.__SC_UI__.setCaption('WORLD BOSS 3/3 · BROOD QUEEN ARACHNA', 'Co-op raid parties earn Soulbound God gear & Boss Chests', 'bottom');
            })()`);
            await sleep(140);
          }
          if (localT >= 2.5 && !wbVictoryTriggered) {
            wbVictoryTriggered = true;
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.triggerBossVictory();
              window.__SC_UI__.setCaption('VICTORY! SOULBOUND GOD LOOT & TROPHIES', 'Claim Crimson & Gold Loot Bags and Trophies', 'bottom');
            })()`);
          }
          const volley = !wbVictoryTriggered && f % 4 === 0 ? 'true' : 'false';
          const cx = 55.5 * 32;
          const cy = 29.6 * 32;
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${cx}, ${cy});
            window.__SHOWCASE__.stepWorldBossSquad(${localT + 4.0}, ${volley});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        }
      }
      // ACT 8 (39.0s - 42.0s): HAVEN FINALE ENDCARD
      else {
        const localT = t - 39.0;
        if (currentAct !== 'finale') {
          currentAct = 'finale';
          nexusBasePos = await cdp.evalJs(`(() => {
            window.__SC_UI__.setCaption(null);
            window.__SHOWCASE__.enterAbyssalHaven();
            return window.__SHOWCASE__.getPlayerPos();
          })()`);
          await sleep(100);
        }
        const fade = Math.min(1, localT / 0.8);
        await cdp.evalJs(`(() => {
          window.__SHOWCASE__.setCamera(${nexusBasePos.x}, ${nexusBasePos.y - localT * 15});
          window.__SHOWCASE__.moveNexusSquad(${localT + 6});
          window.__SHOWCASE__.step(1/${FPS});
          window.__SC_UI__.setEndcard(true, ${fade.toFixed(3)});
        })()`);
      }

      const png = await cdp.capturePngBuffer();
      await pushFrame(png);

      if (f % 150 === 0) {
        console.log(`  Rendered frame ${f}/${TOTAL_FRAMES} (${t.toFixed(1)}s)`);
      }
    }

    mp4Proc.stdin.end();
    const mp4Code = await new Promise((r) => mp4Proc.on('close', r));
    if (mp4Code !== 0) throw new Error(`Trailer ffmpeg failed: ${mp4Err}`);
    const mp4Stats = fs.statSync(outMp4);
    console.log(`Generated ${outMp4} (${(mp4Stats.size / (1024 * 1024)).toFixed(2)} MB)`);
  } finally {
    cdp.close();
    chromeProc.kill('SIGKILL');
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
