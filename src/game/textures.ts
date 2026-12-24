import * as THREE from 'three';

export interface PBRMapSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export interface SheruTextureBundle {
  furMap: THREE.CanvasTexture;
  furNorm: THREE.CanvasTexture;
  furRough: THREE.CanvasTexture;
  suitMap: THREE.CanvasTexture;
  suitNorm: THREE.CanvasTexture;
  suitRough: THREE.CanvasTexture;
  goldMap: THREE.CanvasTexture;
  goldNorm: THREE.CanvasTexture;
  noseNorm: THREE.CanvasTexture;
  irisMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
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

export function createSheruTextures(aniso: number): SheruTextureBundle {
  // 1. 1024px Micro-Strand White Lion Fur (base shadow under-coat + fine silky ivory strands)
  const fc = document.createElement('canvas');
  fc.width = 1024;
  fc.height = 1024;
  const fctx = fc.getContext('2d')!;
  fctx.fillStyle = '#c8c3b9';
  fctx.fillRect(0, 0, 1024, 1024);

  // Darker organic hair clump shadows
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const grad = fctx.createRadialGradient(x, y, 2, x, y, 16 + Math.random() * 28);
    grad.addColorStop(0, 'rgba(130, 124, 114, 0.24)');
    grad.addColorStop(1, 'rgba(130, 124, 114, 0)');
    fctx.fillStyle = grad;
    fctx.beginPath();
    fctx.arc(x, y, 42, 0, Math.PI * 2);
    fctx.fill();
  }

  // Dense directional layered hair strands
  for (let i = 0; i < 32000; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const len = 18 + Math.random() * 44;
    const curve = (Math.random() - 0.5) * 12;
    const bright = 205 + Math.floor(Math.random() * 50);
    const cool = Math.random() > 0.65 ? 2 : -4;
    fctx.strokeStyle = `rgb(${bright},${bright - 1},${Math.min(255, bright + cool)})`;
    fctx.lineWidth = 0.7 + Math.random() * 1.15;
    fctx.beginPath();
    fctx.moveTo(x, y);
    fctx.quadraticCurveTo(x + curve * 0.5, y + len * 0.5, x + curve, y + len);
    fctx.stroke();
  }

  // Crisp bright guard-hair highlights
  for (let i = 0; i < 7500; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const len = 26 + Math.random() * 38;
    fctx.strokeStyle = 'rgba(255, 255, 252, 0.92)';
    fctx.lineWidth = 0.65;
    fctx.beginPath();
    fctx.moveTo(x, y);
    fctx.lineTo(x + (Math.random() - 0.5) * 7, y + len);
    fctx.stroke();
  }

