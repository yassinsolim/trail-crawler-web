import { clamp } from '../core/math';

export interface TrailPoint { x: number; z: number; /** Direction of travel. */ dx: number; dz: number; /** Distance from the start. */ s: number }
export interface Near { s: number; /** Signed offset, positive to the right. */ d: number }

const STEP = 0.5;

/** A smooth path through the course, with a distance along it for every point. */
export class Trail {
  readonly points: TrailPoint[] = [];
  readonly length: number;

  constructor(control: readonly (readonly [number, number])[]) {
    const p = (i: number) => control[clamp(i, 0, control.length - 1)]!;
    const fine: [number, number][] = [];
    for (let i = 0; i < control.length - 1; i++) {
      const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
      const n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * 4);
      for (let k = 0; k < n; k++) {
        const t = k / n, at = (m: 0 | 1) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t);
        fine.push([at(0), at(1)]);
      }
    }
    fine.push([...p(control.length - 1)] as [number, number]);
    // Resample at an even spacing.
    let s = 0, next = 0;
    for (let i = 0; i < fine.length - 1; i++) {
      const [ax, az] = fine[i]!, [bx, bz] = fine[i + 1]!, len = Math.hypot(bx - ax, bz - az);
      while (next <= s + len) {
        const t = (next - s) / len;
        this.points.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: 0, dz: 0, s: next });
        next += STEP;
      }
      s += len;
    }
    for (let i = 0; i < this.points.length; i++) {
      const a = this.points[Math.max(0, i - 1)]!, b = this.points[Math.min(this.points.length - 1, i + 1)]!;
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      this.points[i]!.dx = (b.x - a.x) / l;
      this.points[i]!.dz = (b.z - a.z) / l;
    }
    this.length = (this.points.length - 1) * STEP;
  }

  at(s: number): TrailPoint {
    return this.points[clamp(Math.round(s / STEP), 0, this.points.length - 1)]!;
  }

  /** Nearest place on the trail. With `around`, only looks within `span` metres of it. */
  nearest(x: number, z: number, around?: number, span = 25): Near {
    const from = around === undefined ? 0 : clamp(Math.floor((around - span) / STEP), 0, this.points.length - 1);
    const to = around === undefined ? this.points.length - 1 : clamp(Math.ceil((around + span) / STEP), 0, this.points.length - 1);
    let best = Infinity, hit = this.points[from]!;
    for (let i = from; i <= to; i++) {
      const p = this.points[i]!, d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) { best = d; hit = p; }
    }
    const rx = x - hit.x, rz = z - hit.z;
    return { s: clamp(hit.s + rx * hit.dx + rz * hit.dz, 0, this.length), d: rz * hit.dx - rx * hit.dz };
  }

  /** Nearest-trail lookup for every vertex of a square grid, out to `reach` metres. Much faster than `nearest` per vertex. */
  field(size: number, cell: number, reach: number): (x: number, z: number) => Near | null {
    const n = Math.round(size / cell) + 1, half = size / 2, r = Math.ceil(reach / cell);
    const best = new Float32Array(n * n).fill(reach * reach), owner = new Int32Array(n * n).fill(-1);
    for (let p = 0; p < this.points.length; p++) {
      const { x, z } = this.points[p]!, ci = Math.round((x + half) / cell), cj = Math.round((z + half) / cell);
      for (let j = Math.max(0, cj - r); j <= Math.min(n - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(n - 1, ci + r); i++) {
        const d = (i * cell - half - x) ** 2 + (j * cell - half - z) ** 2, at = j * n + i;
        if (d < best[at]!) { best[at] = d; owner[at] = p; }
      }
    }
    return (x, z) => {
      const i = Math.round((x + half) / cell), j = Math.round((z + half) / cell);
      const o = i < 0 || j < 0 || i >= n || j >= n ? -1 : owner[j * n + i]!;
      if (o < 0) return null;
      const p = this.points[o]!, rx = x - p.x, rz = z - p.z;
      return { s: p.s + rx * p.dx + rz * p.dz, d: rz * p.dx - rx * p.dz };
    };
  }
}
