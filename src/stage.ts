import type { SceneSignals } from './scene-signals.ts';
import {
  CanvasTexture, Color, LinearFilter, Mesh, MeshBasicMaterial, NearestFilter, NoToneMapping, OrthographicCamera,
  PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector2, WebGLRenderer,
} from 'three';
import { drawLampSignals } from './lamp-signals.ts';
import { MallowSprite } from './mallow.ts';
import { CatArt, catUrl, greetingUrl, rasterWidth } from './cat-art.ts';
import type { Cat } from './settings.ts';
import type { WorkshopMove } from './workshop-moves.ts';
import { makeInstruments, makeWindowScenery, windowShowFragment, workshopLighting } from './show-art.ts';
import type { ShowFrame } from './show.ts';

const width = 640;
const height = 360;
const artWidth = 1672;
const artHeight = 941;
const highCue = new Color('#b0c5ff');
const answerCue = new Color('#ffce77');
const sparkPaths = [
  [-31, -13, 5], [-24, -28, 4], [-12, -38, 6], [4, -29, 5],
  [17, -37, 4], [28, -21, 6], [37, -7, 4],
] as const;

const windowKeys: readonly [number, number, number, number, number?, number?][] = [
  [1291, 202, 53, 55, 1, 1],
  [720, 175, 10, 20], [746, 175, 9, 20],
  [1059, 263, 23, 24, 1, 1],
  [968, 403, 26, 44, 1, 1], [1021, 402, 26, 45, 1, 1],
  [1025, 312, 19, 10, 1, 0],
  [1341, 341, 20, 17, 1, 0],
  [444, 136, 8, 12],
  [803, 223, 9, 12], [827, 224, 8, 12],
  [917, 230, 10, 17],
  [1052, 181, 10, 16], [1102, 189, 10, 15],
  [1207, 117, 9, 14], [1221, 117, 9, 14],
];

export interface Frame {
  signals?: SceneSignals;
  poseFrame: number;
  move: WorkshopMove | null;
  lamp: number;
  press: number;
  touch: number;
  cueOne: number;
  cueTwo: number;
  echoCue: boolean;
  waitCue: boolean;
  sparkMs: number | null;
  sparkGrade: 'great' | 'perfect';
  missLight: number;
  windows: readonly number[];
  windowGlints: readonly number[];
  show: ShowFrame | null;
  reducedMotion: boolean;
}

const vertex = `
  varying vec2 point;
  void main() {
    point = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const roomFragment = `
  uniform sampler2D stillRoom;
  uniform sampler2D brightRoom;
  uniform float lamp;
  uniform float press;
  uniform float touch;
  uniform float vine;
  uniform float spool;
  varying vec2 point;
  ${workshopLighting}
  void main() {
    vec2 art = vec2(point.x * 1672.0, (1.0 - point.y) * 941.0);
    float button = step(755.0, art.x) * step(art.x, 932.0)
      * step(650.0, art.y) * step(art.y, 725.0);
    float sourceY = mix(art.y, 725.0 + (art.y - 725.0) / (1.0 - press * 0.16), button);
    float leafMask = smoothstep(194.0, 222.0, art.x) * (1.0 - smoothstep(293.0, 329.0, art.x))
      * smoothstep(105.0, 220.0, art.y) * (1.0 - smoothstep(330.0, 367.0, art.y));
    float leafShift = floor(vine * leafMask * 9.0 + 0.5);
    vec2 sampleAt = vec2((art.x - leafShift) / 1672.0, 1.0 - sourceY / 941.0);
    vec3 dim = texture2D(stillRoom, sampleAt).rgb;
    vec3 bright = texture2D(brightRoom, sampleAt).rgb;
    float shade = smoothstep(900.0, 1140.0, art.x) * smoothstep(302.0, 393.0, art.y);
    float bench = smoothstep(680.0, 970.0, art.x) * smoothstep(622.0, 707.0, art.y);
    vec3 room = mix(dim, bright, lamp * max(shade, bench));
    if (spool > 0.0 && art.x > 1518.0 && art.x < 1597.0 && art.y > 625.0 && art.y < 693.0) {
      float sampleX = 1523.0 + mod(art.x - 1523.0 + spool * 36.0, 67.0);
      vec3 thread = texture2D(stillRoom, vec2(sampleX / 1672.0, sampleAt.y)).rgb;
      float fabric = smoothstep(1518.0, 1530.0, art.x) * (1.0 - smoothstep(1587.0, 1597.0, art.x))
        * smoothstep(625.0, 634.0, art.y) * (1.0 - smoothstep(688.0, 693.0, art.y));
      room = mix(room, thread, fabric * smoothstep(0.0, 0.16, spool) * 0.82);
    }
    room = lightWorkshop(room, art);
    float contactLight = 1.0 - smoothstep(0.12, 1.0, length((art - vec2(846.0, 688.0)) / vec2(86.0, 36.0)));
    room = mix(room, vec3(1.0, 0.66, 0.27), contactLight * touch * 0.23);
    gl_FragColor = vec4(room, 1.0);
    #include <colorspace_fragment>
  }