  // Roughness map for fur (tips slightly silkier than roots)
  const fr = document.createElement('canvas');
  fr.width = 512;
  fr.height = 512;
  const frctx = fr.getContext('2d')!;
  frctx.fillStyle = '#c9c9c9';
  frctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    const v = 155 + Math.floor(Math.random() * 75);
    frctx.strokeStyle = `rgb(${v},${v},${v})`;
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    frctx.beginPath();
    frctx.moveTo(x, y);
    frctx.lineTo(x + (Math.random() - 0.5) * 3, y + 18 + Math.random() * 14);
    frctx.stroke();
  }

  // 2. Tailored Ivory-White Italian Twill Wool Suit Texture
  const sc = document.createElement('canvas');
  sc.width = 1024;
  sc.height = 1024;
  const sctx = sc.getContext('2d')!;
  sctx.fillStyle = '#f2eee4';
  sctx.fillRect(0, 0, 1024, 1024);

  // Authentic diagonal twill grain
  for (let y = 0; y < 1024; y += 4) {
    for (let x = y % 8 === 0 ? 0 : 2; x < 1024; x += 4) {
      sctx.fillStyle = (x + y) % 8 === 0 ? 'rgba(176,168,154,0.38)' : 'rgba(255,255,252,0.68)';
      sctx.fillRect(x, y, 2, 3);
    }
  }
  sctx.strokeStyle = 'rgba(155, 148, 134, 0.24)';
  sctx.lineWidth = 1;
  for (let d = -1024; d < 2048; d += 6) {
    sctx.beginPath();
    sctx.moveTo(d, 0);
    sctx.lineTo(d + 1024, 1024);
    sctx.stroke();
  }
  // Subtle luxury tone-on-tone pinstripe
  sctx.strokeStyle = 'rgba(195, 184, 162, 0.35)';
  sctx.lineWidth = 1.5;
  for (let x = 0; x < 1024; x += 32) {
    sctx.beginPath();
    sctx.moveTo(x, 0);
    sctx.lineTo(x, 1024);
    sctx.stroke();
  }

  // Suit Roughness variation (matte wool vs faint sheen pinstripe)
  const sr = document.createElement('canvas');
  sr.width = 512;
  sr.height = 512;
  const srctx = sr.getContext('2d')!;
  srctx.fillStyle = '#a8a8a8';
  srctx.fillRect(0, 0, 512, 512);
  srctx.fillStyle = '#7c7c7c';
  for (let x = 0; x < 512; x += 16) srctx.fillRect(x, 0, 2, 512);

  // 3. Brushed 24K Cuban Gold
  const gc = document.createElement('canvas');
  gc.width = 512;
  gc.height = 512;
  const gctx = gc.getContext('2d')!;
  gctx.fillStyle = '#f5c242';
  gctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) {
    gctx.strokeStyle = i % 2 === 0 ? 'rgba(255,244,185,0.38)' : 'rgba(155,105,12,0.34)';
    gctx.lineWidth = 1;
    const y = Math.random() * 512;
    gctx.beginPath();
    gctx.moveTo(0, y);
    gctx.lineTo(512, y + (Math.random() - 0.5) * 14);
    gctx.stroke();
  }

  // 4. Wet Leather Nose Micro-Pebble Texture (for realistic lion rhinarium)
  const nc = document.createElement('canvas');
  nc.width = 256;
  nc.height = 256;
  const nctx = nc.getContext('2d')!;
  nctx.fillStyle = '#303030';
  nctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const b = 45 + Math.floor(Math.random() * 140);
    nctx.fillStyle = `rgb(${b},${b},${b})`;
    nctx.beginPath();
    nctx.arc(Math.random() * 256, Math.random() * 256, 1.2 + Math.random() * 2.2, 0, Math.PI * 2);
    nctx.fill();
  }

  // 5. Predator Amber-Crimson Slit-Pupil Iris Texture
  const ic = document.createElement('canvas');
  ic.width = 256;
  ic.height = 256;
  const ictx = ic.getContext('2d')!;
  const ig = ictx.createRadialGradient(128, 128, 12, 128, 128, 124);
  ig.addColorStop(0, '#ffae19');
  ig.addColorStop(0.35, '#ff4500');
  ig.addColorStop(0.76, '#b01208');
  ig.addColorStop(1, '#1a0202');
  ictx.fillStyle = ig;
  ictx.fillRect(0, 0, 256, 256);
  // Radial iris striations
  for (let i = 0; i < 84; i++) {
    const a = (i / 84) * Math.PI * 2;
    ictx.strokeStyle = i % 2 === 0 ? 'rgba(255, 224, 102, 0.55)' : 'rgba(60, 0, 0, 0.45)';
    ictx.lineWidth = 2;
    ictx.beginPath();
    ictx.moveTo(128 + Math.cos(a) * 28, 128 + Math.sin(a) * 28);
    ictx.lineTo(128 + Math.cos(a) * 116, 128 + Math.sin(a) * 116);
    ictx.stroke();
  }
  // Sharp feline vertical slit pupil
  ictx.fillStyle = '#050101';
  ictx.beginPath();
  ictx.ellipse(128, 128, 17, 68, 0, 0, Math.PI * 2);
  ictx.fill();
  // Wet cornea catchlight
  ictx.fillStyle = 'rgba(255,255,255,0.92)';
  ictx.beginPath();
  ictx.ellipse(98, 92, 16, 10, -0.5, 0, Math.PI * 2);
  ictx.fill();

  // 6. Soft Contact Shadow Radial Decal
  const csc = document.createElement('canvas');
  csc.width = 256;
  csc.height = 256;
  const csctx = csc.getContext('2d')!;
  const cg = csctx.createRadialGradient(128, 128, 14, 128, 128, 120);
  cg.addColorStop(0, 'rgba(0,0,0,0.68)');
  cg.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  cg.addColorStop(1, 'rgba(0,0,0,0)');
  csctx.fillStyle = cg;
  csctx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(csc);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  return {
    furMap: makeColorTex(fc, 1.4, 1.4, aniso),
    furNorm: makeLinearTex(heightToNormalCanvas(fc, 4.4), 1.4, 1.4, aniso),
    furRough: makeLinearTex(fr, 1.4, 1.4, aniso),
    suitMap: makeColorTex(sc, 3, 3, aniso),
    suitNorm: makeLinearTex(heightToNormalCanvas(sc, 2.8), 3, 3, aniso),
    suitRough: makeLinearTex(sr, 3, 3, aniso),
    goldMap: makeColorTex(gc, 2, 2, aniso),
    goldNorm: makeLinearTex(heightToNormalCanvas(gc, 2.2), 2, 2, aniso),
    noseNorm: makeLinearTex(heightToNormalCanvas(nc, 3.8), 1, 1, aniso),
    irisMap: makeColorTex(ic, 1, 1, aniso),
    contactShadow,
  };
}

