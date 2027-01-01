import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer } from 'three';
import type { Theme } from './themes';

/** Sky dome with a sun disc, haze at the horizon and thin high cloud. */
export function makeSky(theme: Theme): Mesh<SphereGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false,
    uniforms: {
      top: { value: new Color(theme.skyTop) }, low: { value: new Color(theme.skyLow) }, haze: { value: new Color(theme.haze) },
      glow: { value: new Color(theme.sunColor) }, sun: { value: new Vector3(...theme.sun).normalize() }, clouds: { value: theme.clouds }, disc: { value: 1 },
    },
    vertexShader: 'varying vec3 dir; void main(){ dir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `
      varying vec3 dir; uniform vec3 top, low, haze, glow, sun; uniform float clouds, disc;
      float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a*n(p); p = mat2(1.6,1.2,-1.2,1.6)*p; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(dir); float y = max(d.y, 0.0), s = max(dot(d, sun), 0.0);
        vec3 c = mix(low, top, pow(smoothstep(0.0, 0.75, y), 0.6));
        c = mix(haze, c, smoothstep(-0.02, 0.16, d.y));
        vec2 p = d.xz / (d.y + 0.12);
        float k = smoothstep(0.48, 0.86, fbm(p * vec2(0.9, 2.2) + 3.0)) * smoothstep(0.03, 0.3, d.y) * clouds;
        c = mix(c, mix(vec3(0.95), glow, 0.35) * 1.05, k * 0.75);
        c += glow * (pow(s, 7.0) * 0.16 + pow(s, 90.0) * 0.35) + disc * glow * smoothstep(0.99965, 0.9999, s) * 14.0;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** Reflections taken from the sky itself. */
export function skyReflections(renderer: WebGLRenderer, theme: Theme): Texture {
  const scene = new Scene(), sky = makeSky(theme), gen = new PMREMGenerator(renderer);
  sky.material.uniforms.disc!.value = 0.25;
  sky.scale.setScalar(50);
  scene.add(sky);
  const t = gen.fromScene(scene, 0.01, 0.1, 100).texture;
  gen.dispose();
  sky.geometry.dispose();
  sky.material.dispose();
  return t;
}
