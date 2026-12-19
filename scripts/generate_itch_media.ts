import fs from 'fs';
import path from 'path';
import { spawn, spawnSync } from 'child_process';

// Minimal offscreen RGBA canvas shim so src/game/sprites.ts runs natively in Node.js
interface RawSprite {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

const exportedSprites = new Map<string, RawSprite>();

function parseHexColor(hex: string): [number, number, number, number] {
  const s = hex.trim();
  if (s.startsWith('#')) {
    const clean = s.slice(1);
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16);
      const g = parseInt(clean[1] + clean[1], 16);
      const b = parseInt(clean[2] + clean[2], 16);
      return [r, g, b, 255];
    }
    if (clean.length >= 6) {
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      const a = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) : 255;
      return [r, g, b, a];
    }
  }
  return [255, 255, 255, 255];
}

class NodeCanvasShim {
  public width = 16;
  public height = 16;
  private buffer = new Uint8ClampedArray(16 * 16 * 4);
  private fillRgba: [number, number, number, number] = [255, 255, 255, 255];

  getContext() {
    const self = this;
    return {
      set fillStyle(val: string) {
        self.fillRgba = parseHexColor(val);
      },
      get fillStyle() {
        return '#ffffff';
      },
      fillRect(x: number, y: number, w: number, h: number) {
        const expectedLen = self.width * self.height * 4;
        if (self.buffer.length !== expectedLen) {
          self.buffer = new Uint8ClampedArray(expectedLen);
        }
        const [r, g, b, a] = self.fillRgba;
        const x0 = Math.max(0, Math.floor(x));
        const y0 = Math.max(0, Math.floor(y));
        const x1 = Math.min(self.width, Math.floor(x + w));
        const y1 = Math.min(self.height, Math.floor(y + h));
        for (let py = y0; py < y1; py++) {
          for (let px = x0; px < x1; px++) {
            const idx = (py * self.width + px) * 4;
            self.buffer[idx] = r;
            self.buffer[idx + 1] = g;
            self.buffer[idx + 2] = b;
            self.buffer[idx + 3] = a;
          }
        }
      },
    };
  }

  toDataURL() {
    // Capture copy when reg() completes
    const copy = new Uint8ClampedArray(this.buffer);
    (this as unknown as { __rawCopy: RawSprite }).__rawCopy = {
      w: this.width,
      h: this.height,
      data: copy,
    };
    return `data:image/png;base64,${this.width}x${this.height}`;
  }
}

(globalThis as unknown as { document: unknown }).document = {
  createElement: (_tag: string) => new NodeCanvasShim(),
};

import { getSpriteBank } from '../src/game/sprites';
import {
  GameMap,
  TILE_SIZE,
  createDungeonMap,
  createHousingMap,
  createNexusMap,
  createRealmMap,
  createWorldBossMap,
  getTileColor,
} from '../src/game/world';

// Load all authentic game sprites
const bank = getSpriteBank();
for (const [id, canvas] of Object.entries(bank.canvases)) {
  const shim = canvas as unknown as { __rawCopy?: RawSprite };
  if (shim.__rawCopy) {
    exportedSprites.set(id, shim.__rawCopy);
  }
}
console.log(`Loaded ${exportedSprites.size} authentic game sprites.`);

