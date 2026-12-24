import * as THREE from 'three';

export interface PBRMapSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export interface SheruTextureBundle {
  contactShadow: THREE.CanvasTexture;
  glowHalo: THREE.CanvasTexture;
  floorPool: THREE.CanvasTexture;
}

function makeColorTex(canvas: HTMLCanvasElement, rx = 1, ry = 1, aniso = 4): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

function makeLinearTex(canvas: HTMLCanvasElement, rx = 1, ry = 1, aniso = 4): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = aniso;
  return t;
}

function heightToNormalCanvas(srcCanvas: HTMLCanvasElement, strength = 2.6): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const nc = document.createElement('canvas');
  nc.width = w;
  nc.height = h;
  const nCtx = nc.getContext('2d')!;
  const out = nCtx.createImageData(w, h);
  const dst = out.data;

  const lum = (x: number, y: number) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    const i = (cy * w + cx) * 4;
    return (src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11) / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (lum(x + 1, y) - lum(x - 1, y)) * strength;
      const dy = (lum(x, y + 1) - lum(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1.0);
      const i = (y * w + x) * 4;
      dst[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      dst[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      dst[i + 2] = ((1.0 / len) * 0.5 + 0.5) * 255;
      dst[i + 3] = 255;
    }
  }
  nCtx.putImageData(out, 0, 0);
  return nc;
}

/**
 * Lightweight shared sprite textures: zero dead 1024px procedural fur/suit generation
 * so mobile devices boot instantly and use a fraction of GPU memory.
 */
export function createSheruTextures(): SheruTextureBundle {
  // 1. Soft grounded contact shadow beneath Sheru Bhai's feet
  const csc = document.createElement('canvas');
  csc.width = 128;
  csc.height = 128;
  const csctx = csc.getContext('2d')!;
  const cg = csctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  cg.addColorStop(0, 'rgba(0,0,0,0.74)');
  cg.addColorStop(0.55, 'rgba(0,0,0,0.32)');
  cg.addColorStop(1, 'rgba(0,0,0,0)');
  csctx.fillStyle = cg;
  csctx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csc);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 2. Soft volumetric bloom halo sprite (replaces expensive post-processing bloom!)
  const hc = document.createElement('canvas');
  hc.width = 128;
  hc.height = 128;
  const hctx = hc.getContext('2d')!;
  const hg = hctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  hg.addColorStop(0, 'rgba(255,255,255,0.95)');
  hg.addColorStop(0.22, 'rgba(255,235,190,0.48)');
  hg.addColorStop(0.55, 'rgba(255,200,120,0.12)');
  hg.addColorStop(1, 'rgba(255,180,90,0)');
  hctx.fillStyle = hg;
  hctx.fillRect(0, 0, 128, 128);
  const glowHalo = new THREE.CanvasTexture(hc);
  glowHalo.colorSpace = THREE.SRGBColorSpace;

  // 3. Soft additive floor light pool beneath chandeliers & mission relics
  const pc = document.createElement('canvas');
  pc.width = 128;
  pc.height = 128;
  const pctx = pc.getContext('2d')!;
  const pg = pctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  pg.addColorStop(0, 'rgba(255,255,255,0.52)');
  pg.addColorStop(0.42, 'rgba(255,255,255,0.18)');
  pg.addColorStop(0.75, 'rgba(255,255,255,0.04)');
  pg.addColorStop(1, 'rgba(255,255,255,0)');
  pctx.fillStyle = pg;
  pctx.fillRect(0, 0, 128, 128);
  const floorPool = new THREE.CanvasTexture(pc);
  floorPool.colorSpace = THREE.SRGBColorSpace;

  return { contactShadow, glowHalo, floorPool };
}