export function makeMarbleMaps(aniso: number): PBRMapSet {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ece4d6';
  ctx.fillRect(0, 0, 1024, 1024);

  // Clouded mineral grain
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = `rgba(202, 191, 174, ${Math.random() * 0.14})`;
    ctx.beginPath();
    ctx.arc(Math.random() * 1024, Math.random() * 1024, 12 + Math.random() * 44, 0, Math.PI * 2);
    ctx.fill();
  }

  // Calacatta gold & charcoal marble veins
  for (let i = 0; i < 52; i++) {
    ctx.strokeStyle =
      i % 3 === 0 ? 'rgba(196, 152, 48, 0.34)' : 'rgba(72, 66, 58, 0.22)';
    ctx.lineWidth = 0.9 + Math.random() * 3.8;
    ctx.beginPath();
    let x = Math.random() * 1024;
    let y = Math.random() * 1024;
    ctx.moveTo(x, y);
    for (let s = 0; s < 10; s++) {
      x += (Math.random() - 0.3) * 140;
      y += (Math.random() - 0.3) * 140;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Crisp beveled tile grout lines + corner diamond inlays
  ctx.strokeStyle = '#685d50';
  ctx.lineWidth = 5;
  for (let g = 0; g <= 1024; g += 256) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(1024, g);
    ctx.stroke();
  }
  ctx.fillStyle = '#c89a2f';
  for (let gy = 0; gy <= 1024; gy += 256) {
    for (let gx = 0; gx <= 1024; gx += 256) {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-10, -10, 20, 20);
      ctx.restore();
    }
  }

  // Roughness map (glossy tile face, matte grout seams)
  const rc = document.createElement('canvas');
  rc.width = 512;
  rc.height = 512;
  const rctx = rc.getContext('2d')!;
  rctx.fillStyle = '#363636';
  rctx.fillRect(0, 0, 512, 512);
  rctx.strokeStyle = '#dcdcdc';
  rctx.lineWidth = 4;
  for (let g = 0; g <= 512; g += 128) {
    rctx.beginPath();
    rctx.moveTo(g, 0);
    rctx.lineTo(g, 512);
    rctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, g);
    rctx.lineTo(512, g);
    rctx.stroke();
  }

  return {
    map: makeColorTex(c, 25, 25, aniso),
    normalMap: makeLinearTex(heightToNormalCanvas(c, 2.8), 25, 25, aniso),
    roughnessMap: makeLinearTex(rc, 25, 25, aniso),
  };
}

