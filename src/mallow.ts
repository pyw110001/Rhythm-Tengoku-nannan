import { Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import type { Scene, Texture } from 'three';
import { mallowAtlas } from './motion.ts';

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
  varying vec2 point;

  void main() {
    vec4 fur = texture2D(catAtlas, tile.xy + point * tile.zw);
    if (fur.a < 0.5) discard;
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
      catAtlas: { value: null }, tile: { value: new Vector4() }, lamp: { value: 0 },
    },
  });
  private frame = -1;

  constructor(scene: Scene, stageHeight: number) {
    const sprite = new Mesh(new PlaneGeometry(width * 2, height * 2), this.material);
    sprite.position.set(left + width, stageHeight - top - height, 0);
    sprite.renderOrder = 4;
    scene.add(sprite);
  }

  load(texture: Texture<HTMLImageElement>) {
    if (texture.image.width !== atlasWidth || texture.image.height !== atlasHeight) {
      throw new Error('Mallow 图集尺寸与动作帧表不符');
    }
    this.material.uniforms.catAtlas.value = texture;
    this.update(0, 0);
  }

  update(frame: number, lamp: number) {
    this.material.uniforms.lamp.value = lamp;
    if (frame === this.frame) return;
    this.frame = frame;
    const x = (frame % columns) * width;
    const y = Math.floor(frame / columns) * height;
    this.material.uniforms.tile.value.set(
      x / atlasWidth, 1 - (y + height) / atlasHeight,
      width / atlasWidth, height / atlasHeight,
    );
  }
}