export function makeMarbleMaps(aniso: number, compact = false): PBRMapSet {
  const size = compact ? 512 : 1024;
  const scale = size / 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ece4d6';
  ctx.fillRect(0, 0, size, size);

  const cloudCount = compact ? 240 : 520;
  for (let i = 0; i < cloudCount; i++) {
    ctx.fillStyle = `rgba(202, 191, 174, ${Math.random() * 0.14})`;
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, (12 + Math.random() * 44) * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < (compact ? 36 : 52); i++) {
    ctx.strokeStyle =
      i % 3 === 0 ? 'rgba(196, 152, 48, 0.36)' : 'rgba(72, 66, 58, 0.24)';
    ctx.lineWidth = (0.9 + Math.random() * 3.4) * scale;
    ctx.beginPath();
    let x = Math.random() * size;
    let y = Math.random() * size;
    ctx.moveTo(x, y);
    for (let s = 0; s < 9; s++) {
      x += (Math.random() - 0.3) * 140 * scale;
      y += (Math.random() - 0.3) * 140 * scale;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const step = size / 4;
  ctx.strokeStyle = '#685d50';
  ctx.lineWidth = Math.max(2, 5 * scale);
  for (let g = 0; g <= size; g += step) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(size, g);
    ctx.stroke();
  }
  ctx.fillStyle = '#c89a2f';
  const diamond = 10 * scale;
  for (let gy = 0; gy <= size; gy += step) {
    for (let gx = 0; gx <= size; gx += step) {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-diamond, -diamond, diamond * 2, diamond * 2);
      ctx.restore();
    }
  }

  const rSize = compact ? 256 : 512;
  const rStep = rSize / 4;
  const rc = document.createElement('canvas');
  rc.width = rSize;
  rc.height = rSize;
  const rctx = rc.getContext('2d')!;
  rctx.fillStyle = '#383838';
  rctx.fillRect(0, 0, rSize, rSize);
  rctx.strokeStyle = '#dcdcdc';
  rctx.lineWidth = compact ? 2 : 4;
  for (let g = 0; g <= rSize; g += rStep) {
    rctx.beginPath();
    rctx.moveTo(g, 0);
    rctx.lineTo(g, rSize);
    rctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, g);
    rctx.lineTo(rSize, g);
    rctx.stroke();
  }

  return {
    map: makeColorTex(c, 25, 25, aniso),
    normalMap: makeLinearTex(heightToNormalCanvas(c, compact ? 2.2 : 2.8), 25, 25, aniso),
    roughnessMap: makeLinearTex(rc, 25, 25, aniso),
  };
}

