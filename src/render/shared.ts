import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, type Texture } from 'three';
import { clamp, fbm, lerp, noise } from '../core/math';

/** A tiling noise texture: fine grain, coarse mottling, streaks. Used for ground and rock detail. */
export function detailTexture(): DataTexture {
  const n = 256, data = new Uint8Array(n * n * 4);
  // Blending the noise with itself shifted by one tile makes the edges meet.
  const tile = (x: number, y: number, f: (x: number, y: number) => number) => {
    const u = x / n, v = y / n;
    return lerp(lerp(f(x, y), f(x - n, y), u), lerp(f(x, y - n), f(x - n, y - n), u), v) * 1.5;
  };
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    data[i] = 255 * clamp(0.5 + tile(x, y, (a, b) => fbm(a / 9, b / 9, 4, 1)) * 0.6, 0, 1);
    data[i + 1] = 255 * clamp(0.5 + tile(x, y, (a, b) => fbm(a / 48, b / 48, 4, 7)) * 0.6, 0, 1);
    data[i + 2] = 255 * clamp(0.5 + tile(x, y, (a, b) => noise(a / 3, b / 3, 13)) * 0.45, 0, 1);
    data[i + 3] = 255;
  }
  const t = new DataTexture(data, n, n, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Draws on a canvas once and uses it as a texture. */
export function painted(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

export function glowTexture(): Texture {
  return painted(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.18, 'rgba(255,255,255,.55)');
    r.addColorStop(0.5, 'rgba(255,255,255,.12)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}
