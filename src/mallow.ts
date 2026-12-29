import { Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import type { Scene, Texture } from 'three';
import { mallowAtlas } from './motion.ts';
import { workshopCell, type WorkshopMove } from './workshop-moves.ts';
import { milkColumns, milkRows, milkWorkshopAt } from './milk-motion.ts';
import type { Cat } from './settings.ts';

const { width, height, left, top, columns, frameCount } = mallowAtlas;
const atlasWidth = width * columns;
const atlasHeight = height * Math.ceil(frameCount / columns);

const vertex = `
  varying vec2 point;
  void main() {
    point = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragment = `
  uniform sampler2D catAtlas;
  uniform vec4 tile;
  uniform float lamp;
  uniform float alphaCutoff;
  varying vec2 point;

  void main() {
    vec4 fur = texture2D(catAtlas, tile.xy + point * tile.zw);
    if (fur.a < alphaCutoff) discard;
    float light = lamp * smoothstep(0.40, 0.96, point.x);
    vec3 warm = fur.rgb * vec3(1.23, 1.04, 0.81) + vec3(0.055, 0.016, 0.0);
    gl_FragColor = vec4(mix(fur.rgb, warm, light * 0.58), fur.a);
    #include <colorspace_fragment>
  }
`;

export class MallowSprite {
  private readonly material = new ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, transparent: true,
    toneMapped: false, depthTest: false, depthWrite: false,
    uniforms: {
      catAtlas: { value: null }, tile: { value: new Vector4() }, lamp: { value: 0 }, alphaCutoff: { value: .5 },
    },
  });
  private frame = -1;
  private cat: Cat = 'mallow';
  private readonly sprite = new Mesh(new PlaneGeometry(width * 2, height * 2), this.material);
  private textures!: Record<'classic' | 'moves' | 'faces', Texture<HTMLImageElement>>;

  constructor(scene: Scene, private stageHeight: number) {
    this.sprite.renderOrder = 4;
    scene.add(this.sprite);
  }

  load(texture: Texture<HTMLImageElement>, moves: Texture<HTMLImageElement>, faces: Texture<HTMLImageElement>, cat: Cat) {
    if (cat === 'mallow' && (texture.image.width !== atlasWidth || texture.image.height !== atlasHeight)) {
      throw new Error('Mallow 图集尺寸与动作帧表不符');
    }
    this.cat = cat;
    this.material.uniforms.alphaCutoff.value = cat === 'milk' ? .045 : .5;
    this.textures = { classic: texture, moves, faces };
    this.frame = -1;
    this.update(0, 0, null);
  }

  update(frame: number, lamp: number, move: WorkshopMove | null) {
    this.material.uniforms.lamp.value = lamp;
    const sprite = this.sprite;
    if (this.cat === 'milk' && !move) {
      const { pose, angle, lift, strike } = milkWorkshopAt(frame);
      if (!strike) {
        if (frame === this.frame) return;
        this.frame = frame;
        this.material.uniforms.catAtlas.value = this.textures.classic;
        // Mirror the desktop idle so the tail stays away from the lamp.
        this.material.uniforms.tile.value.set(
          (pose % milkColumns + 1) / milkColumns, 1 - (Math.floor(pose / milkColumns) + 1) / milkRows,
          -1 / milkColumns, 1 / milkRows,
        );
        sprite.scale.set(1, 1 + lift / (height * 2), 1);
        sprite.rotation.z = angle;
        sprite.position.set(192, this.stageHeight - 166 + lift / 2, 0);
        return;
      }
      move = strike;
    }
    if (move) {
      this.frame = -1;
      const cell = workshopCell(move);
      const c = Math.cos(move.angle), s = Math.sin(move.angle);
      sprite.scale.set(cell.width * cell.size / (width * 2), cell.height * cell.size / (height * 2), 1);
      sprite.rotation.z = move.angle;
      sprite.position.set(206 + cell.x * c - cell.y * s, this.stageHeight - 282 + cell.x * s + cell.y * c, 0);
      this.material.uniforms.catAtlas.value = this.textures[move.sheet];
      this.material.uniforms.tile.value.set(cell.left / 1254, 1 - (cell.top + cell.height) / 1254,
        cell.width / 1254, cell.height / 1254);
      return;
    }
    if (frame === this.frame) return;
    if (this.frame === -1) {
      this.material.uniforms.catAtlas.value = this.textures.classic;
      sprite.scale.set(1, 1, 1);
      sprite.rotation.z = 0;
      sprite.position.set(left + width, this.stageHeight - top - height, 0);
    }
    this.frame = frame;
    const x = (frame % columns) * width;
    const y = Math.floor(frame / columns) * height;
    this.material.uniforms.tile.value.set(
      x / atlasWidth, 1 - (y + height) / atlasHeight,
      width / atlasWidth, height / atlasHeight,
    );
  }
}