export function makeWallMaps(aniso: number, compact = false): PBRMapSet {
  const size = compact ? 512 : 1024;
  const s = size / 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2b2017';
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 32 * s) {
    ctx.fillStyle = (Math.round(x / (32 * s)) % 2 === 0) ? 'rgba(255, 224, 145, 0.065)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, 0, 16 * s, 580 * s);
  }
  ctx.strokeStyle = 'rgba(218, 174, 68, 0.12)';
  ctx.lineWidth = Math.max(1, 2 * s);
  for (let y = 64 * s; y < 560 * s; y += 128 * s) {
    for (let x = 64 * s; x < size; x += 128 * s) {
      ctx.beginPath();
      ctx.moveTo(x, y - 42 * s);
      ctx.lineTo(x + 36 * s, y);
      ctx.lineTo(x, y + 42 * s);
      ctx.lineTo(x - 36 * s, y);
      ctx.closePath();
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#1b130d';
  ctx.fillRect(48 * s, 616 * s, 424 * s, 344 * s);
  ctx.fillRect(552 * s, 616 * s, 424 * s, 344 * s);
  ctx.strokeStyle = '#d4a332';
  ctx.lineWidth = Math.max(2, 10 * s);
  ctx.strokeRect(48 * s, 616 * s, 424 * s, 344 * s);
  ctx.strokeRect(552 * s, 616 * s, 424 * s, 344 * s);
  ctx.strokeStyle = '#996f18';
  ctx.lineWidth = Math.max(1, 4 * s);
  ctx.strokeRect(72 * s, 640 * s, 376 * s, 296 * s);
  ctx.strokeRect(576 * s, 640 * s, 376 * s, 296 * s);

  ctx.fillStyle = '#cfa034';
  ctx.fillRect(0, 566 * s, size, 22 * s);
  ctx.fillRect(0, 0, size, 30 * s);

  return {
    map: makeColorTex(c, 1, 1, aniso),
    normalMap: makeLinearTex(heightToNormalCanvas(c, compact ? 2.6 : 3.4), 1, 1, aniso),
  };
}

export function makeCarpetMaps(aniso: number, compact = false): PBRMapSet {
  const w = compact ? 256 : 512;
  const h = compact ? 512 : 1024;
  const s = w / 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#620a10';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#d4a332';
  ctx.lineWidth = 18 * s;
  ctx.strokeRect(18 * s, 18 * s, 476 * s, 988 * s);
  ctx.strokeStyle = '#1b1122';
  ctx.lineWidth = 28 * s;
  ctx.strokeRect(42 * s, 42 * s, 428 * s, 940 * s);
  ctx.strokeStyle = '#e5be54';
  ctx.lineWidth = 6 * s;
  ctx.strokeRect(62 * s, 62 * s, 388 * s, 900 * s);

  for (let y = 140; y <= 880; y += 185) {
    const yy = y * s;
    ctx.fillStyle = '#240b12';
    ctx.beginPath();
    ctx.moveTo(256 * s, yy - 72 * s);
    ctx.lineTo(342 * s, yy);
    ctx.lineTo(256 * s, yy + 72 * s);
    ctx.lineTo(170 * s, yy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d9a734';
    ctx.lineWidth = 4 * s;
    ctx.stroke();

    ctx.fillStyle = '#7e131b';
    ctx.beginPath();
    ctx.moveTo(256 * s, yy - 42 * s);
    ctx.lineTo(306 * s, yy);
    ctx.lineTo(256 * s, yy + 42 * s);
    ctx.lineTo(206 * s, yy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f3cb5a';
    ctx.beginPath();
    ctx.arc(256 * s, yy, 14 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let y = 0; y < h; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(0,0,0,0.14)' : 'rgba(255,220,160,0.045)';
    ctx.fillRect(0, y, w, 1);
  }

  return {
    map: makeColorTex(c, 1, 4, aniso),
    normalMap: makeLinearTex(heightToNormalCanvas(c, compact ? 2.0 : 2.5), 1, 4, aniso),
  };
}

export function makeWoodMaps(aniso: number, compact = false): PBRMapSet {
  const size = compact ? 256 : 512;
  const s = size / 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#472510';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 3) {
    const wave = Math.sin(y * 0.06 / s) * 8 * s;
    ctx.strokeStyle = `rgba(18, 8, 2, ${0.14 + Math.random() * 0.22})`;
    ctx.lineWidth = (1 + Math.random() * 2) * s;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170 * s, y + wave, 340 * s, y - wave, size, y);
    ctx.stroke();
  }
  return {
    map: makeColorTex(c, 1, 1, aniso),
    normalMap: makeLinearTex(heightToNormalCanvas(c, 2.0), 1, 1, aniso),
  };
}

export function makeArtPaintingTex(
  title: string,
  bg1: string,
  bg2: string,
  motif: 'lion' | 'crown' | 'moon' | 'crest',
  aniso: number,
  compact = false
): THREE.CanvasTexture {
  const size = compact ? 256 : 512;
  const s = size / 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, bg1);
  grad.addColorStop(1, bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < (compact ? 250 : 600); i++) {
    ctx.fillStyle = `rgba(255,245,220,${Math.random() * 0.045})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 22 * s, 5 * s);
  }

  ctx.save();
  ctx.scale(s, s);
  if (motif === 'lion') {
    ctx.fillStyle = '#d4cec2';
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(256 + Math.cos(a) * 96, 208 + Math.sin(a) * 102, 34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ede8dc';
    ctx.beginPath();
    ctx.arc(256, 208, 86, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#070709';
    ctx.fillRect(184, 182, 62, 34);
    ctx.fillRect(266, 182, 62, 34);
    ctx.fillStyle = '#ff3300';
    ctx.beginPath();
    ctx.arc(215, 199, 7, 0, Math.PI * 2);
    ctx.arc(297, 199, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d4a32c';
    ctx.fillRect(246, 188, 20, 6);
    ctx.fillStyle = '#f3eee2';
    ctx.beginPath();
    ctx.moveTo(96, 390);
    ctx.lineTo(190, 310);
    ctx.lineTo(322, 310);
    ctx.lineTo(416, 390);
    ctx.closePath();
    ctx.fill();
  } else if (motif === 'crown') {
    ctx.fillStyle = '#f5c542';
    ctx.beginPath();
    ctx.moveTo(130, 300);
    ctx.lineTo(155, 155);
    ctx.lineTo(215, 230);
    ctx.lineTo(256, 125);
    ctx.lineTo(297, 230);
    ctx.lineTo(357, 155);
    ctx.lineTo(382, 300);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(256, 250, 18, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 'moon') {
    ctx.fillStyle = '#a81212';
    ctx.beginPath();
    ctx.arc(256, 185, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0c0908';
    ctx.fillRect(0, 310, 512, 202);
    ctx.fillStyle = '#221810';
    ctx.beginPath();
    ctx.moveTo(90, 310);
    ctx.lineTo(256, 165);
    ctx.lineTo(422, 310);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#f5c542';
    ctx.lineWidth = 10;
    ctx.strokeRect(102, 110, 308, 210);
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 54px Georgia,serif';
    ctx.textAlign = 'center';
    ctx.fillText('₹500 CR', 256, 232);
  }

  ctx.fillStyle = '#f5c542';
  ctx.font = 'bold 28px Georgia,serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 442);
  ctx.restore();

  return makeColorTex(c, 1, 1, aniso);
}
