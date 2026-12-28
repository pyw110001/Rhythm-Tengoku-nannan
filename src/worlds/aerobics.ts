import { Mesh, MeshBasicMaterial, type Group } from 'three';
import type { WorldFrame } from './types.ts';

export function animateWorld(scene: Group): (frame: WorldFrame) => void {
  // Preserve the authored pivots, and give only moving lights a separate tint.
  function part(name: string, tint = false) {
    const node = scene.getObjectByName(name);
    if (!(node instanceof Mesh) || !(node.material instanceof MeshBasicMaterial)) {
      throw new Error('练习室缺少部件 ' + name);
    }
    const material = tint ? node.material.clone() : node.material;
    if (tint) node.material = material;
    return { node, color: material.color, rest: node.position.clone() };
  }
  const ball = part('MirrorBall', true);
  const bulbs = Array.from({ length: 7 }, (_, i) => part('Bulb_' + i, true));
  const ivy = Array.from({ length: 4 }, (_, i) => part('Canopy_' + i));
  const curtains = [part('Velvet_L'), part('Velvet_R')];
  const sky = [part('Vista_West', true), part('Vista_East', true)];
  const speakers = [part('Woofer_0', true), part('Woofer_1', true)];
  const tape = part('TapeDeck', true);
  const tau = Math.PI * 2;
  return ({ time, beat, pulse, hit, progress, reduced }) => {
    const moving = reduced ? 0 : 1;
    const kick = pulse * moving;
    const accent = hit * moving;
    const sun = moving * Math.sin(progress * Math.PI);
    ball.node.rotation.y = moving * (beat * tau / 18 + .08 * Math.sin(time * 1.6));
    ball.color.setRGB(1 + .17 * kick, 1 + .22 * accent, 1 + .2 * kick);
    // Hang the stars from their original eyelets, chasing the beat across the wire.
    bulbs.forEach(({ node, color }, i) => {
      const phase = (beat - i) * tau / 4;
      const light = moving * (.5 + .5 * Math.cos(phase)) ** 4;
      node.rotation.z = moving * .075 * Math.sin(phase + time * .75) + .065 * accent;
      color.setRGB(1 + light * .18, 1 + light * .34 + .23 * accent, 1 + light * .4);
    });
    curtains.forEach(({ node }, i) => {
      node.rotation.z = .008 * moving * Math.sin(time * 1.32 + i * 2.6);
    });
    ivy.forEach(({ node }, i) => {
      node.rotation.z = .0075 * moving * Math.sin(time * 1.28 + i * 1.37);
    });
    sky.forEach(({ node, rest, color }) => {
      node.position.x = rest.x + moving * .011 * Math.sin(time * .44);
      color.setRGB(1 + .08 * sun, 1 + .052 * sun, 1 + .013 * sun);
    });
    speakers.forEach(({ node, rest, color }) => {
      node.position.z = rest.z + .012 * kick;
      node.scale.setScalar(1 + .019 * kick);
      color.setScalar(1 + .34 * kick);
    });
    tape.color.setRGB(1 + accent * .8, 1 + accent * .48, 1 + accent * .65);
  };
}
