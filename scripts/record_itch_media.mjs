import fs from 'fs';
import path from 'path';
import { spawn, spawnSync } from 'child_process';

const CHROME_BIN = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';
const DEV_URL = 'http://127.0.0.1:3000/?showcase=1';
const W = 1280;
const H = 720;
const FPS = 30;
const TRAILER_SECONDS = 60.0;
const TOTAL_FRAMES = Math.round(FPS * TRAILER_SECONDS); // 1800 frames

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// =========================================================================
// 1. SYNTHESIZE 60s STEREO RETRO CHIPTUNE WAV SOUNDTRACK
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
      Math.min(1, t / 0.8) * Math.min(1, Math.max(0, (durationSec - t) / 1.6));

    // Intensity ramp during World Boss Battles (41.5s - 57.5s)
    const intensity = t >= 41.5 && t <= 57.5 ? 1.18 : t >= 34.5 ? 1.02 : 0.88;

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
  const debugPort = 9335;
  console.log('Launching headless Chrome...');
  const { proc: chromeProc, cdp, userDataDir } = await launchBrowser(debugPort);

  try {
    console.log(`Navigating to ${DEV_URL}...`);
    await cdp.send('Page.navigate', { url: DEV_URL });

    // Wait until game + __SHOWCASE__ API + sprites are ready
    let ready = false;
    for (let i = 0; i < 100; i++) {
      ready = await cdp.evalJs(`Boolean(window.__SHOWCASE__)`);
      if (ready) break;
      await sleep(200);
    }
    if (!ready) throw new Error('Timed out waiting for window.__SHOWCASE__');
    await sleep(800);

    // Strip dev bar and inject subtle trailer overlay banner container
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

    // =====================================================================
    // PART A: GENERATE REAL IN-GAME NON-FLASHY COVER GIF (630x500, 15fps, 4.0s)
    // Seamless 4-second gentle slow pan across Abyssal Haven Courtyard + Prestige Heroes & Pets
    // (Completely non-flashy under itch.io guidelines)
    // =====================================================================
    console.log('Recording smooth non-flashy real-game Cover GIF frames...');
    await cdp.evalJs(`(() => {
      window.__SC_UI__.setCaption(null);
      window.__SC_UI__.setEndcard(false);
      window.__SHOWCASE__.setManualStep(true);
      window.__SHOWCASE__.enterAbyssalHaven();
      window.__SHOWCASE__.step(1/30);
    })()`);
    await sleep(250);

    // Hide all interactive HUD clutter for the Cover GIF? Or keep clean cropped center?
    // Cropping 756x600 around center (x=262..1018, y=50..650) keeps the real game courtyard,
    // Realm Portal, Housing & Professions Portals, Prestige heroes + pets, zero sidebars!
    const gifOut = path.resolve(process.cwd(), 'itch-cover.gif');
    const gifOverlayPng = '/tmp/sc_cover_overlay.png';
    // We create a sleek non-flashing static cover title overlay via ffmpeg drawtext or filter_complex!
    const gifFrames = 60; // 4.0s @ 15fps
    const gifFfmpeg = spawn(
      'ffmpeg',
      [
        '-y',
        '-f',
        'image2pipe',
        '-vcodec',
        'png',
        '-framerate',
        '15',
        '-i',
        'pipe:0',
        '-filter_complex',
        // Center crop 756x600 -> scale crisp 630x500 -> subtle vignette & clean static gold-bordered title header (non-flashing!)
        '[0:v]crop=756:600:262:52,scale=630:500:flags=lanczos,' +
          'drawbox=x=45:y=16:w=540:h=72:color=0x090c18@0.88:t=fill,' +
          'drawbox=x=45:y=16:w=540:h=72:color=0xf59e0b@0.95:t=2,' +
          "drawtext=text='REALM OF THE ABYSS':x=(w-text_w)/2:y=27:fontsize=28:fontcolor=0xfde047:shadowcolor=0x000000:shadowx=2:shadowy=2," +
          "drawtext=text='CO-OP BULLET-HELL PIXEL MMORPG':x=(w-text_w)/2:y=61:fontsize=13:fontcolor=0x7dd3fc:shadowcolor=0x000000:shadowx=1:shadowy=1," +
          'drawbox=x=125:y=460:w=380:h=26:color=0x090c18@0.84:t=fill,' +
          'drawbox=x=125:y=460:w=380:h=26:color=0x38bdf8@0.85:t=1,' +
          "drawtext=text='PRESTIGE CLASSES  ·  WORLD BOSSES  ·  HOUSING':x=(w-text_w)/2:y=467:fontsize=12:fontcolor=0xf8fafc:shadowcolor=0x000000:shadowx=1:shadowy=1," +
          'split[s0][s1];[s0]palettegen=max_colors=192:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4',
        '-loop',
        '0',
        gifOut,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'] }
    );
    let gifErr = '';
    gifFfmpeg.stderr.on('data', (d) => (gifErr += d.toString()));

    for (let f = 0; f < gifFrames; f++) {
      // Periodic 2*PI cycle across 60 frames for seamless looping without cuts or flashes
      const phase = (f / gifFrames) * Math.PI * 2;
      await cdp.evalJs(`(() => {
        const pos = window.__SHOWCASE__.getPlayerPos();
        window.__SHOWCASE__.setCamera(
          pos.x + Math.sin(${phase}) * 28,
          pos.y - 26 + Math.cos(${phase}) * 16
        );
        window.__SHOWCASE__.moveNexusSquad(${f / 15});
        window.__SHOWCASE__.step(1/15);
      })()`);
      const png = await cdp.capturePngBuffer();
      if (!gifFfmpeg.stdin.write(png)) {
        await new Promise((r) => gifFfmpeg.stdin.once('drain', r));
      }
    }
    gifFfmpeg.stdin.end();
    const gifCode = await new Promise((r) => gifFfmpeg.on('close', r));
    if (gifCode !== 0) throw new Error(`Cover GIF ffmpeg failed: ${gifErr}`);
    const gifStats = fs.statSync(gifOut);
    console.log(`Generated ${gifOut} (${(gifStats.size / 1024).toFixed(1)} KB)`);

    // =====================================================================
    // PART B: GENERATE 60s FULL GAMEPLAY TRAILER MP4 (1280x720 @ 30fps)
    // =====================================================================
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

    console.log(`Capturing ${TOTAL_FRAMES} live frames across 8 gameplay acts...`);

    // Helper for frame state tracking
    let currentAct = '';
    let clickClaimDone = false;
    let housingBuiltDone = false;
    let ahSelectedSecond = false;
    let chestSat = false;
    let wbVictoryTriggered = false;
    let nexusBasePos = { x: 1600, y: 1600 };
    let landmarkBase = { x: 1600, y: 1600, name: '' };

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const t = f / FPS;

      // ---------------------------------------------------------------
      // ACT 1 (0.0s - 4.0s): AUTHENTIC LOGIN SCREEN + PANNING REALM
      // ---------------------------------------------------------------
      if (t < 4.0) {
        if (currentAct !== 'login') {
          currentAct = 'login';
          await cdp.evalJs(`(() => {
            window.__SC_UI__.setEndcard(false);
            window.__SC_UI__.setCaption(null);
            window.__SHOWCASE__.setManualStep(true);
            window.__SHOWCASE__.setCamera(null);
            window.__SHOWCASE__.showLogin();
          })()`);
          await sleep(160);
        }
        await cdp.evalJs(`window.__SHOWCASE__.step(1/${FPS})`);
      }

      // ---------------------------------------------------------------
      // ACT 2 (4.0s - 11.5s): CHARACTER SELECT + PRESTIGE ASCENSION
      // ---------------------------------------------------------------
      else if (t < 11.5) {
        const localT = t - 4.0;
        if (currentAct !== 'chars') {
          currentAct = 'chars';
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.showCharacterSelect();
            window.__SC_UI__.setCaption('CHARACTER ROSTER & PRESTIGE CLASSES', 'Max Level 20 heroes ascend into Mythic Prestige forms', 'bottom');
          })()`);
          await sleep(160);
        } else if (localT >= 2.3 && currentAct === 'chars') {
          currentAct = 'chars_hover';
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setHoverPrestige('sc_char_4');
            window.__SC_UI__.setCaption('PRESTIGE ASCENSION', 'Priest transforms into Hierophant — Celestial Oracle', 'bottom');
          })()`);
          await sleep(120);
        } else if (localT >= 5.0 && currentAct === 'chars_hover') {
          currentAct = 'chars_ascended';
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setHoverPrestige(null);
            window.__SHOWCASE__.prestigePreviewChar('sc_char_4');
            window.__SC_UI__.setCaption('ASCENDED!', 'New Prestige title, golden star crest & upgraded sprite', 'bottom');
          })()`);
          await sleep(120);
        }
        await cdp.evalJs(`window.__SHOWCASE__.step(1/${FPS})`);
      }

      // ---------------------------------------------------------------
      // ACT 3 (11.5s - 18.5s): ABYSSAL HAVEN COURTYARD PAN
      // ---------------------------------------------------------------
      else if (t < 18.5) {
        const localT = t - 11.5;
        if (currentAct !== 'haven') {
          currentAct = 'haven';
          nexusBasePos = await cdp.evalJs(`(() => {
            window.__SHOWCASE__.enterAbyssalHaven();
            window.__SC_UI__.setCaption('ABYSSAL HAVEN SOCIAL HUB', 'Realm Portal, Zone Teleporter, Professions Hall, World Chat & Pets', 'top');
            return window.__SHOWCASE__.getPlayerPos();
          })()`);
          await sleep(160);
        }
        const p = easeInOut(localT / 7.0);
        // Pan smoothly from bottom teleporter/plaza up across courtyard & portals
        const camX = nexusBasePos.x - 130 + p * 260;
        const camY = nexusBasePos.y + 110 - p * 175;
        await cdp.evalJs(`(() => {
          window.__SHOWCASE__.setCamera(${camX}, ${camY});
          window.__SHOWCASE__.moveNexusSquad(${localT});
          window.__SHOWCASE__.step(1/${FPS});
        })()`);
      }

      // ---------------------------------------------------------------
      // ACT 4 (18.5s - 23.5s): LIVE AUCTION HOUSE
      // ---------------------------------------------------------------
      else if (t < 23.5) {
        const localT = t - 18.5;
        if (currentAct !== 'ah') {
          currentAct = 'ah';
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(null);
            window.__SHOWCASE__.openAuctionHouse();
            window.__SC_UI__.setCaption(null);
          })()`);
          await sleep(180);
        }
        if (localT >= 2.2 && !ahSelectedSecond) {
          ahSelectedSecond = true;
          await cdp.evalJs(`(() => {
            const buttons = Array.from(document.querySelectorAll('button'));
            const row = buttons.find((b) => b.textContent && b.textContent.includes('Astral'));
            if (row) row.click();
          })()`);
          await sleep(80);
        }
        await cdp.evalJs(`window.__SHOWCASE__.step(1/${FPS})`);
      }

      // ---------------------------------------------------------------
      // ACT 5 (23.5s - 34.5s): PERSONAL HOUSING SHACK -> TIER 5 MANOR + CHAIR
      // ---------------------------------------------------------------
      else if (t < 34.5) {
        const localT = t - 23.5;
        if (localT < 2.5) {
          if (currentAct !== 'house1') {
            currentAct = 'house1';
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.closeModals();
              window.__SHOWCASE__.enterHousingTier(1);
              window.__SC_UI__.setCaption('PERSONAL HOUSING — TIER 1 LITTLE SHACK', 'Start from a humble wooden shack and upgrade to a Grand Manor', 'top');
            })()`);
            await sleep(160);
          }
          const pos = await cdp.evalJs(`window.__SHOWCASE__.getPlayerPos()`);
          const p = easeInOut(localT / 2.5);
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${pos.x - 45 + p * 90}, ${pos.y - 20});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        } else if (localT < 6.8) {
          if (currentAct !== 'house_upg') {
            currentAct = 'house_upg';
            await cdp.evalJs(`(() => {
              window.__SC_UI__.setCaption(null);
              window.__SHOWCASE__.setCamera(null);
              window.__SHOWCASE__.openHousingUpgradeReady(5);
            })()`);
            await sleep(180);
          }
          // Click "Complete Upgrade!" after 0.9s to trigger the animated Tier 5 build sequence!
          if (localT >= 3.4 && !clickClaimDone) {
            clickClaimDone = true;
            await cdp.evalJs(`(() => {
              const btns = Array.from(document.querySelectorAll('button'));
              const claim = btns.find((b) => b.textContent && b.textContent.includes('Complete Upgrade'));
              if (claim) claim.click();
            })()`);
          }
          // Let real React timeouts advance naturally during the 2.2s animated build overlay!
          await sleep(34);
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
            await sleep(160);
          }
          if (localT >= 8.7 && !chestSat) {
            chestSat = true;
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.sitOnChair();
              window.__SC_UI__.setCaption('RELAX AT HOME', 'Sit on chairs, decorate & craft inside your Homestead', 'top');
            })()`);
          }
          const pos = await cdp.evalJs(`window.__SHOWCASE__.getPlayerPos()`);
          const p = easeInOut((localT - 6.8) / 4.2);
          if (!chestSat) {
            await cdp.evalJs(`window.__SHOWCASE__.setCamera(${pos.x - 80 + p * 120}, ${pos.y - 35})`);
          } else {
            await cdp.evalJs(`window.__SHOWCASE__.setCamera(${pos.x}, ${pos.y})`);
          }
          await cdp.evalJs(`window.__SHOWCASE__.step(1/${FPS})`);
        }
      }

      // ---------------------------------------------------------------
      // ACT 6 (34.5s - 41.5s): OPEN-WORLD BIOMES — BEACH SHIPS & HIGHLANDS STRONGHOLD
      // ---------------------------------------------------------------
      else if (t < 41.5) {
        const localT = t - 34.5;
        if (localT < 3.5) {
          if (currentAct !== 'beach_ship') {
            currentAct = 'beach_ship';
            landmarkBase = await cdp.evalJs(`(() => {
              window.__SHOWCASE__.setCamera(null);
              const res = window.__SHOWCASE__.enterRealmLandmark('BEACH', 'ship');
              window.__SC_UI__.setCaption('EXPLORE 9 SEAMLESS BIOMES', 'Board Pirate Ships & loot guarded Open-World Chests', 'top');
              return res;
            })()`);
            await sleep(140);
          }
          const p = easeInOut(localT / 3.5);
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${landmarkBase.x - 95 + p * 190}, ${landmarkBase.y - 30 + p * 40});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        } else {
          if (currentAct !== 'highlands_keep') {
            currentAct = 'highlands_keep';
            landmarkBase = await cdp.evalJs(`(() => {
              const res = window.__SHOWCASE__.enterRealmLandmark('HIGHLANDS');
              window.__SC_UI__.setCaption('STRONGHOLDS & CAVERNS', 'Battle zone elites guarding rare treasure chests', 'top');
              return res;
            })()`);
            await sleep(140);
          }
          const p = easeInOut((localT - 3.5) / 3.5);
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${landmarkBase.x + 80 - p * 160}, ${landmarkBase.y - 25 + p * 35});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        }
      }

      // ---------------------------------------------------------------
      // ACT 7 (41.5s - 57.5s): ALL 3 WORLD BOSS FIGHTS + VICTORY LOOT
      // ---------------------------------------------------------------
      else if (t < 57.5) {
        if (t < 46.8) {
          // WORLD BOSS 1: ABYSSAL KRAKEN
          const localT = t - 41.5;
          if (currentAct !== 'wb_kraken') {
            currentAct = 'wb_kraken';
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.setCamera(null);
              window.__SHOWCASE__.startWorldBossFight('kraken');
              window.__SC_UI__.setCaption('WORLD BOSS 1/3 · ABYSSAL KRAKEN', 'Hourly global World Boss events with party bullet-hell combat', 'bottom');
            })()`);
            await sleep(140);
          }
          const volley = f % 5 === 0 ? 'true' : 'false';
          const cx = 55.5 * 32 + Math.sin(localT * 0.65) * 45;
          const cy = 29.8 * 32 + Math.cos(localT * 0.5) * 28;
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${cx}, ${cy});
            window.__SHOWCASE__.stepWorldBossSquad(${localT}, ${volley});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        } else if (t < 52.0) {
          // WORLD BOSS 2: IRON TITAN GOLEM
          const localT = t - 46.8;
          if (currentAct !== 'wb_golem') {
            currentAct = 'wb_golem';
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.startWorldBossFight('iron_golem');
              window.__SC_UI__.setCaption('WORLD BOSS 2/3 · IRON TITAN GOLEM', 'Shatter colosseum shields & dodge magma anvil slams', 'bottom');
            })()`);
            await sleep(140);
          }
          const volley = f % 5 === 0 ? 'true' : 'false';
          const cx = 55.5 * 32 + Math.cos(localT * 0.6) * 40;
          const cy = 29.8 * 32 + Math.sin(localT * 0.5) * 25;
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${cx}, ${cy});
            window.__SHOWCASE__.stepWorldBossSquad(${localT + 2.0}, ${volley});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        } else {
          // WORLD BOSS 3: BROOD QUEEN ARACHNA + VICTORY CHEST
          const localT = t - 52.0;
          if (currentAct !== 'wb_spider') {
            currentAct = 'wb_spider';
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.startWorldBossFight('giant_spider');
              window.__SC_UI__.setCaption('WORLD BOSS 3/3 · BROOD QUEEN ARACHNA', 'Co-op raid parties earn Soulbound God gear & Boss Chests', 'bottom');
            })()`);
            await sleep(140);
          }
          if (localT >= 3.4 && !wbVictoryTriggered) {
            wbVictoryTriggered = true;
            await cdp.evalJs(`(() => {
              window.__SHOWCASE__.triggerBossVictory();
              window.__SC_UI__.setCaption('WORLD BOSS DEFEATED!', 'Claim Crimson & Gold Soulbound Loot Bags and Trophies', 'bottom');
            })()`);
          }
          const volley = !wbVictoryTriggered && f % 4 === 0 ? 'true' : 'false';
          const cx = 55.5 * 32 + Math.sin(localT * 0.55) * 24;
          const cy = 29.6 * 32;
          await cdp.evalJs(`(() => {
            window.__SHOWCASE__.setCamera(${cx}, ${cy});
            window.__SHOWCASE__.stepWorldBossSquad(${localT + 4.0}, ${volley});
            window.__SHOWCASE__.step(1/${FPS});
          })()`);
        }
      }

      // ---------------------------------------------------------------
      // ACT 8 (57.5s - 60.0s): HAVEN RALLY + TITLE ENDCARD
      // ---------------------------------------------------------------
      else {
        const localT = t - 57.5;
        if (currentAct !== 'finale') {
          currentAct = 'finale';
          nexusBasePos = await cdp.evalJs(`(() => {
            window.__SC_UI__.setCaption(null);
            window.__SHOWCASE__.enterAbyssalHaven();
            return window.__SHOWCASE__.getPlayerPos();
          })()`);
          await sleep(120);
        }
        const fade = Math.min(1, localT / 0.8);
        await cdp.evalJs(`(() => {
          window.__SHOWCASE__.setCamera(${nexusBasePos.x}, ${nexusBasePos.y - localT * 18});
          window.__SHOWCASE__.moveNexusSquad(${localT + 8});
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