`;

const glowFragment = `
  uniform vec3 glowColor;
  uniform float strength;
  uniform float core;
  uniform float hollow;
  varying vec2 point;
  void main() {
    vec2 p = (floor(point * 36.0) + 0.5) / 36.0 - 0.5;
    float d = max(max(abs(p.x), abs(p.y)), (abs(p.x) + abs(p.y)) * 0.7071);
    float haze = pow(max(0.0, 1.0 - d * 2.0), 2.0) * (1.0 - 0.94 * hollow);
    float bead = (1.0 - smoothstep(0.222, 0.274, d)) * core;
    bead *= mix(1.0, smoothstep(0.161, 0.195, d), hollow);
    gl_FragColor = vec4(glowColor, strength * max(haze, bead));
    #include <colorspace_fragment>
  }
`;

const windowFragment = `
  uniform vec2 paneSize;
  uniform vec2 divisions;
  uniform float strength;
  uniform float rimLevel;
  uniform float rimProgress;
  varying vec2 point;
  void main() {
    vec2 position = (point - 0.5) * (paneSize + 14.0);
    vec2 edge = abs(position) - paneSize * 0.5;
    float glow = max(0.0, 1.0 - length(max(edge, 0.0)) / 7.0);
    float pane = step(edge.x, 0.0) * step(edge.y, 0.0);
    float rail = min(3.7, min(paneSize.x, paneSize.y) * 0.12);
    pane *= max(1.0 - divisions.x, step(rail, abs(position.x)));
    pane *= max(1.0 - divisions.y, step(rail, abs(position.y)));
    vec3 glass = mix(vec3(1.0, 0.27, 0.045), vec3(1.0, 0.67, 0.22), pane);
    float edgeLine = 1.0 - smoothstep(1.0, 4.25, abs(max(edge.x, edge.y) - 1.5));
    float path = fract(atan(position.y, position.x) / 6.2831853 + 0.5);
    float trail = 1.0 - smoothstep(0.025, 0.32, fract(rimProgress - path + 1.0));
    float gold = edgeLine * rimLevel * (rimProgress < 0.0 ? 1.0 : trail);
    gl_FragColor = vec4(mix(glass, vec3(1.0, 0.88, 0.44), gold), strength * max(max(glow * 0.19, pane * 0.97), gold));
    #include <colorspace_fragment>
  }