// 5x7 crisp bitmap font
const FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '01100', '10000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '·': ['00000', '00000', '01100', '01100', '00000', '00000', '00000'],
  '[': ['01110', '01000', '01000', '01000', '01000', '01000', '01110'],
  ']': ['01110', '00010', '00010', '00010', '00010', '00010', '01110'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

class FrameBuffer {
  public readonly data: Uint8Array;
  constructor(public readonly w: number, public readonly h: number) {
    this.data = new Uint8Array(w * h * 4);
  }

  clear(r: number, g: number, b: number) {
    for (let i = 0; i < this.data.length; i += 4) {
      this.data[i] = r;
      this.data[i + 1] = g;
      this.data[i + 2] = b;
      this.data[i + 3] = 255;
    }
  }

  blendPixel(x: number, y: number, r: number, g: number, b: number, alpha: number) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h || alpha <= 0) return;
    const idx = (iy * this.w + ix) * 4;
    if (alpha >= 255) {
      this.data[idx] = r;
      this.data[idx + 1] = g;
      this.data[idx + 2] = b;
      this.data[idx + 3] = 255;
      return;
    }
    const a = alpha / 255;
    const inv = 1 - a;
    this.data[idx] = Math.round(this.data[idx] * inv + r * a);
    this.data[idx + 1] = Math.round(this.data[idx + 1] * inv + g * a);
    this.data[idx + 2] = Math.round(this.data[idx + 2] * inv + b * a);
  }

  fillRect(x: number, y: number, rw: number, rh: number, r: number, g: number, b: number, alpha = 255) {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.floor(x + rw));
    const y1 = Math.min(this.h, Math.floor(y + rh));
    if (alpha >= 255) {
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          const idx = (py * this.w + px) * 4;
          this.data[idx] = r;
          this.data[idx + 1] = g;
          this.data[idx + 2] = b;
          this.data[idx + 3] = 255;
        }
      }
    } else {
      const a = alpha / 255;
      const inv = 1 - a;
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          const idx = (py * this.w + px) * 4;
          this.data[idx] = Math.round(this.data[idx] * inv + r * a);
          this.data[idx + 1] = Math.round(this.data[idx + 1] * inv + g * a);
          this.data[idx + 2] = Math.round(this.data[idx + 2] * inv + b * a);
        }
      }
    }
  }

  strokeRect(x: number, y: number, rw: number, rh: number, thickness: number, r: number, g: number, b: number, alpha = 255) {
    this.fillRect(x, y, rw, thickness, r, g, b, alpha);
    this.fillRect(x, y + rh - thickness, rw, thickness, r, g, b, alpha);
    this.fillRect(x, y, thickness, rh, r, g, b, alpha);
    this.fillRect(x + rw - thickness, y, thickness, rh, r, g, b, alpha);
  }

  fillCircle(cx: number, cy: number, radius: number, r: number, g: number, b: number, alpha = 255) {
    const r2 = radius * radius;
    const x0 = Math.max(0, Math.floor(cx - radius));
    const y0 = Math.max(0, Math.floor(cy - radius));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + radius));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + radius));
    for (let py = y0; py <= y1; py++) {
      const dy = py - cy;
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx;
        if (dx * dx + dy * dy <= r2) {
          this.blendPixel(px, py, r, g, b, alpha);
        }
      }
    }
  }

  fillRadialGlow(cx: number, cy: number, radius: number, r: number, g: number, b: number, maxAlpha: number) {
    const r2 = radius * radius;
    const x0 = Math.max(0, Math.floor(cx - radius));
    const y0 = Math.max(0, Math.floor(cy - radius));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + radius));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + radius));
    for (let py = y0; py <= y1; py++) {
      const dy = py - cy;
      for (let px = x0; px <= x1; px++) {
        const d2 = (px - cx) * (px - cx) + dy * dy;
        if (d2 <= r2) {
          const t = 1 - Math.sqrt(d2) / radius;
          const a = Math.round(t * t * maxAlpha);
          if (a > 0) this.blendPixel(px, py, r, g, b, a);
        }
      }
    }
  }

  strokeRing(cx: number, cy: number, radius: number, thickness: number, r: number, g: number, b: number, alpha = 255) {
    const inner = Math.max(0, radius - thickness * 0.5);
    const outer = radius + thickness * 0.5;
    const rIn2 = inner * inner;
    const rOut2 = outer * outer;
    const x0 = Math.max(0, Math.floor(cx - outer));
    const y0 = Math.max(0, Math.floor(cy - outer));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + outer));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + outer));
    for (let py = y0; py <= y1; py++) {
      const dy = py - cy;
      for (let px = x0; px <= x1; px++) {
        const d2 = (px - cx) * (px - cx) + dy * dy;
        if (d2 >= rIn2 && d2 <= rOut2) {
          this.blendPixel(px, py, r, g, b, alpha);
        }
      }
    }
  }

  drawSprite(spriteId: string, cx: number, cy: number, scale: number, flipX = false, alpha = 255) {
    const sp = exportedSprites.get(spriteId);
    if (!sp) return;
    const dw = Math.round(sp.w * scale);
    const dh = Math.round(sp.h * scale);
    const x0 = Math.round(cx - dw / 2);
    const y0 = Math.round(cy - dh / 2);
    for (let sy = 0; sy < sp.h; sy++) {
      for (let sx = 0; sx < sp.w; sx++) {
        const srcX = flipX ? sp.w - 1 - sx : sx;
        const sIdx = (sy * sp.w + srcX) * 4;
        const sa = sp.data[sIdx + 3];
        if (sa === 0) continue;
        const finalAlpha = alpha === 255 ? sa : Math.round((sa * alpha) / 255);
        this.fillRect(
          x0 + sx * scale,
          y0 + sy * scale,
          scale,
          scale,
          sp.data[sIdx],
          sp.data[sIdx + 1],
          sp.data[sIdx + 2],
          finalAlpha
        );
      }
    }
  }

  drawText(
    text: string,
    x: number,
    y: number,
    scale: number,
    color: [number, number, number],
    opts?: { align?: 'left' | 'center' | 'right'; shadow?: boolean; outline?: boolean; alpha?: number }
  ) {
    const upper = text.toUpperCase();
    const charStep = 6 * scale;
    const totalW = upper.length * charStep - scale;
    let startX = Math.round(x);
    if (opts?.align === 'center') startX = Math.round(x - totalW / 2);
    else if (opts?.align === 'right') startX = Math.round(x - totalW);
    const startY = Math.round(y);
    const a = opts?.alpha ?? 255;

    const renderGlyphs = (ox: number, oy: number, col: [number, number, number], ga: number) => {
      for (let ci = 0; ci < upper.length; ci++) {
        const glyph = FONT_5X7[upper[ci]] ?? FONT_5X7[' '];
        const gx = startX + ci * charStep + ox;
        for (let row = 0; row < 7; row++) {
          const line = glyph[row];
          for (let colIdx = 0; colIdx < 5; colIdx++) {
            if (line[colIdx] === '1') {
              this.fillRect(gx + colIdx * scale, startY + row * scale + oy, scale, scale, col[0], col[1], col[2], ga);
            }
          }
        }
      }
    };

    if (opts?.outline) {
      for (const [dx, dy] of [
        [-scale, 0],
        [scale, 0],
        [0, -scale],
        [0, scale],
        [scale, scale],
      ]) {
        renderGlyphs(dx, dy, [10, 12, 20], Math.round(a * 0.9));
      }
    } else if (opts?.shadow !== false) {
      renderGlyphs(scale, scale, [8, 10, 16], Math.round(a * 0.85));
    }
    renderGlyphs(0, 0, color, a);
  }
}

// Helper to draw a portion of a real WorldMap
const tileColorCache = new Map<string, [number, number, number]>();
function getTileRgb(kind: number, tx: number, ty: number): [number, number, number] {
  const hex = getTileColor(kind, tx, ty);
  let c = tileColorCache.get(hex);
  if (!c) {
    const [r, g, b] = parseHexColor(hex);
    c = [r, g, b];
    tileColorCache.set(hex, c);
  }
  return c;
}

function drawWorldSlice(
  fb: FrameBuffer,
  map: GameMap,
  camWx: number,
  camWy: number,
  worldScale: number,
  tSec: number
) {
  const pxPerTile = TILE_SIZE * worldScale;
  const halfW = fb.w / 2;
  const halfH = fb.h / 2;
  const minTx = Math.max(0, Math.floor((camWx - halfW / worldScale) / TILE_SIZE) - 1);
  const maxTx = Math.min(map.size - 1, Math.ceil((camWx + halfW / worldScale) / TILE_SIZE) + 1);
  const minTy = Math.max(0, Math.floor((camWy - halfH / worldScale) / TILE_SIZE) - 1);
  const maxTy = Math.min(map.size - 1, Math.ceil((camWy + halfH / worldScale) / TILE_SIZE) + 1);

  for (let ty = minTy; ty <= maxTy; ty++) {
    const sy = Math.round(halfH + (ty * TILE_SIZE - camWy) * worldScale);
    for (let tx = minTx; tx <= maxTx; tx++) {
      const sx = Math.round(halfW + (tx * TILE_SIZE - camWx) * worldScale);
      const kind = map.tiles[ty * map.size + tx];
      const [r, g, b] = getTileRgb(kind, tx, ty);
      fb.fillRect(sx, sy, pxPerTile + 1, pxPerTile + 1, r, g, b);
    }
  }

  // Draw map props inside viewport
  for (const prop of map.props) {
    const sx = halfW + ((prop.x + 0.5) * TILE_SIZE - camWx) * worldScale;
    const sy = halfH + ((prop.y + 0.5) * TILE_SIZE - camWy) * worldScale;
    if (sx < -64 || sy < -64 || sx > fb.w + 64 || sy > fb.h + 64) continue;
    let spriteId = prop.spriteId;
    if (spriteId === 'prop_portal') {
      spriteId = Math.floor(tSec * 2) % 2 === 0 ? 'prop_portal_0' : 'prop_portal_1';
    }
    if (spriteId === 'prop_brazier' || spriteId === 'prop_hell_brazier') {
      const glowCol: [number, number, number] =
        spriteId === 'prop_hell_brazier' ? [239, 68, 68] : [251, 146, 60];
      const pulse = 26 + Math.sin(tSec * 3.5 + prop.x) * 4;
      fb.fillRadialGlow(sx, sy, pulse, glowCol[0], glowCol[1], glowCol[2], 70);
    }
    fb.drawSprite(spriteId, sx, sy, worldScale * 1.5);
  }
}

