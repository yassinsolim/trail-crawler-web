import { ACESFilmicToneMapping, Color, DirectionalLight, Fog, Group, HemisphereLight, type Material, Mesh, PCFShadowMap, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import type { Run } from '../physics/run';
import { pickAnchor } from '../physics/winch';
import type { Course } from '../terrains/course';
import { CameraRig } from './camera';
import { Cable, Dust, Tracks } from './fx';
import { buildGround } from './ground';
import { RigModel } from './rig';
import { buildScenery, Markers } from './scenery';
import { detailTexture, glowTexture } from './shared';
import { makeSky, skyReflections } from './sky';
import { THEMES } from './themes';

const SHADOW = 20, SHADOW_MAP = 2048;
const fore = new Vector3();

/** Everything that is drawn. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly cameras = new CameraRig();
  readonly scene = new Scene();
  private readonly sun = new DirectionalLight();
  private readonly fill = new HemisphereLight();
  private readonly detail = detailTexture();
  private readonly glow = glowTexture();
  private readonly cable = new Cable();
  private world: Group | null = null;
  private sky: Mesh | null = null;
  private env: Texture | null = null;
  private markers!: Markers;
  private dust!: Dust;
  private tracks!: Tracks;
  private rig: RigModel | null = null;
  private course: Course | null = null;
  private readonly toSun = new Vector3();
  private time = 0;
  private scale = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -SHADOW;
    c.right = c.top = SHADOW;
    c.near = 1;
    c.far = 140;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun, this.sun.target, this.fill, this.cable.group);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * this.scale);
    this.renderer.setSize(w, h, false);
    this.cameras.camera.aspect = w / h;
    this.cameras.camera.updateProjectionMatrix();
  }

  /** Lowers or restores the drawing resolution to hold the frame rate. */
  quality(fps: number): void {
    const next = fps < 48 ? Math.max(0.5, this.scale * 0.85) : fps > 58 && this.scale < 1 ? Math.min(1, this.scale * 1.06) : this.scale;
    if (next === this.scale) return;
    this.scale = next;
    this.resize();
  }

  /** Puts a run on stage, rebuilding only what changed. */
  show(run: Run): void {
    if (run.course !== this.course) this.build(run.course);
    if (this.rig) { this.scene.remove(this.rig.group); this.rig.dispose(); }
    this.rig = new RigModel(run.vehicle);
    this.scene.add(this.rig.group);
    this.cameras.cut();
  }

  private build(course: Course): void {
    const theme = THEMES[course.id], sand = course.id === 'dunes';
    for (const o of [this.world, this.sky]) if (o) {
      this.scene.remove(o);
      o.traverse((m) => { if (m instanceof Mesh) { m.geometry.dispose(); for (const x of [m.material].flat() as Material[]) x.dispose(); } });
    }
    this.env?.dispose();
    this.course = course;
    this.env = this.scene.environment = skyReflections(this.renderer, theme);
    this.scene.environmentIntensity = 0.6;
    this.scene.fog = new Fog(new Color(theme.haze), theme.fogNear, theme.fogFar);
    this.renderer.toneMappingExposure = theme.exposure;
    this.sun.color.setHex(theme.sunColor);
    this.sun.intensity = theme.sunPower;
    this.toSun.set(...theme.sun).normalize();
    this.fill.color.setHex(theme.skyLight);
    this.fill.groundColor.setHex(theme.groundLight);
    this.fill.intensity = theme.fill;
    this.markers = new Markers(course, this.glow);
    this.dust = new Dust(theme, sand);
    this.tracks = new Tracks(course, sand);
    this.world = new Group().add(buildGround(course, theme, this.detail), buildScenery(course), this.markers.group, this.dust.points, this.tracks.mesh);
    this.sky = makeSky(theme);
    this.scene.add(this.world, this.sky);
  }

  /** Forgets tyre tracks across a jump, so none are drawn over the gap. */
  cut(): void { this.tracks.reset(); this.cameras.cut(); }

  /** `dt` is zero while paused; `real` always moves the camera. `ahead` is play time not yet simulated. */
  draw(run: Run, dt: number, real: number, ahead: number, free: boolean): void {
    const { rig } = this, { vehicle } = run;
    if (!rig) return;
    this.time += dt;
    rig.update(ahead);
    if (dt > 0) { this.dust.update(dt, vehicle, this.renderer.domElement.height); this.tracks.update(vehicle); }
    this.cable.update(vehicle, this.time);
    this.markers.update(this.time, run.passed, vehicle.winch.anchor ?? pickAnchor(run.course.anchors, vehicle.pos, vehicle.forward(fore)));
    this.cameras.update(real, vehicle, rig, run.course.surface, free);
    // The shadow box follows the rig in whole texels, so edges do not crawl.
    const unit = (2 * SHADOW) / SHADOW_MAP, p = rig.group.position, t = this.sun.target.position;
    t.set(Math.round(p.x / unit) * unit, Math.round(p.y / unit) * unit, Math.round(p.z / unit) * unit);
    this.sun.position.copy(t).addScaledVector(this.toSun, 70);
    this.renderer.render(this.scene, this.cameras.camera);
  }
}
