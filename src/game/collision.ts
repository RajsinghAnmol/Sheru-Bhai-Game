import {
  GRID_H,
  GRID_W,
  MAP,
  NAV_H,
  NAV_W,
  SUB,
  TILE,
  gridToWorld,
  navToWorld,
  worldToGrid,
  worldToNav,
} from './constants';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isGate: boolean;
}

export class NavigationWorld {
  public colliders: ColliderBox[] = [];
  private navBlocked = new Uint8Array(NAV_W * NAV_H);
  private bfsCame = new Int32Array(NAV_W * NAV_H);
  private bfsQueue = new Int32Array(NAV_W * NAV_H);
  private static readonly DIRS: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  public clear() {
    this.colliders.length = 0;
    this.navBlocked.fill(0);
  }

  public addCollider(cx: number, cz: number, hw: number, hd: number, isGate = false) {
    this.colliders.push({
      minX: cx - hw,
      maxX: cx + hw,
      minZ: cz - hd,
      maxZ: cz + hd,
      isGate,
    });
  }

  public bakeNavGrid() {
    this.navBlocked.fill(0);
    const pad = 0.5;
    for (let nz = 0; nz < NAV_H; nz++) {
      for (let nx = 0; nx < NAV_W; nx++) {
        const tx = Math.floor(nx / SUB);
        const tz = Math.floor(nz / SUB);
        if (MAP[tz][tx] === 1) {
          this.navBlocked[nz * NAV_W + nx] = 1;
          continue;
        }
        const p = navToWorld(nx, nz);
        for (const c of this.colliders) {
          if (c.isGate) continue;
          if (p.x >= c.minX - pad && p.x <= c.maxX + pad && p.z >= c.minZ - pad && p.z <= c.maxZ + pad) {
            this.navBlocked[nz * NAV_W + nx] = 1;
            break;
          }
        }
      }
    }
  }

  public resolveCollisions(pos: { x: number; z: number }, radius: number, ignoreGates = false) {
    for (let pass = 0; pass < 3; pass++) {
      const g = worldToGrid(pos.x, pos.z);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const tx = g.tx + dx;
          const tz = g.tz + dz;
          if (tx < 0 || tz < 0 || tx >= GRID_W || tz >= GRID_H || MAP[tz][tx] === 1) {
            const w = gridToWorld(tx, tz);
            const half = TILE / 2;
            pushOutAABB(pos, radius, w.x - half, w.x + half, w.z - half, w.z + half);
          }
        }
      }
      for (const c of this.colliders) {
        if (ignoreGates && c.isGate) continue;
        pushOutAABB(pos, radius, c.minX, c.maxX, c.minZ, c.maxZ);
      }
    }
  }

  public pointClear(x: number, z: number, pad = 0): boolean {
    const g = worldToGrid(x, z);
    if (g.tx < 0 || g.tz < 0 || g.tx >= GRID_W || g.tz >= GRID_H || MAP[g.tz][g.tx] === 1) {
      return false;
    }
    for (const c of this.colliders) {
      if (x >= c.minX - pad && x <= c.maxX + pad && z >= c.minZ - pad && z <= c.maxZ + pad) {
        return false;
      }
    }
    return true;
  }

  public hasLOS(x1: number, z1: number, x2: number, z2: number, pad = 0): boolean {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.ceil(dist / 0.42));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (!this.pointClear(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, pad)) {
        return false;
      }
    }
    return true;
  }

  public findPath(sx: number, sz: number, tx: number, tz: number): Array<{ x: number; z: number }> {
    const s = worldToNav(sx, sz);
    const g = worldToNav(tx, tz);
    let gx = g.nx;
    let gz = g.nz;

    if (this.navBlocked[gz * NAV_W + gx]) {
      outer: for (let r = 1; r <= 3; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const cx = gx + dx;
            const cz = gz + dz;
            if (cx >= 0 && cz >= 0 && cx < NAV_W && cz < NAV_H && !this.navBlocked[cz * NAV_W + cx]) {
              gx = cx;
              gz = cz;
              break outer;
            }
          }
        }
      }
    }

    const idx = (x: number, z: number) => z * NAV_W + x;
    const came = this.bfsCame;
    const q = this.bfsQueue;
    came.fill(-2);

    const startIdx = idx(s.nx, s.nz);
    const goalIdx = idx(gx, gz);
    let head = 0;
    let tail = 0;
    q[tail++] = startIdx;
    came[startIdx] = -1;
    let found = false;

    while (head < tail) {
      const cur = q[head++];
      if (cur === goalIdx) {
        found = true;
        break;
      }
      const cx = cur % NAV_W;
      const cz = (cur / NAV_W) | 0;
      for (let d = 0; d < 4; d++) {
        const dir = NavigationWorld.DIRS[d];
        const nx = cx + dir[0];
        const nz = cz + dir[1];
        if (nx < 0 || nz < 0 || nx >= NAV_W || nz >= NAV_H) continue;
        const ni = nz * NAV_W + nx;
        if (!this.navBlocked[ni] && came[ni] === -2) {
          came[ni] = cur;
          q[tail++] = ni;
        }
      }
    }

    if (!found) return [];
    const raw: Array<{ x: number; z: number }> = [];
    let c = goalIdx;
    while (c !== -1 && c !== startIdx) {
      raw.unshift(navToWorld(c % NAV_W, (c / NAV_W) | 0));
      c = came[c];
    }

    // String-pulling path smoothing for predatory, natural chasing
    const smooth: Array<{ x: number; z: number }> = [];
    let anchor = { x: sx, z: sz };
    let i = 0;
    while (i < raw.length) {
      let farthest = i;
      for (let j = Math.min(raw.length - 1, i + 12); j > i; j--) {
        if (this.hasLOS(anchor.x, anchor.z, raw[j].x, raw[j].z, 0.56)) {
          farthest = j;
          break;
        }
      }
      smooth.push(raw[farthest]);
      anchor = raw[farthest];
      i = farthest + 1;
    }
    return smooth;
  }
}

function pushOutAABB(
  pos: { x: number; z: number },
  r: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
) {
  const cx = Math.max(minX, Math.min(pos.x, maxX));
  const cz = Math.max(minZ, Math.min(pos.z, maxZ));
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 < r * r) {
    if (d2 > 0.00001) {
      const d = Math.sqrt(d2);
      const ov = r - d;
      pos.x += (dx / d) * ov;
      pos.z += (dz / d) * ov;
    } else {
      const dl = Math.abs(pos.x - minX);
      const dr = Math.abs(maxX - pos.x);
      const dt = Math.abs(pos.z - minZ);
      const db = Math.abs(maxZ - pos.z);
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) pos.x = minX - r;
      else if (m === dr) pos.x = maxX + r;
      else if (m === dt) pos.z = minZ - r;
      else pos.z = maxZ + r;
    }
  }
}