export function makeWallMaps(aniso: number): PBRMapSet {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#241b14';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle vertical silk-damask fluted wallpaper texture
  for (let x = 0; x < 1024; x += 32) {
    ctx.fillStyle = x % 64 === 0 ? 'rgba(255, 224, 145, 0.055)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, 0, 16, 580);
  }
  // Ornate subtle floral diamond damask motif
  ctx.strokeStyle = 'rgba(218, 174, 68, 0.09)';
  ctx.lineWidth = 2;
  for (let y = 64; y < 560; y += 128) {
    for (let x = 64; x < 1024; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, y - 42);
      ctx.lineTo(x + 36, y);
      ctx.lineTo(x, y + 42);
      ctx.lineTo(x - 36, y);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Deeply recessed walnut wainscoting panels with double gilt molding
  ctx.fillStyle = '#18110c';
  ctx.fillRect(48, 616, 424, 344);
  ctx.fillRect(552, 616, 424, 344);
  ctx.strokeStyle = '#d4a332';
  ctx.lineWidth = 10;
  ctx.strokeRect(48, 616, 424, 344);
  ctx.strokeRect(552, 616, 424, 344);
  ctx.strokeStyle = '#996f18';
  ctx.lineWidth = 4;
  ctx.strokeRect(72, 640, 376, 296);
  ctx.strokeRect(576, 640, 376, 296);

  // Chair rail & crown cornice moldings
  ctx.fillStyle = '#cfa034';
  ctx.fillRect(0, 566, 1024, 22);
  ctx.fillRect(0, 0, 1024, 30);

  return {
    map: makeColorTex(c, 1, 1, aniso),
    normalMap: makeLinearTex(heightToNormalCanvas(c, 3.4), 1, 1, aniso),
  };
}

export function makeCarpetMaps(aniso: number): PBRMapSet {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5a090e';
  ctx.fillRect(0, 0, 512, 1024);

  // Ornate triple border
  ctx.strokeStyle = '#d4a332';
  ctx.lineWidth = 18;
  ctx.strokeRect(18, 18, 476, 988);
  ctx.strokeStyle = '#1b1122';
  ctx.lineWidth = 28;
  ctx.strokeRect(42, 42, 428, 940);
  ctx.strokeStyle = '#e5be54';
  ctx.lineWidth = 6;
  ctx.strokeRect(62, 62, 388, 900);

  // Symmetrical royal filigree medallions
  for (let y = 140; y <= 880; y += 185) {
    ctx.fillStyle = '#240b12';
    ctx.beginPath();
    ctx.moveTo(256, y - 72);
    ctx.lineTo(342, y);
    ctx.lineTo(256, y + 72);
    ctx.lineTo(170, y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d9a734';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#7a1219';
    ctx.beginPath();
    ctx.moveTo(256, y - 42);
    ctx.lineTo(306, y);
    ctx.lineTo(256, y + 42);
    ctx.lineTo(206, y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f3cb5a';
    ctx.beginPath();
    ctx.arc(256, y, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine woven fiber scanlines
  for (let y = 0; y < 1024; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(0,0,0,0.14)' : 'rgba(255,220,160,0.04)';
    ctx.fillRect(0, y, 512, 1);
  }

  return {
    map: makeColorTex(c, 1, 4, aniso),
    normalMap: makeLinearTex(heightToNormalCanvas(c, 2.5), 1, 4, aniso),
  };
}

export function makeWoodMaps(aniso: number): PBRMapSet {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#472510';
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 3) {
    const wave = Math.sin(y * 0.06) * 8;
    ctx.strokeStyle = `rgba(18, 8, 2, ${0.14 + Math.random() * 0.22})`;
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + wave, 340, y - wave, 512, y);
    ctx.stroke();
  }
  return {
    map: makeColorTex(c, 1, 1, aniso),
    normalMap: makeLinearTex(heightToNormalCanvas(c, 2.2), 1, 1, aniso),
  };
}

export function makeArtPaintingTex(
  title: string,
  bg1: string,
  bg2: string,
  motif: 'lion' | 'crown' | 'moon' | 'crest',
  aniso: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, bg1);
  grad.addColorStop(1, bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Painterly oil impasto brushstrokes
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(255,245,220,${Math.random() * 0.045})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 22, 5);
  }

  if (motif === 'lion') {
    // Majestic shadowed mane halo
    ctx.fillStyle = '#d4cec2';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(256 + Math.cos(a) * 96, 208 + Math.sin(a) * 102, 34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ede8dc';
    ctx.beginPath();
    ctx.arc(256, 208, 86, 0, Math.PI * 2);
    ctx.fill();
    // Dark aviators with piercing crimson glint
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
    // White suit shoulders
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

  return makeColorTex(c, 1, 1, aniso);
}
