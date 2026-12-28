import {
  Group, Material, Mesh, PerspectiveCamera, Quaternion, Texture, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Sport } from '../sports-rhythm.ts';
import type { WorldFrame } from './types.ts';
import { animateWorld as studio } from './aerobics.ts';
import { animateWorld as slope } from './ski.ts';
import { animateWorld as ocean } from './surf.ts';

// Movement is in the local camera plane. Single-view artwork only covers a small arc.
const rigs = {
  aerobics: { focus: 5.8, x: .16, y: .08, animate: studio },
  ski: { focus: 14, x: .16, y: .07, animate: slope },
  surf: { focus: 7, x: .16, y: .08, animate: ocean },
};
export interface View { x: number; y: number; zoom: number }

const devices = new WeakMap<HTMLCanvasElement, WebGLRenderer>();
function rendererFor(canvas: HTMLCanvasElement) {
  let renderer = devices.get(canvas);
  if (!renderer) {
    const context = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!context) throw new Error('需要 WebGL 2');
    renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: false });
    renderer.setSize(canvas.width, canvas.height, false);
    devices.set(canvas, renderer);
  }
  return renderer;
}

export class SportsWorld {
  private readonly rig;
  private readonly camera = new PerspectiveCamera();
  private readonly position = new Vector3();
  private readonly target = new Vector3();
  private readonly orientation = new Quaternion();
  private readonly update: (frame: WorldFrame) => void;
  private readonly renderer: WebGLRenderer;
  private readonly scene: Group;

  static async load(canvas: HTMLCanvasElement, sport: Sport, data?: ArrayBuffer) {
    const renderer = rendererFor(canvas);
    const loader = new GLTFLoader();
    const asset = data ? await loader.parseAsync(data, '') :
      await loader.loadAsync(`${import.meta.env.BASE_URL}worlds/${sport}.glb`);
    const ref = asset.cameras[0];
    if (!(ref instanceof PerspectiveCamera)) throw new Error('缺少参考相机');
    return new SportsWorld(renderer, sport, asset.scene, ref);
  }

  private constructor(renderer: WebGLRenderer, sport: Sport, scene: Group, ref: PerspectiveCamera) {
    this.scene = scene;
    this.rig = rigs[sport];
    this.renderer = renderer;
    scene.updateMatrixWorld(true);
    ref.getWorldPosition(this.position);
    ref.getWorldQuaternion(this.orientation);
    this.target.set(0, 0, -this.rig.focus).applyQuaternion(this.orientation).add(this.position);
    this.camera.copy(ref, false);
    this.camera.aspect = 16 / 9;
    this.camera.up.set(0, 1, 0).applyQuaternion(this.orientation);
    this.update = this.rig.animate(scene);
  }

  render(frame: WorldFrame, view: View) {
    const { camera, rig, renderer } = this;
    if (renderer.getContext().isContextLost()) return false;
    camera.position.set(view.x * rig.x, view.y * rig.y, 0).applyQuaternion(this.orientation).add(this.position);
    if (view.x === 0 && view.y === 0) camera.quaternion.copy(this.orientation);
    else camera.lookAt(this.target);
    camera.zoom = view.zoom;
    camera.updateProjectionMatrix();
    this.update(frame);
    renderer.render(this.scene, camera);
    return true;
  }

  dispose() {
    const materials = new Set<Material>();
    const textures = new Set<Texture>();
    this.scene.traverse(node => {
      if (!(node instanceof Mesh) && !('geometry' in node && 'material' in node)) return;
      const object = node as Mesh;
      object.geometry.dispose();
      const material = object.material;
      for (const m of Array.isArray(material) ? material : [material]) materials.add(m);
    });
    materials.forEach(material => {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
      material.dispose();
    });
    textures.forEach(texture => {
      texture.dispose();
      if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close();
    });
    this.scene.clear();
    this.renderer.renderLists.dispose();
  }
}