`;

function material(fragmentShader: string, uniforms: ShaderMaterial['uniforms'], transparent = false) {
  return new ShaderMaterial({
    vertexShader: vertex, fragmentShader, uniforms, transparent,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
}

export class WorkshopStage {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(0, width, height, 0, -100, 100);
  private readonly square = new PlaneGeometry(1, 1);
  private readonly room = material(roomFragment, {
    stillRoom: { value: null }, brightRoom: { value: null },
    lamp: { value: 0 }, press: { value: 0 }, touch: { value: 0 },
    tablePool: { value: 0 }, jarLight: { value: 0 }, jarTime: { value: 0 }, shelfSway: { value: 0 },
    missLight: { value: 0 }, handoff: { value: -1 }, vine: { value: 0 }, spool: { value: 0 }, windowWash: { value: 0 },
  });
  private readonly showLighting = material(windowShowFragment, {
    stillRoom: { value: null }, instruments: { value: makeInstruments() }, scenery: { value: makeWindowScenery() }, glassLight: { value: 0 },
    goldLight: { value: 0 }, purpleLight: { value: 0 }, trumpet: { value: 0 }, clarinet: { value: 0 }, roofLight: { value: 0 },
    sweep: { value: -1 }, curtain: { value: -1 }, motion: { value: 0 }, slowTime: { value: 0 },
    cloud: { value: 0 }, smoke: { value: -1 }, lantern: { value: -1 }, comet: { value: -1 },
  }, true);
  private readonly showPlane: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly mallow: MallowSprite;
  private readonly costumes = new CatArt(
    cat => Promise.all([
      cat === 'milk' ? greetingUrl(cat, this.renderer.capabilities.maxTextureSize) : catUrl(cat, 'mallow-atlas'),
      catUrl(cat, 'workshop-moves'), catUrl(cat, 'workshop-faces'),
    ].map(url => this.loadTexture(url, cat === 'milk'))),
    (cat, [classic, moves, faces]) => this.mallow.load(classic, moves, faces, cat),
  );
  private readonly signalInk: CanvasRenderingContext2D;
  private readonly signalLayer: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly windows: Mesh<PlaneGeometry, ShaderMaterial>[];
  private readonly cues: Mesh<PlaneGeometry, ShaderMaterial>[];
  private readonly sparks: Mesh<PlaneGeometry, MeshBasicMaterial>[];

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.setClearColor('#100e1d');
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NoToneMapping;
    this.camera.position.z = 10;
    this.plane(this.room, 0, 0, width, height, 0);
    this.glow(525, 723, 515, 92, '#170f20', 0, 0.57, 1);
    this.showPlane = this.artPlane(this.showLighting, 348, 0, 1050, 505, 1.5);

    this.windows = windowKeys.map(([x, y, w, h, horizontal = 0, vertical = 0]) => {
      const glass = material(windowFragment, {
        paneSize: { value: new Vector2(w, h) },
        divisions: { value: new Vector2(horizontal, vertical) },
        strength: { value: 0 }, rimLevel: { value: 0 }, rimProgress: { value: -1 },
      }, true);
      return this.artPlane(glass, x - 7, y - 7, w + 14, h + 14, 2);
    });
    this.cues = [
      this.glow(1007, 642, 84, 84, '#839dff', 1, 0, 3),
      this.glow(1077, 642, 84, 84, '#b0c5ff', 1, 0, 3),
    ];
    this.mallow = new MallowSprite(this.scene, height);
    const strip = document.createElement('canvas');
    strip.width = 376;
    strip.height = 288;
    this.signalInk = strip.getContext('2d')!;
    const map = new CanvasTexture(strip);
    map.colorSpace = SRGBColorSpace;
    map.magFilter = map.minFilter = NearestFilter;
    map.generateMipmaps = false;
    this.signalLayer = this.plane(new MeshBasicMaterial({
      map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    }), 264, 32, strip.width, strip.height, 5);
    this.signalLayer.visible = false;
    this.sparks = sparkPaths.map((_, i) => this.artPlane(new MeshBasicMaterial({
      color: i % 3 === 0 ? '#dc853e' : i % 2 === 0 ? '#ffcd58' : '#fff0a1',
      transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false,
    }), 885, 656, 9, 9, 6));
  }

  private async loadTexture(url: string, detailed = false) {
    const texture = await new TextureLoader().loadAsync(url);
    texture.colorSpace = SRGBColorSpace;
    texture.magFilter = texture.minFilter = detailed ? LinearFilter : NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    this.renderer.initTexture(texture);
    return texture;
  }

  prepareCat(cat: Cat) { return this.costumes.prepare(cat); }
  get currentCat() { return this.costumes.current; }
  loadCat() { return this.costumes.load(); }

  async load(): Promise<void> {
    const [workshop, lamp] = await Promise.all([
      this.loadTexture(catUrl('mallow', 'workshop')), this.loadTexture(catUrl('mallow', 'lamp-on')),
      this.costumes.load(),
    ]);
    this.room.uniforms.stillRoom.value = workshop;
    this.room.uniforms.brightRoom.value = lamp;
    this.showLighting.uniforms.stillRoom.value = workshop;
    this.renderer.initTexture(this.showLighting.uniforms.instruments.value);
    this.renderer.initTexture(this.showLighting.uniforms.scenery.value);
    await this.renderer.compileAsync(this.scene, this.camera);
  }

  render(frame: Frame): void {
    const pixels = rasterWidth(this.costumes.skin, width);
    if (this.renderer.domElement.width !== pixels) this.renderer.setSize(pixels, pixels * height / width, false);
    this.room.uniforms.lamp.value = frame.lamp;
    this.room.uniforms.press.value = frame.press;
    this.room.uniforms.touch.value = frame.touch;
    this.room.uniforms.missLight.value = frame.missLight;
    this.drawShow(frame.show, frame.reducedMotion);
    this.mallow.update(frame.poseFrame, frame.lamp, frame.move);
    this.updateCue(this.cues[0], frame.cueOne);
    this.updateCue(this.cues[1], frame.cueTwo);
    this.cues[1].material.uniforms.glowColor.value = frame.echoCue ? answerCue : highCue;
    this.cues[1].material.uniforms.hollow.value = frame.waitCue ? 1 : 0;

    const curtain = frame.show?.curtain ?? -1;
    const allLit = curtain >= 0 && frame.windows.every((level) => level > 0);
    for (let i = 0; i < this.windows.length; i += 1) {
      const window = this.windows[i];
      const strength = frame.windows[i] ?? 0;
      window.material.uniforms.strength.value = strength;
      window.visible = strength > 0;
      if (!window.visible) continue;

      const glint = frame.windowGlints[i];
      const curtainDelay = (windowKeys[i][0] - 430) / 1000 * 0.52;
      const finale = curtain >= 0 ? (curtain - curtainDelay) / 0.48 : -1;
      const glintLevel = glint >= 0 && glint < 1 ? 1 - glint ** 2 : 0;
      const endingLevel = finale >= 0 && finale < 1 ? Math.sin(Math.PI * finale) * (allLit ? 1 : 0.66) : 0;
      window.material.uniforms.rimLevel.value = Math.max(glintLevel, endingLevel);
      window.material.uniforms.rimProgress.value = frame.reducedMotion ? -1 : endingLevel > glintLevel ? finale : glint;
    }
    const s = frame.signals;
    this.signalLayer.visible = !!(s?.prop || s?.taps.length);
    if (s && this.signalLayer.visible) {
      drawLampSignals(this.signalInk, s, frame.reducedMotion);
      this.signalLayer.material.map!.needsUpdate = true;
    }
    this.drawSparks(frame.sparkMs, frame.sparkGrade);
    this.renderer.render(this.scene, this.camera);
  }

  private drawShow(show: ShowFrame | null, reducedMotion: boolean) {
    this.room.uniforms.tablePool.value = show?.table ?? 0;
    this.room.uniforms.jarLight.value = show?.jar ?? 0;
    this.room.uniforms.jarTime.value = reducedMotion ? 0 : show?.timeMs ?? 0;
    this.room.uniforms.shelfSway.value = show?.shelf ?? 0;
    this.room.uniforms.handoff.value = show?.handoff ?? -1;
    this.room.uniforms.vine.value = show?.vine ?? 0;
    this.room.uniforms.spool.value = show?.spool ?? 0;
    this.room.uniforms.windowWash.value = show?.windowWash ?? 0;
    this.showPlane.visible = show !== null && show.glass > 0;
    if (!show || !this.showPlane.visible) return;

    const uniform = this.showLighting.uniforms;
    uniform.glassLight.value = show.glass;
    uniform.trumpet.value = show.trumpet;
    uniform.clarinet.value = show.clarinet;
    uniform.goldLight.value = show.amber;
    uniform.purpleLight.value = show.violet;
    uniform.roofLight.value = show.roofs;
    uniform.sweep.value = show.sweep;
    uniform.curtain.value = show.curtain;
    uniform.motion.value = show.motion;
    uniform.slowTime.value = Math.sin(show.timeMs / 480) * show.motion;
    uniform.cloud.value = show.cloud;
    uniform.smoke.value = show.smoke;
    uniform.lantern.value = show.lantern;
    uniform.comet.value = show.comet;
  }

  private updateCue(mesh: Mesh<PlaneGeometry, ShaderMaterial>, strength: number) {
    mesh.material.uniforms.strength.value = strength * 0.92;
    mesh.visible = strength > 0;
  }

  private drawSparks(elapsedMs: number | null, grade: Frame['sparkGrade']) {
    const visible = elapsedMs !== null && elapsedMs >= 0 && elapsedMs < 214;
    const progress = (elapsedMs ?? 0) / 214;
    for (let i = 0; i < this.sparks.length; i += 1) {
      const spark = this.sparks[i];
      spark.visible = visible && (grade === 'perfect' || i % 2 === 0);
      if (!spark.visible) continue;
      const [dx, dy, scale] = sparkPaths[i];
      const travel = 0.84 + (1 - (1 - progress) ** 2) * 1.44;
      const size = Math.max(3, scale * (grade === 'perfect' ? 2.2 : 1.55) - progress * 5);
      const x = 846 + dx * travel;
      const y = 680 + dy * travel + progress ** 2 * 24;
      this.placeArt(spark, x, y, size, size);
      spark.material.opacity = Math.min(1, (1 - progress) * 1.9);
    }
  }

  private glow(x: number, y: number, w: number, h: number, color: string, core: number, strength: number, order: number) {
    const shader = material(glowFragment, {
      glowColor: { value: new Color(color) }, strength: { value: strength }, core: { value: core }, hollow: { value: 0 },
    }, true);
    return this.artPlane(shader, x - w / 2, y - h / 2, w, h, order);
  }

  private place(mesh: Mesh, x: number, y: number, w: number, h: number) {
    mesh.scale.set(w, h, 1);
    mesh.position.set(Math.round(x + w / 2), Math.round(height - y - h / 2), 0);
  }

  private placeArt(mesh: Mesh, x: number, y: number, w: number, h: number) {
    this.place(mesh, x * width / artWidth, y * height / artHeight, w * width / artWidth, h * height / artHeight);
  }

  private artPlane<T extends ShaderMaterial | MeshBasicMaterial>(
    shader: T, x: number, y: number, w: number, h: number, order: number,
  ) {
    return this.plane(shader, x * width / artWidth, y * height / artHeight, w * width / artWidth, h * height / artHeight, order);
  }

  private plane<T extends ShaderMaterial | MeshBasicMaterial>(shader: T, x: number, y: number, w: number, h: number, order: number) {
    const mesh = new Mesh(this.square, shader);
    this.place(mesh, x, y, w, h);
    mesh.renderOrder = order;
    this.scene.add(mesh);
    return mesh;
  }
}
