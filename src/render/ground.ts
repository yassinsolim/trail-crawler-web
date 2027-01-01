import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, type Texture } from 'three';
import { clamp, fbm, lerp, noise, smoothstep } from '../core/math';
import type { Course } from '../terrains/course';
import { ROCK_SKIRT, rockTop, type Rock, type Surface } from '../terrains/surface';
import type { Theme } from './themes';

const CHUNK = 64;

/** Standard material with world-space detail: grain, bumps, rock layers and wind ripples. */
function groundMaterial(theme: Theme, detail: Texture, rock: boolean): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, envMapIntensity: 0.55 });
  m.onBeforeCompile = (s) => {
    s.uniforms.detail = { value: detail };
    s.uniforms.layers = { value: theme.layers };
    s.uniforms.ripples = { value: rock ? 0 : theme.ripples };
    s.vertexShader = s.vertexShader.replace('#include <common>', 'attribute float shade; varying vec3 wp; varying vec3 wn; varying float vShade;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n wp = position; wn = normal; vShade = shade;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `
      uniform sampler2D detail; uniform float layers, ripples; varying vec3 wp; varying vec3 wn; varying float vShade;
      vec3 tri(float k){ vec3 w = pow(abs(normalize(wn)), vec3(4.0)); w /= w.x + w.y + w.z;
        return texture2D(detail, wp.zy * k).rgb * w.x + texture2D(detail, wp.xz * k).rgb * w.y + texture2D(detail, wp.xy * k).rgb * w.z; }
      float bumps(vec3 a, vec3 b){ return a.r * 0.05 + b.r * 0.02 + b.b * 0.006; }
      #include <common>`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 dA = tri(0.11), dB = tri(0.62); float dist = length(vViewPosition);
      float steep = 1.0 - abs(normalize(wn).y);
      diffuseColor.rgb *= 0.62 + dA.g * 0.46 + (dB.r - 0.5) * 0.5 + (dA.r - 0.5) * 0.3;
      float band = wp.y * 1.15 + (dA.g - 0.5) * 1.5 + sin(wp.x * 0.05 + wp.z * 0.04) * 0.9;
      float strata = sin(band * 2.1) * 0.5 + sin(band * 5.3 + 1.0) * 0.3 + sin(band * 11.7) * 0.2;
      float face = smoothstep(0.12, 0.5, steep) * layers;
      diffuseColor.rgb *= 1.0 + strata * 0.26 * face;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.14, 0.97, 0.86) + vec3(0.05, 0.03, 0.02), face * smoothstep(0.35, 0.75, strata));
      float rip = sin((wp.x * 0.8 + wp.z * 0.6) * 21.0 + dA.g * 15.0 + dA.r * 5.0);
      float ripFade = ripples * (1.0 - smoothstep(9.0, 42.0, dist)) * (1.0 - smoothstep(0.25, 0.45, steep));
      diffuseColor.rgb *= 1.0 + rip * 0.055 * ripFade;
      diffuseColor.rgb *= vShade;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float hgt = bumps(dA, dB) * (1.0 - smoothstep(25.0, 110.0, dist)) * ${rock ? '1.5' : '1.0'} + rip * 0.0045 * ripFade + strata * 0.03 * face * (1.0 - smoothstep(30.0, 140.0, dist));
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
        vec3 g = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2);
        normal = normalize(abs(det) * normal - g); }`);
  };
  return m;
}

/** How much sun reaches a point, from marching towards it over the terrain. */
function sunlight(surface: Surface, x: number, y: number, z: number, sun: readonly [number, number, number]): number {
  const l = Math.hypot(...sun), sx = sun[0] / l, sy = sun[1] / l, sz = sun[2] / l;
  let open = 1;
  for (let d = 2.5; d < 62; d *= 1.35) {
    const px = x + sx * d, pz = z + sz * d;
    if (Math.abs(px) > surface.half || Math.abs(pz) > surface.half) break;
    open = Math.min(open, 0.5 + ((y + sy * d - surface.ground(px, pz)) * 7) / d);
    if (open <= 0) return 0;
  }
  return clamp(open, 0, 1);
}

export function buildGround(course: Course, theme: Theme, detail: Texture): Group {
  const group = new Group(), { surface, trail } = course, w = surface.n + 1, material = groundMaterial(theme, detail, false);
  const flat = new Color(theme.flat), steep = new Color(theme.steep), track = new Color(theme.track), wet = new Color(theme.flat).multiplyScalar(0.55), green = new Color(0x7b7d3c), c = new Color();
  const near = trail.field(surface.size, surface.cell, 8), h = surface.heights, cell = surface.cell;
  const at = (i: number, j: number) => h[clamp(j, 0, w - 1) * w + clamp(i, 0, w - 1)]!;
  // Shading is slow enough to compute on a coarser grid and blend.
  const coarse = 3, cw = Math.ceil(surface.n / coarse) + 2, light = new Float32Array(cw * cw);
  for (let j = 0; j < cw; j++) for (let i = 0; i < cw; i++) {
    const x = Math.min(i * coarse, surface.n) * cell - surface.half, z = Math.min(j * coarse, surface.n) * cell - surface.half;
    light[j * cw + i] = sunlight(surface, x, surface.ground(x, z) + 0.15, z, theme.sun);
  }
  const lit = (i: number, j: number) => {
    const u = i / coarse, v = j / coarse, a = Math.floor(u), b = Math.floor(v), q = b * cw + a;
    return lerp(lerp(light[q]!, light[q + 1]!, u - a), lerp(light[q + cw]!, light[q + cw + 1]!, u - a), v - b);
  };
  for (let cj = 0; cj < surface.n; cj += CHUNK) for (let ci = 0; ci < surface.n; ci += CHUNK) {
    const nx = Math.min(CHUNK, surface.n - ci), nz = Math.min(CHUNK, surface.n - cj), count = (nx + 1) * (nz + 1);
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), shade = new Float32Array(count), index = new Uint16Array(nx * nz * 6);
    for (let j = 0, k = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, k++) {
      const gi = ci + i, gj = cj + j, x = gi * cell - surface.half, z = gj * cell - surface.half, y = at(gi, gj);
      const dx = (at(gi - 1, gj) - at(gi + 1, gj)) / (2 * cell), dz = (at(gi, gj - 1) - at(gi, gj + 1)) / (2 * cell), l = Math.hypot(dx, 1, dz);
      pos.set([x, y, z], k * 3);
      nor.set([dx / l, 1 / l, dz / l], k * 3);
      const slope = 1 - 1 / l, n = fbm(x / 13, z / 13, 2, 91);
      c.copy(flat).lerp(steep, smoothstep(0.08, 0.3, slope + n * 0.04)).multiplyScalar(1 + n * 0.14);
      const t = near(x, z);
      if (t) c.lerp(track, (1 - smoothstep(2.2, 5, Math.abs(t.d) + n)) * 0.75 * (1 - smoothstep(0.1, 0.3, slope)));
      // Two worn wheel lines.
      if (t) c.multiplyScalar(1 - 0.13 * (1 - smoothstep(0.1, 0.45, Math.abs(Math.abs(t.d) - 0.9))));
      if (course.water) {
        const rise = y - course.water.y;
        if (Math.hypot(x - course.water.x, z - course.water.z) < 60) c.lerp(green, smoothstep(2.6, 0.8, rise + n) * 0.6).lerp(wet, smoothstep(0.5, 0.1, rise));
      }
      // Hollows are darker than crests.
      const hollow = clamp((at(gi - 4, gj) + at(gi + 4, gj) + at(gi, gj - 4) + at(gi, gj + 4)) / 4 - y, -0.6, 1.4) / (cell * 4);
      shade[k] = lerp(0.42, 1, lit(gi, gj)) * clamp(1 - hollow * 0.5, 0.6, 1.1);
      col.set([c.r, c.g, c.b], k * 3);
    }
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1;
      index[k++] = a; index[k++] = d; index[k++] = b; index[k++] = b; index[k++] = d; index[k++] = d + 1;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.setAttribute('shade', new BufferAttribute(shade, 1));
    g.setIndex(new BufferAttribute(index, 1));
    const mesh = new Mesh(g, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.add(farGround(course, theme, material), buildRocks(course, theme, detail));
  return group;
}

/** The same landscape continued to the horizon, coarsely. */
function farGround(course: Course, theme: Theme, material: MeshStandardMaterial): Mesh {
  const size = course.surface.size, cell = size / 28, n = 28 * 7, half = (n * cell) / 2, w = n + 1;
  const pos = new Float32Array(w * w * 3), col = new Float32Array(w * w * 3), shade = new Float32Array(w * w).fill(0.95), index: number[] = [];
  const flat = new Color(theme.flat), steep = new Color(theme.steep), c = new Color();
  for (let j = 0, k = 0; j < w; j++) for (let i = 0; i < w; i++, k++) {
    const x = i * cell - half, z = j * cell - half, edge = Math.max(Math.abs(x), Math.abs(z)) - size / 2;
    const far = smoothstep(0, 400, edge);
    const y = edge < -0.01 ? course.wild(x, z) - Math.min(6, -edge) - 1 : course.wild(x, z) * (1 + far * 1.1) + far * fbm(x / 210, z / 210, 3, 60) * 40;
    pos.set([x, y, z], k * 3);
    c.copy(flat).lerp(steep, 0.5 + 0.5 * noise(x / 60, z / 60, 8)).toArray(col, k * 3);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (Math.abs(i - n / 2 + 0.5) < 12 && Math.abs(j - n / 2 + 0.5) < 12) continue;
    const a = j * w + i, b = a + 1, d = a + w;
    index.push(a, d, b, b, d, d + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.setAttribute('shade', new BufferAttribute(shade, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return new Mesh(g, material);
}

/** All rocks in one mesh, shaped by the height function the tyres use. */
function buildRocks(course: Course, theme: Theme, detail: Texture): Group {
  const group = new Group(), rocks = course.surface.colliders.filter((k): k is Rock => k.kind === 'rock'), AROUND = 26, RINGS = 9;
  const material = groundMaterial(theme, detail, true), base = new Color(theme.rock), c = new Color();
  // Split by place so that rocks behind the camera are skipped.
  const places = new Map<string, Rock[]>();
  for (const r of rocks) {
    const key = `${Math.floor(r.x / 50)},${Math.floor(r.z / 50)}`;
    places.set(key, [...(places.get(key) ?? []), r]);
  }
  for (const list of places.values()) {
    const pos: number[] = [], col: number[] = [], shade: number[] = [], index: number[] = [];
    for (const r of list) {
      const start = pos.length / 3, cs = Math.cos(r.yaw), sn = Math.sin(r.yaw), tint = 0.82 + noise(r.seed, 3.3) * 0.16;
      const open = 0.45 + 0.55 * sunlight(course.surface, r.x, r.y + r.h, r.z, theme.sun);
      for (let j = 0; j <= RINGS; j++) for (let i = 0; i < (j === 0 ? 1 : AROUND); i++) {
        const a = (i / AROUND) * Math.PI * 2;
        // Rings bunch up near the rim, where the surface bends most.
        const q = ROCK_SKIRT * 0.93 * Math.pow(j / RINGS, 0.72);
        const ca = Math.cos(a), sa = Math.sin(a), p = Math.pow(Math.pow(Math.abs(ca), r.plan) + Math.pow(Math.abs(sa), r.plan), -1 / r.plan);
        const wob = 1 + 0.16 * noise(ca * p * 1.7 + r.seed, sa * p * 1.7, 5), u = (ca * p * q * r.a) / wob, v = (sa * p * q * r.b) / wob;
        const x = r.x + u * cs + v * sn, z = r.z - u * sn + v * cs, y = rockTop(r, x, z);
        pos.push(x, Number.isFinite(y) ? y : r.y - 0.5, z);
        const low = clamp((y - r.y) / r.h, 0, 1), k = tint * lerp(0.7, 1.08, low);
        c.copy(base).multiplyScalar(k);
        col.push(c.r, c.g, c.b);
        shade.push(open * lerp(0.62, 1, low));
      }
      for (let i = 0; i < AROUND; i++) index.push(start, start + 1 + ((i + 1) % AROUND), start + 1 + i);
      for (let j = 1; j < RINGS; j++) for (let i = 0; i < AROUND; i++) {
        const a = start + 1 + (j - 1) * AROUND + i, b = start + 1 + (j - 1) * AROUND + ((i + 1) % AROUND);
        index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('shade', new BufferAttribute(new Float32Array(shade), 1));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
