import type { Vector3 } from 'three';
import { clamp, noise } from '../core/math';

/**
 * A boulder or ledge. Its upper surface is a height function, used both by the tyres and to build the mesh,
 * so what you see is exactly what you drive on.
 */
export interface Rock {
  kind: 'rock';
  x: number; z: number;
  /** Height of the buried base. */
  y: number;
  /** Half width and half length. */
  a: number; b: number;
  /** Height of the top above the base. */
  h: number;
  yaw: number;
  /** Plan shape: 2 is an ellipse, larger is boxier. */
  plan: number;
  /** Side profile: 2 is a dome, larger has a flatter top and steeper flanks. */
  flat: number;
  seed: number;
}

/** A round log lying on or above the ground, from one end to the other. */
export interface Log {
  kind: 'log';
  x: number; z: number; y: number;
  /** Half length and radius. */
  half: number; r: number;
  yaw: number;
}

export type Collider = Rock | Log;
/** How far a rock's surface continues past its nominal outline, so its skirt reaches below the ground. */
export const ROCK_SKIRT = 1.25;

export function rockTop(k: Rock, x: number, z: number): number {
  const c = Math.cos(k.yaw), s = Math.sin(k.yaw);
  const dx = x - k.x, dz = z - k.z;
  const u = (dx * c - dz * s) / k.a, v = (dx * s + dz * c) / k.b;
  let r = Math.pow(Math.pow(Math.abs(u), k.plan) + Math.pow(Math.abs(v), k.plan), 1 / k.plan);
  if (r > 1e-6) r *= 1 + 0.16 * noise(u / r * 1.7 + k.seed, v / r * 1.7, 5);
  if (r > ROCK_SKIRT) return -Infinity;
  return k.y + k.h * (1 - Math.pow(r, k.flat)) + 0.07 * k.h * noise(u * 2.3 + k.seed, v * 2.3, 9);
}

function logTop(k: Log, x: number, z: number): number {
  const c = Math.cos(k.yaw), s = Math.sin(k.yaw);
  const dx = x - k.x, dz = z - k.z;
  const along = dx * c - dz * s, across = dx * s + dz * c;
  if (Math.abs(along) > k.half || Math.abs(across) >= k.r) return -Infinity;
  return k.y + Math.sqrt(k.r * k.r - across * across);
}

const BUCKET = 4;

/** Terrain height grid plus rocks and logs. The grid is split into triangles exactly like the drawn mesh. */
export class Surface {
  readonly n: number;
  readonly half: number;
  readonly heights: Float32Array;
  private readonly buckets = new Map<number, Collider[]>();

  constructor(readonly size: number, readonly cell: number, height: (x: number, z: number) => number, readonly colliders: Collider[]) {
    this.n = Math.round(size / cell);
    this.half = size / 2;
    const w = this.n + 1;
    this.heights = new Float32Array(w * w);
    for (let j = 0, i = 0; j < w; j++) for (let k = 0; k < w; k++) this.heights[i++] = height(k * cell - this.half, j * cell - this.half);
  }

  /** Call once after `colliders` is complete. */
  index(): void {
    this.buckets.clear();
    for (const k of this.colliders) {
      const r = k.kind === 'rock' ? Math.hypot(k.a, k.b) * 1.5 : Math.hypot(k.half, k.r);
      for (let i = Math.floor((k.x - r) / BUCKET); i <= Math.floor((k.x + r) / BUCKET); i++) {
        for (let j = Math.floor((k.z - r) / BUCKET); j <= Math.floor((k.z + r) / BUCKET); j++) {
          const key = i * 4096 + j;
          const list = this.buckets.get(key);
          if (list) list.push(k); else this.buckets.set(key, [k]);
        }
      }
    }
  }

  /** Height of the bare ground. */
  ground(x: number, z: number): number {
    const u = clamp((x + this.half) / this.cell, 0, this.n - 1e-6), v = clamp((z + this.half) / this.cell, 0, this.n - 1e-6);
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const w = this.n + 1, at = j * w + i, h = this.heights;
    const b = h[at + 1]!, c = h[at + w]!;
    if (fu + fv < 1) { const a = h[at]!; return a + (b - a) * fu + (c - a) * fv; }
    const d = h[at + w + 1]!;
    return d + (c - d) * (1 - fu) + (b - d) * (1 - fv);
  }

  /** The rock or log on top at this spot, or null where the ground is. */
  top(x: number, z: number): Collider | null {
    let best = this.ground(x, z), hit: Collider | null = null;
    const list = this.buckets.get(Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET));
    if (list) for (const k of list) {
      const y = k.kind === 'rock' ? rockTop(k, x, z) : logTop(k, x, z);
      if (y > best) { best = y; hit = k; }
    }
    return hit;
  }

  /** Height of whatever a tyre would touch. */
  height(x: number, z: number): number {
    let best = this.ground(x, z);
    const list = this.buckets.get(Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET));
    if (list) for (const k of list) {
      const y = k.kind === 'rock' ? rockTop(k, x, z) : logTop(k, x, z);
      if (y > best) best = y;
    }
    return best;
  }

  normal(x: number, z: number, out: Vector3, e = 0.1): Vector3 {
    return out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize();
  }
}