function drawHeroWithPrestigeAura(
  fb: FrameBuffer,
  opts: {
    spritePrefix: string;
    sx: number;
    sy: number;
    scale: number;
    tSec: number;
    phaseOffset: number;
    name: string;
    roleTag?: string;
    roleColor?: [number, number, number];
    auraColor: [number, number, number];
    petSprite?: string;
    walk?: boolean;
    flipX?: boolean;
  }
) {
  const { sx, sy, scale, tSec, phaseOffset, auraColor } = opts;
  const breath = 0.65 + 0.35 * Math.sin(tSec * 2.4 + phaseOffset);
  fb.fillRadialGlow(sx, sy + 2 * scale, 14 * scale, auraColor[0], auraColor[1], auraColor[2], Math.round(75 * breath));
  fb.strokeRing(sx, sy + 7 * scale, 10 * scale, 2, auraColor[0], auraColor[1], auraColor[2], Math.round(160 * breath));

  const frame = opts.walk && Math.floor(tSec * 5 + phaseOffset) % 2 === 1 ? '1' : '0';
  const spId = opts.spritePrefix === 'admin_krozeey_archer'
    ? 'admin_krozeey_archer'
    : `${opts.spritePrefix}_prestige_down_${frame}`;
  fb.drawSprite(spId, sx, sy, scale, Boolean(opts.flipX));

  if (opts.petSprite) {
    const px = sx - 12 * scale + Math.sin(tSec * 2.2 + phaseOffset) * 4;
    const py = sy + 6 * scale + Math.cos(tSec * 3.1 + phaseOffset) * 3;
    fb.drawSprite(opts.petSprite, px, py, Math.max(2, scale - 1), Boolean(opts.flipX));
  }

  // Name & HP bar cleanly above hero (crisp integer pixel scale)
  const tagY = sy - 14 * scale;
  if (opts.roleTag && opts.roleColor) {
    fb.drawText(opts.roleTag, sx, tagY - 12, 1, opts.roleColor, { align: 'center', outline: true });
  }
  fb.drawText(opts.name, sx, tagY, 2, [254, 240, 138], { align: 'center', outline: true });
  const barW = 44;
  fb.fillRect(sx - barW / 2, tagY + 17, barW, 5, 15, 23, 42, 220);
  fb.fillRect(sx - barW / 2 + 1, tagY + 18, barW - 2, 3, 34, 197, 94, 255);
}

// Pre-build world maps once
console.log('Generating game worlds for authentic showcase captures...');
const nexusMap = createNexusMap();
const realmMap = createRealmMap(4242);
const krakenMap = createWorldBossMap('kraken');
const golemMap = createWorldBossMap('iron_golem');
const spiderMap = createWorldBossMap('giant_spider');
const houseMap = createHousingMap(5);

// =========================================================================
// 1. GENERATE ITCH.IO COVER GIF (630 x 500, 15 fps, 4.0s seamless loop)
//    Zero strobing/flashing — smooth atmospheric pixel-art hero battle loop
// =========================================================================
function generateCoverGif() {
  const W = 630;
  const H = 500;
  const FPS = 15;
  const DURATION = 4.0;
  const FRAMES = Math.round(FPS * DURATION); // 60 frames
  const fb = new FrameBuffer(W, H);

  const rawPath = '/tmp/cover_raw.rgba';
  const outGif = path.resolve(process.cwd(), 'itch-cover.gif');
  const fd = fs.openSync(rawPath, 'w');

  const arenaX = 55.5 * TILE_SIZE;
  const arenaY = 29.5 * TILE_SIZE;
  const prestigeSquad = [
    { prefix: 'wizard', x: 78, y: 294, aura: [168, 85, 247] as [number, number, number], name: 'ARCHMAGE' },
    { prefix: 'archer', x: 162, y: 332, aura: [45, 212, 191] as [number, number, number], name: 'WINDWARDEN' },
    { prefix: 'knight', x: 246, y: 294, aura: [251, 191, 36] as [number, number, number], name: 'PALADIN' },
    { prefix: 'priest', x: 384, y: 294, aura: [254, 240, 138] as [number, number, number], name: 'HIEROPHANT' },
    { prefix: 'rogue', x: 468, y: 332, aura: [244, 63, 94] as [number, number, number], name: 'SHADOWBLADE' },
    { prefix: 'necromancer', x: 552, y: 294, aura: [52, 211, 153] as [number, number, number], name: 'LICH LORD' },
  ];

  // Fixed starfield positions for clean parallax drift
  const stars = Array.from({ length: 48 }, (_, i) => ({
    x: ((i * 137) % W),
    y: ((i * 61) % 210),
    r: (i % 3) + 1,
    phase: i * 0.41,
  }));

  for (let f = 0; f < FRAMES; f++) {
    const loopT = (f / FRAMES) * Math.PI * 2;
    const tSec = f / FPS;

    // Smooth dark abyssal backdrop gradient
    for (let py = 0; py < H; py++) {
      const k = py / H;
      const r = Math.round(10 + k * 14);
      const g = Math.round(10 + k * 12);
      const b = Math.round(24 + k * 28);
      fb.fillRect(0, py, W, 1, r, g, b);
    }

    // Subtle starry void upper sky (gentle alpha shimmer, never strobing)
    for (const s of stars) {
      const a = 110 + Math.round(55 * Math.sin(loopT + s.phase));
      fb.fillRect(s.x, s.y, s.r, s.r, 196, 181, 253, a);
    }

    // Render authentic Colosseum World Boss arena stone ground in lower 60% of cover
    drawWorldSlice(fb, golemMap, arenaX + Math.sin(loopT) * 14, arenaY + 35, 2, tSec);
    // Soft upper gradient vignette over the horizon join
    for (let gy = 140; gy < 235; gy++) {
      const alpha = Math.round(((235 - gy) / 95) * 235);
      fb.fillRect(0, gy, W, 1, 13, 13, 28, alpha);
    }

    // Center Abyssal Portal & Braziers framing the 3 World Bosses
    const portalId = Math.floor((f / 15) * 2) % 2 === 0 ? 'prop_portal_0' : 'prop_portal_1';
    fb.fillRadialGlow(315, 208, 115, 139, 92, 246, 85 + Math.round(18 * Math.sin(loopT)));
    fb.drawSprite(portalId, 315, 202, 5);
    fb.drawSprite('prop_celestial_pillar', 210, 198, 3);
    fb.drawSprite('prop_celestial_pillar', 420, 198, 3);
    fb.drawSprite('prop_hell_brazier', 155, 218, 3);
    fb.drawSprite('prop_hell_brazier', 475, 218, 3);

    // The 3 World Bosses hovering gently in front of the portal
    const bossBob = Math.sin(loopT) * 5;
    fb.fillRadialGlow(315, 216 + bossBob, 68, 245, 158, 11, 70);
    fb.drawSprite('enemy_forge_colossus', 315, 212 + bossBob, 5);
    fb.drawSprite('enemy_mini_octopus', 112, 200 - bossBob * 0.7, 4);
    fb.drawSprite('enemy_lair_broodmother', 518, 200 - bossBob * 0.7, 4);

    // Smoothly orbiting arcane projectiles (subtle, continuous loop — not flashy!)
    for (let p = 0; p < 10; p++) {
      const ang = loopT + (p * Math.PI * 2) / 10;
      const orbX = 315 + Math.cos(ang) * 94;
      const orbY = 222 + Math.sin(ang) * 32;
      fb.fillCircle(orbX, orbY, 5, 192, 132, 252, 160);
      fb.fillCircle(orbX, orbY, 2.5, 250, 204, 21, 220);
    }

    // 6 Heroic Prestige Classes in front formation (spaced cleanly with zero label overlap)
    for (let i = 0; i < prestigeSquad.length; i++) {
      const h = prestigeSquad[i];
      const bob = Math.sin(loopT + i * 1.05) * 3;
      const breathe = 0.72 + 0.28 * Math.sin(loopT + i);
      fb.fillRadialGlow(h.x, h.y + 4, 34, h.aura[0], h.aura[1], h.aura[2], Math.round(70 * breathe));
      const frameIdx = Math.floor(f / 8 + i) % 2;
      fb.drawSprite(`${h.prefix}_prestige_down_${frameIdx}`, h.x, h.y + bob, 3, i >= 3);
      fb.drawText(h.name, h.x, h.y + 30, 1, [254, 240, 138], { align: 'center', outline: true });
    }

    // Golden Treasure Chest & Companion Pets neatly centered below hero labels
    fb.drawSprite('prop_boss_chest', 315, 396, 3);
    fb.drawSprite('pet_celestial_seraph', 268, 392 + Math.sin(loopT * 2) * 3, 2);
    fb.drawSprite('pet_abyssal_dragon', 362, 392 - Math.sin(loopT * 2) * 3, 2, true);

    // Top Emblem Banner (clean pixel frame, zero flashing)
    fb.fillRect(36, 18, W - 72, 92, 11, 14, 26, 225);
    fb.strokeRect(36, 18, W - 72, 92, 3, 245, 158, 11, 235);
    fb.strokeRect(42, 24, W - 84, 80, 1, 168, 85, 247, 160);
    fb.drawText('REALM OF THE ABYSS', W / 2, 38, 4, [253, 224, 71], { align: 'center', outline: true });
    fb.drawText('CO-OP PIXEL BULLET-HELL MMO', W / 2, 76, 2, [226, 232, 240], { align: 'center', outline: true });

    // Clean Footer Ribbon
    fb.fillRect(28, 444, W - 56, 38, 11, 14, 26, 230);
    fb.strokeRect(28, 444, W - 56, 38, 2, 245, 158, 11, 200);
    fb.drawText('9 BIOMES  3 WORLD BOSSES  6 PRESTIGE CLASSES  PETS', W / 2, 456, 1, [254, 243, 199], {
      align: 'center',
      outline: true,
    });

    fs.writeSync(fd, fb.data);
  }
  fs.closeSync(fd);

  // Two-pass high quality crisp pixel-art GIF encoding under 3MB
  const palPath = '/tmp/cover_palette.png';
  const gen = spawnSync(
    'ffmpeg',
    ['-y', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${W}x${H}`, '-framerate', `${FPS}`, '-i', rawPath, '-vf', 'palettegen=max_colors=128:stats_mode=diff', palPath],
    { stdio: 'pipe' }
  );
  if (gen.status !== 0) throw new Error(gen.stderr.toString());

  const enc = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      `${W}x${H}`,
      '-framerate',
      `${FPS}`,
      '-i',
      rawPath,
      '-i',
      palPath,
      '-lavfi',
      'paletteuse=dither=bayer:bayer_scale=3',
      '-loop',
      '0',
      outGif,
    ],
    { stdio: 'pipe' }
  );
  if (enc.status !== 0) throw new Error(enc.stderr.toString());
  const st = fs.statSync(outGif);
  console.log(`Generated ${outGif} (${(st.size / 1024).toFixed(1)} KB)`);
}

// =========================================================================
// 2. GENERATE RETRO CHIPTUNE SOUNDTRACK WAV FOR THE TRAILER
// =========================================================================
function generateTrailerAudioWav(durationSec: number, outWav: string) {
  const sampleRate = 44100;
  const totalSamples = Math.floor(durationSec * sampleRate);
  const pcm = new Int16Array(totalSamples * 2);

  // Driving minor pentatonic / boss arpeggio notes in Hz (D minor / F major epic pixel progression)
  const bassNotes = [73.42, 73.42, 87.31, 65.41, 73.42, 73.42, 98.0, 82.41]; // D2, F2, C2, G2, E2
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
    const step = Math.floor(t / (beatDur / 2)); // eighth-note grid
    const stepFrac = (t % (beatDur / 2)) / (beatDur / 2);
    const bar = Math.floor(step / 8);

    // Master fade in / fade out
    const envMaster =
      Math.min(1, t / 0.8) * Math.min(1, Math.max(0, (durationSec - t) / 1.4));

    // Intensity ramp during Raid Fight scene (9.5s - 19s)
    const raidBoost = t >= 9.0 && t <= 19.5 ? 1.18 : 0.88;

    // 1. Warm square/triangle bass pulse
    const bFreq = bassNotes[bar % bassNotes.length];
    const bEnv = Math.exp(-stepFrac * 3.5);
    const bassWave = Math.sin(2 * Math.PI * bFreq * t) * 0.55 + (Math.sin(4 * Math.PI * bFreq * t) > 0 ? 0.14 : -0.14);

    // 2. Heroic chiptune lead arpeggio
    const chord = arpChords[bar % arpChords.length];
    const lFreq = chord[step % chord.length];
    const lEnv = Math.exp(-stepFrac * 4.5);
    const pulse = (t * lFreq) % 1 < 0.35 ? 1 : -1;
    const leadWave = pulse * lEnv * 0.24;

    // 3. Soft snare / kick percussion (filtered, clean)
    const isKick = step % 2 === 0 && stepFrac < 0.35;
    const kickEnv = isKick ? Math.exp(-stepFrac * 18) : 0;
    const kick = Math.sin(2 * Math.PI * (120 - stepFrac * 90) * t) * kickEnv * 0.38;

    // Stereo subtle panning on lead
    const pan = 0.5 + 0.22 * Math.sin(t * 1.4);
    const left = (bassWave * bEnv * 0.42 + kick + leadWave * (1 - pan)) * envMaster * raidBoost;
    const right = (bassWave * bEnv * 0.42 + kick + leadWave * pan) * envMaster * raidBoost;

    pcm[i * 2] = Math.max(-32767, Math.min(32767, Math.round(left * 14000)));
    pcm[i * 2 + 1] = Math.max(-32767, Math.min(32767, Math.round(right * 14000)));
  }

  // Write WAV header + PCM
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
// 3. GENERATE SMOOTH GAMEPLAY TRAILER MP4 (1280 x 720, 30 fps, 28 seconds)
// =========================================================================
function drawHudChrome(fb: FrameBuffer, opts: { zoneName: string; hpPct: number; mpPct: number; online: number; bossTitle?: string; bossHpPct?: number }) {
  // Top-left zone nameplate
  fb.fillRect(16, 14, 320, 44, 11, 15, 28, 225);
  fb.strokeRect(16, 14, 320, 44, 2, 245, 158, 11, 210);
  fb.drawText(opts.zoneName, 26, 21, 2, [254, 240, 138], { outline: true });
  fb.drawText(`REALM ONLINE: ${opts.online} HEROES`, 26, 41, 1, [74, 222, 128], { outline: true });

  // Top-center Boss HP Bar when fighting boss
  if (opts.bossTitle && typeof opts.bossHpPct === 'number') {
    const bw = 460;
    const bx = (fb.w - bw) / 2;
    fb.fillRect(bx - 6, 14, bw + 12, 44, 15, 10, 20, 230);
    fb.strokeRect(bx - 6, 14, bw + 12, 44, 2, 239, 68, 68, 220);
    fb.drawText(opts.bossTitle, fb.w / 2, 20, 2, [254, 202, 202], { align: 'center', outline: true });
    fb.fillRect(bx, 40, bw, 11, 30, 20, 32, 255);
    fb.fillRect(bx + 1, 41, Math.round((bw - 2) * opts.bossHpPct), 9, 220, 38, 38, 255);
  }

  // Bottom-left compact Player HP/MP bars
  fb.fillRect(16, fb.h - 68, 240, 52, 11, 15, 28, 220);
  fb.strokeRect(16, fb.h - 68, 240, 52, 2, 71, 85, 105, 220);
  fb.drawText('HP', 26, fb.h - 59, 2, [248, 113, 113], { outline: true });
  fb.fillRect(60, fb.h - 58, 182, 12, 30, 41, 59, 255);
  fb.fillRect(61, fb.h - 57, Math.round(180 * opts.hpPct), 10, 34, 197, 94, 255);
  fb.drawText('MP', 26, fb.h - 36, 2, [96, 165, 250], { outline: true });
  fb.fillRect(60, fb.h - 35, 182, 12, 30, 41, 59, 255);
  fb.fillRect(61, fb.h - 34, Math.round(180 * opts.mpPct), 10, 59, 130, 246, 255);
}

function generateTrailerMp4() {
  const W = 1280;
  const H = 720;
  const FPS = 30;
  const DURATION = 28.0;
  const FRAMES = Math.round(FPS * DURATION); // 840 frames
  const fb = new FrameBuffer(W, H);

  const wavPath = '/tmp/trailer_audio.wav';
  generateTrailerAudioWav(DURATION, wavPath);

  const outMp4 = path.resolve(process.cwd(), 'realm-of-the-abyss-trailer.mp4');
  const ff = spawnSync(
    'ffmpeg',
    ['-version'],
    { stdio: 'pipe' }
  );
  if (ff.status !== 0) throw new Error('ffmpeg unavailable');

  // Stream raw frames directly to ffmpeg stdin so we don't allocate gigabytes on /tmp!
  const proc = spawn(
    'ffmpeg',
    [
      '-y',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      `${W}x${H}`,
      '-framerate',
      `${FPS}`,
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
      '20',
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

  let stderrLog = '';
  proc.stderr?.on('data', (d: Buffer) => {
    stderrLog += d.toString();
  });

  // Precompute real Landmark & Ship coordinates in realmMap for Scene 2
  const beachShip = realmMap.fortresses.find((f) => f.zone === 'BEACH') ?? realmMap.fortresses[0];
  const highlandsKeep = realmMap.fortresses.find((f) => f.zone === 'HIGHLANDS') ?? beachShip;

  const bossArenaX = 55.5 * TILE_SIZE;
  const bossArenaY = 29.5 * TILE_SIZE;
  const nexusCenter = (nexusMap.size * TILE_SIZE) / 2;
  const houseCenter = (houseMap.size * TILE_SIZE) / 2;

  const raidParty = [
    { prefix: 'admin_krozeey_archer', name: 'KROZEEY', tag: '[ADMIN]', tagCol: [250, 204, 21] as [number, number, number], aura: [250, 204, 21] as [number, number, number], pet: 'pet_celestial_seraph', r: 170, speed: 0.75, phase: 0.0, projCol: [45, 212, 191] as [number, number, number] },
    { prefix: 'wizard', name: 'ARCHMAGE', tag: '[PRESTIGE]', tagCol: [251, 146, 60] as [number, number, number], aura: [168, 85, 247] as [number, number, number], pet: 'pet_astral_phoenix', r: 195, speed: 0.75, phase: 1.05, projCol: [192, 132, 252] as [number, number, number] },
    { prefix: 'knight', name: 'PALADIN', tag: '[PRESTIGE]', tagCol: [251, 191, 36] as [number, number, number], aura: [251, 191, 36] as [number, number, number], pet: 'pet_abyssal_dragon', r: 125, speed: 0.75, phase: 2.1, projCol: [250, 204, 21] as [number, number, number] },
    { prefix: 'priest', name: 'HIEROPHANT', tag: '[MOD]', tagCol: [74, 222, 128] as [number, number, number], aura: [254, 240, 138] as [number, number, number], pet: 'pet_celestial_seraph', r: 185, speed: 0.75, phase: 3.15, projCol: [253, 224, 71] as [number, number, number] },
    { prefix: 'rogue', name: 'SHADOWBLADE', tag: '[VIP]', tagCol: [244, 63, 94] as [number, number, number], aura: [244, 63, 94] as [number, number, number], pet: 'pet_shadow_panther', r: 145, speed: 0.75, phase: 4.2, projCol: [251, 113, 133] as [number, number, number] },
    { prefix: 'necromancer', name: 'LICH LORD', tag: '[PRESTIGE]', tagCol: [52, 211, 153] as [number, number, number], aura: [52, 211, 153] as [number, number, number], pet: 'pet_abyssal_dragon', r: 205, speed: 0.75, phase: 5.25, projCol: [52, 211, 153] as [number, number, number] },
  ];

  const writeFrameSync = async (buf: Uint8Array) => {
    if (!proc.stdin.write(buf)) {
      await new Promise<void>((resolve) => proc.stdin.once('drain', resolve));
    }
  };

  return (async () => {
    for (let f = 0; f < FRAMES; f++) {
      const t = f / FPS;

      // -----------------------------------------------------------------
      // SCENE 1 (0.0 - 4.5s): ABYSSAL HAVEN + PORTALS + TITLE INTRO
      // -----------------------------------------------------------------
      if (t < 4.5) {
        const localT = t;
        const panY = nexusCenter + 110 - localT * 38;
        drawWorldSlice(fb, nexusMap, nexusCenter, panY, 2.5, t);

        // Haven Portals
        const pAnim = Math.floor(t * 2.5) % 2 === 0 ? '0' : '1';
        fb.fillRadialGlow(W / 2, H / 2 - 42, 120, 56, 189, 248, 85);
        fb.drawSprite(`prop_portal_${pAnim}`, W / 2, H / 2 - 42, 5);
        fb.drawText('REALM PORTAL (28 IN WORLD)', W / 2, H / 2 - 98, 2, [125, 211, 252], { align: 'center', outline: true });

        fb.drawSprite(`prop_portal_professions_${pAnim}`, W / 2 - 260, H / 2 + 25, 4);
        fb.drawText('PROFESSIONS HALL', W / 2 - 260, H / 2 - 24, 2, [250, 204, 21], { align: 'center', outline: true });

        fb.drawSprite(`prop_portal_housing_${pAnim}`, W / 2 + 260, H / 2 + 25, 4);
        fb.drawText('PERSONAL HOUSING', W / 2 + 260, H / 2 - 24, 2, [110, 231, 183], { align: 'center', outline: true });

        // Test Characters & Prestige Heroes widely spaced across Haven courtyard
        for (let i = 0; i < 4; i++) {
          const h = raidParty[i];
          const hx = 220 + i * 280 + Math.sin(t * 1.4 + i) * 14;
          const hy = H / 2 + 135 - localT * 16 + Math.cos(t * 1.8 + i) * 5;
          drawHeroWithPrestigeAura(fb, {
            spritePrefix: h.prefix,
            sx: hx,
            sy: hy,
            scale: 3,
            tSec: t,
            phaseOffset: i,
            name: h.name,
            roleTag: h.tag,
            roleColor: h.tagCol,
            auraColor: h.aura,
            petSprite: h.pet,
            walk: true,
          });
        }

        drawHudChrome(fb, { zoneName: 'ABYSSAL HAVEN', hpPct: 1, mpPct: 1, online: 28 });

        // Smooth Title Banner
        const alpha = Math.round(Math.min(1, localT / 0.7) * Math.min(1, Math.max(0, (4.5 - localT) / 0.5)) * 255);
        fb.fillRect(W / 2 - 360, 74, 720, 108, 10, 13, 24, Math.round(alpha * 0.85));
        fb.strokeRect(W / 2 - 360, 74, 720, 108, 3, 245, 158, 11, alpha);
        fb.drawText('REALM OF THE ABYSS', W / 2, 94, 5, [253, 224, 71], { align: 'center', outline: true, alpha });
        fb.drawText('FREE BROWSER CO-OP BULLET-HELL MMO', W / 2, 146, 2, [226, 232, 240], { align: 'center', outline: true, alpha });
      }
      // -----------------------------------------------------------------
      // SCENE 2 (4.5 - 9.5s): 9 SEAMLESS BIOMES, PIRATE SHIPS & STRONGHOLDS
      // -----------------------------------------------------------------
      else if (t < 9.5) {
        const localT = t - 4.5;
        const onKeep = localT >= 2.5;
        const targetF = onKeep ? highlandsKeep : beachShip;
        const fx = (targetF.cx + 0.5) * TILE_SIZE;
        const fy = (targetF.cy + 0.5) * TILE_SIZE;
        drawWorldSlice(fb, realmMap, fx + Math.sin(localT * 0.9) * 30, fy + Math.cos(localT * 0.7) * 16, 2.5, t);

        // Stronghold chest & elite defenders
        fb.drawSprite('prop_chest_t5', W / 2, H / 2 - 35, 3.5);
        if (!onKeep) {
          fb.drawSprite('enemy_pirate', W / 2 - 90, H / 2 - 15, 3.5);
          fb.drawSprite('enemy_crab', W / 2 + 95, H / 2 - 10, 3.5);
          fb.drawText('GUARDED BEACH GALLEON', W / 2, H / 2 - 92, 2, [103, 232, 249], { align: 'center', outline: true });
        } else {
          fb.drawSprite('enemy_minotaur', W / 2 - 95, H / 2 - 20, 4);
          fb.drawSprite('enemy_ent', W / 2 + 95, H / 2 - 20, 4);
          fb.drawText('HIGHLAND STRONGHOLD & CHEST', W / 2, H / 2 - 96, 2, [134, 239, 172], { align: 'center', outline: true });
        }

        // Squad charging in with wide clean spacing
        for (let i = 0; i < 3; i++) {
          const h = raidParty[i];
          const hx = W / 2 - 220 + i * 220;
          const hy = H / 2 + 125 - (localT % 2.5) * 20;
          drawHeroWithPrestigeAura(fb, {
            spritePrefix: h.prefix,
            sx: hx,
            sy: hy,
            scale: 3,
            tSec: t,
            phaseOffset: i,
            name: h.name,
            roleTag: h.tag,
            roleColor: h.tagCol,
            auraColor: h.aura,
            walk: true,
          });
          // Hero projectile volleys flying upward
          for (let b = 0; b < 3; b++) {
            const by = hy - 28 - ((localT * 260 + b * 48) % 140);
            fb.fillCircle(hx + (b - 1) * 14, by, 5, h.projCol[0], h.projCol[1], h.projCol[2], 235);
          }
        }

        drawHudChrome(fb, {
          zoneName: onKeep ? 'HIGHLANDS · STRONGHOLD' : 'BEACH · BLACKTIDE GALLEON',
          hpPct: 0.92,
          mpPct: 0.84,
          online: 28,
        });

        fb.fillRect(W / 2 - 350, H - 84, 700, 52, 10, 14, 26, 225);
        fb.strokeRect(W / 2 - 350, H - 84, 700, 52, 2, 56, 189, 248, 220);
        fb.drawText('9 BIOMES  SHIPS, CAVERNS, STRONGHOLDS & DUNGEONS', W / 2, H - 64, 2, [224, 242, 254], {
          align: 'center',
          outline: true,
        });
      }
      // -----------------------------------------------------------------
      // SCENE 3 (9.5 - 20.5s): ALL 3 HOURLY WORLD BOSS FIGHTS & PRESTIGE CLASSES
      // -----------------------------------------------------------------
      else if (t < 20.5) {
        const localT = t - 9.5; // 0..11.0s
        const wbStage = localT < 3.67 ? 0 : localT < 7.34 ? 1 : 2;
        const stageT = wbStage === 0 ? localT : wbStage === 1 ? localT - 3.67 : localT - 7.34;
        const stageDur = 3.67;

        const wbCfg =
          wbStage === 0
            ? {
                map: krakenMap,
                zoneName: 'SUNKEN ARENA · KRAKEN',
                bossTitle: 'WORLD BOSS 1/3 · ABYSSAL KRAKEN',
                bossSprite: 'enemy_mini_octopus',
                addSprite: null as string | null,
                glow: [34, 211, 238] as [number, number, number],
                ring: [56, 189, 248] as [number, number, number],
                projA: [34, 211, 238] as [number, number, number],
                projB: [232, 121, 249] as [number, number, number],
                arms: 10,
                bannerBorder: [34, 211, 238] as [number, number, number],
              }
            : wbStage === 1
            ? {
                map: golemMap,
                zoneName: 'IRON COLOSSEUM · GOLEM',
                bossTitle: 'WORLD BOSS 2/3 · IRON TITAN GOLEM',
                bossSprite: 'enemy_forge_colossus',
                addSprite: 'enemy_forge_golem',
                glow: [245, 158, 11] as [number, number, number],
                ring: [251, 146, 60] as [number, number, number],
                projA: [251, 146, 60] as [number, number, number],
                projB: [239, 68, 68] as [number, number, number],
                arms: 12,
                bannerBorder: [245, 158, 11] as [number, number, number],
              }
            : {
                map: spiderMap,
                zoneName: 'SPIDER LAIR · ARACHNA',
                bossTitle: 'WORLD BOSS 3/3 · BROOD QUEEN ARACHNA',
                bossSprite: 'enemy_lair_broodmother',
                addSprite: 'enemy_lair_spider',
                glow: [52, 211, 153] as [number, number, number],
                ring: [168, 85, 247] as [number, number, number],
                projA: [74, 222, 128] as [number, number, number],
                projB: [192, 132, 252] as [number, number, number],
                arms: 12,
                bannerBorder: [52, 211, 153] as [number, number, number],
              };

        drawWorldSlice(fb, wbCfg.map, bossArenaX, bossArenaY, 2.6, t);

        const bx = W / 2;
        const by = H / 2 - 30;
        fb.strokeRing(bx, by, 215, 3, wbCfg.ring[0], wbCfg.ring[1], wbCfg.ring[2], 125);
        fb.fillRadialGlow(bx, by, 108, wbCfg.glow[0], wbCfg.glow[1], wbCfg.glow[2], 95);

        // Arena thematic decorations / minions per World Boss
        if (wbStage === 0) {
          // Kraken splash ripples & submerged whirlpool ring
          const rippleR = 65 + ((stageT * 58) % 120);
          fb.strokeRing(bx, by, rippleR, 2, 103, 232, 249, Math.round(180 * (1 - (rippleR - 65) / 120)));
        } else if (wbStage === 1 && wbCfg.addSprite) {
          fb.drawSprite('prop_hell_brazier', bx - 310, by + 55, 3.5);
          fb.drawSprite('prop_hell_brazier', bx + 310, by + 55, 3.5);
          fb.drawSprite(wbCfg.addSprite, bx - 255, by - 90, 3.5);
          fb.drawSprite(wbCfg.addSprite, bx + 255, by - 90, 3.5);
          fb.drawText('FORGE SENTINEL', bx - 255, by - 128, 1, [253, 224, 71], { align: 'center', outline: true });
          fb.drawText('BASTION GUARD', bx + 255, by - 128, 1, [253, 224, 71], { align: 'center', outline: true });
        } else if (wbStage === 2 && wbCfg.addSprite) {
          fb.drawSprite('prop_webbed_egg', bx - 310, by - 55, 3);
          fb.drawSprite('prop_webbed_egg', bx + 310, by + 48, 3);
          fb.drawSprite(wbCfg.addSprite, bx - 245, by - 88, 3.5);
          fb.drawSprite(wbCfg.addSprite, bx + 245, by - 88, 3.5);
          fb.drawText('SPIDERLING', bx - 245, by - 126, 1, [134, 239, 172], { align: 'center', outline: true });
          fb.drawText('SPIDERLING', bx + 245, by - 126, 1, [134, 239, 172], { align: 'center', outline: true });
        }

        // Active World Boss in center
        const bossHover = Math.sin(t * 2.5) * 6;
        fb.drawSprite(wbCfg.bossSprite, bx, by + bossHover, 5.5);

        // Bullet-hell spiraling World Boss patterns
        for (let arm = 0; arm < wbCfg.arms; arm++) {
          for (let ring = 0; ring < 3; ring++) {
            const dist = ((localT * 148 + ring * 95) % 270) + 28;
            const ang = (arm * Math.PI * 2) / wbCfg.arms + localT * (ring % 2 === 0 ? 1.15 : -0.85);
            const px = bx + Math.cos(ang) * dist;
            const py = by + Math.sin(ang) * dist * 0.72;
            const c = ring === 1 ? wbCfg.projB : wbCfg.projA;
            fb.fillCircle(px, py, 7, c[0], c[1], c[2], 210);
            fb.fillCircle(px, py, 3.5, 255, 255, 255, 240);
          }
        }

        // All 6 Prestige Classes circling and bursting the active World Boss!
        for (let i = 0; i < raidParty.length; i++) {
          const h = raidParty[i];
          const ang = h.phase + localT * h.speed;
          const hx = bx + Math.cos(ang) * h.r * 1.45;
          const hy = by + Math.sin(ang) * h.r * 0.85;
          drawHeroWithPrestigeAura(fb, {
            spritePrefix: h.prefix,
            sx: hx,
            sy: hy,
            scale: 3,
            tSec: t,
            phaseOffset: i,
            name: h.name,
            roleTag: h.tag,
            roleColor: h.tagCol,
            auraColor: h.aura,
            petSprite: h.pet,
            walk: true,
            flipX: hx > bx,
          });

          for (let s = 0; s < 3; s++) {
            const prog = (localT * 2.4 + i * 0.21 + s * 0.33) % 1;
            const px = hx + (bx - hx) * prog;
            const py = hy + (by - hy) * prog;
            fb.fillCircle(px, py, 5.5, h.projCol[0], h.projCol[1], h.projCol[2], 235);
          }
        }

        // Floating damage numbers popping smoothly near boss
        for (let d = 0; d < 4; d++) {
          const prog = (localT * 1.35 + d * 0.25) % 1;
          const dx = bx - 55 + d * 36;
          const dy = by - 55 - prog * 36;
          const dmgText = d === 1 ? '-1280!' : d === 2 ? '+240' : '-740';
          const dmgCol: [number, number, number] =
            d === 1 ? [253, 224, 71] : d === 2 ? [74, 222, 128] : [248, 113, 113];
          fb.drawText(dmgText, dx, dy, 2, dmgCol, { align: 'center', outline: true, alpha: Math.round((1 - prog) * 255) });
        }

        // World Boss Chest & Soulbound Loot drop near climax of fight 3
        if (wbStage === 2 && stageT > 1.8) {
          fb.drawSprite('prop_boss_chest', bx, by + 58, 3);
          fb.drawSprite('bag_crimson', bx - 46, by + 62, 2.5);
          fb.drawSprite('bag_gold', bx + 46, by + 62, 2.5);
          fb.drawText('WORLD BOSS LOOT!', bx, by + 88, 2, [253, 224, 71], { align: 'center', outline: true });
        }

        // Left World Boss Squad Unit Frames
        fb.fillRect(16, 74, 215, 206, 11, 15, 28, 215);
        fb.strokeRect(16, 74, 215, 206, 2, wbCfg.bannerBorder[0], wbCfg.bannerBorder[1], wbCfg.bannerBorder[2], 195);
        fb.drawText('WORLD SQUAD (6/40)', 24, 84, 2, [224, 242, 254], { outline: true });
        for (let i = 0; i < raidParty.length; i++) {
          const ry = 108 + i * 28;
          fb.drawText(raidParty[i].name.slice(0, 14), 26, ry, 1, [241, 245, 249], { outline: true });
          fb.fillRect(26, ry + 11, 192, 6, 30, 41, 59, 255);
          fb.fillRect(27, ry + 12, 165 - i * 8, 4, 34, 197, 94, 255);
        }

        const bossHpPct = Math.max(0.08, 1 - (stageT / stageDur) * 0.9);
        drawHudChrome(fb, {
          zoneName: wbCfg.zoneName,
          hpPct: 0.78 + 0.12 * Math.sin(t * 3),
          mpPct: 0.65 + 0.15 * Math.cos(t * 2),
          online: 28,
          bossTitle: wbCfg.bossTitle,
          bossHpPct,
        });

        fb.fillRect(W / 2 - 340, H - 78, 680, 50, 10, 14, 26, 225);
        fb.strokeRect(W / 2 - 340, H - 78, 680, 50, 2, wbCfg.bannerBorder[0], wbCfg.bannerBorder[1], wbCfg.bannerBorder[2], 225);
        fb.drawText('3 HOURLY WORLD BOSSES · ALL 6 PRESTIGE CLASSES', W / 2, H - 60, 2, [254, 249, 195], {
          align: 'center',
          outline: true,
        });
      }
      // -----------------------------------------------------------------
      // SCENE 4 (20.5 - 25.0s): COZY HOUSING, PETS, PROFESSIONS & TROPHIES
      // -----------------------------------------------------------------
      else if (t < 25.0) {
        const localT = t - 20.5;
        drawWorldSlice(fb, houseMap, houseCenter + Math.sin(localT * 0.6) * 24, houseCenter, 2.8, t);

        // Cozy Tier 5 Personal Manor & Hero strolling inside + Pets + Crafting Stations
        fb.drawSprite('prop_chest_t5', W / 2 - 220, H / 2 - 55, 3.5);
        fb.drawSprite('prop_brazier_lit', W / 2 - 300, H / 2 - 110, 3.5);
        fb.drawSprite('prop_brazier_lit', W / 2 - 40, H / 2 - 110, 3.5);

        const heroWalkX = W / 2 - 165 + Math.sin(localT * 1.1) * 55;
        drawHeroWithPrestigeAura(fb, {
          spritePrefix: 'admin_krozeey_archer',
          sx: heroWalkX,
          sy: H / 2 + 18,
          scale: 3.5,
          tSec: t,
          phaseOffset: 0,
          name: 'KROZEEY',
          roleTag: 'TIER 5 MANOR',
          roleColor: [110, 231, 183],
          auraColor: [250, 204, 21],
          petSprite: 'pet_celestial_seraph',
          walk: true,
          flipX: Math.cos(localT * 1.1) < 0,
        });

        // Animated Showcase panel: Crafted Mythic gear + Pet Companions + All 3 World Boss Stamps
        fb.fillRect(W / 2 + 40, H / 2 - 135, 380, 235, 12, 17, 30, 232);
        fb.strokeRect(W / 2 + 40, H / 2 - 135, 380, 235, 2, 16, 185, 129, 225);
        fb.drawText('CRAFTING · PETS · HOUSING', W / 2 + 230, H / 2 - 114, 2, [110, 231, 183], {
          align: 'center',
          outline: true,
        });
        const bob1 = Math.sin(localT * 3) * 4;
        const bob2 = Math.cos(localT * 3) * 4;
        fb.drawSprite('item_staff_g', W / 2 + 100, H / 2 - 44 + bob1, 3.5);
        fb.drawSprite('item_spell_g', W / 2 + 180, H / 2 - 44 - bob1, 3.5);
        fb.drawSprite('pet_abyssal_dragon', W / 2 + 265, H / 2 - 44 + bob2, 3);
        fb.drawSprite('pet_astral_phoenix', W / 2 + 345, H / 2 - 44 - bob2, 3);
        fb.drawText('WORLD BOSS TROPHIES', W / 2 + 230, H / 2 + 14, 2, [103, 232, 249], {
          align: 'center',
          outline: true,
        });
        fb.drawSprite('stamp_boss_kraken', W / 2 + 145, H / 2 + 60 + bob1 * 0.5, 3.2);
        fb.drawSprite('stamp_boss_golem', W / 2 + 230, H / 2 + 60 - bob1 * 0.5, 3.2);
        fb.drawSprite('stamp_boss_spider', W / 2 + 315, H / 2 + 60 + bob1 * 0.5, 3.2);

        drawHudChrome(fb, { zoneName: 'PERSONAL HOUSING · TIER 5', hpPct: 1, mpPct: 1, online: 28 });

        fb.fillRect(W / 2 - 350, H - 78, 700, 50, 10, 14, 26, 225);
        fb.strokeRect(W / 2 - 350, H - 78, 700, 50, 2, 52, 211, 153, 220);
        fb.drawText('HOUSING · PROFESSIONS · PETS · HOURLY WORLD BOSSES', W / 2, H - 60, 2, [209, 250, 229], {
          align: 'center',
          outline: true,
        });
      }
      // -----------------------------------------------------------------
      // SCENE 5 (25.0 - 28.0s): EPIC OUTRO CALL TO ACTION
      // -----------------------------------------------------------------
      else {
        const localT = t - 25.0;
        fb.clear(10, 12, 24);
        drawWorldSlice(fb, golemMap, bossArenaX, bossArenaY, 2.2, t);
        fb.fillRect(0, 0, W, H, 8, 10, 20, 185);

        fb.fillRadialGlow(W / 2, 270, 240, 139, 92, 246, 85);
        for (let i = 0; i < raidParty.length; i++) {
          const h = raidParty[i];
          const hx = W / 2 - 350 + i * 140;
          const hy = 455 + Math.sin(t * 2 + i) * 5;
          drawHeroWithPrestigeAura(fb, {
            spritePrefix: h.prefix,
            sx: hx,
            sy: hy,
            scale: 4,
            tSec: t,
            phaseOffset: i,
            name: h.name,
            auraColor: h.aura,
            walk: true,
            flipX: i >= 3,
          });
        }

        fb.fillRect(W / 2 - 420, 118, 840, 172, 11, 15, 28, 235);
        fb.strokeRect(W / 2 - 420, 118, 840, 172, 4, 245, 158, 11, 245);
        fb.drawText('REALM OF THE ABYSS', W / 2, 152, 6, [253, 224, 71], { align: 'center', outline: true });
        fb.drawText('PLAY FREE IN YOUR BROWSER ON ITCH.IO', W / 2, 224, 2, [226, 232, 240], { align: 'center', outline: true });

        if (localT > 1.7) {
          const fadeOut = Math.round(((localT - 1.7) / 1.3) * 255);
          fb.fillRect(0, 0, W, H, 5, 7, 14, Math.min(255, fadeOut));
        }
      }

      await writeFrameSync(fb.data);
    }

    proc.stdin.end();
    const exitCode = await new Promise<number>((resolve) => proc.on('close', resolve));
    if (exitCode !== 0) {
      throw new Error(`ffmpeg trailer encode failed (${exitCode}): ${stderrLog}`);
    }
    const st = fs.statSync(outMp4);
    console.log(`Generated ${outMp4} (${(st.size / (1024 * 1024)).toFixed(2)} MB)`);
  })();
}

async function main() {
  generateCoverGif();
  await generateTrailerMp4();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
