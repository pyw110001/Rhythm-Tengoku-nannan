import { Mesh, MeshBasicMaterial, DoubleSide, BufferGeometry, Float32BufferAttribute, AdditiveBlending } from 'three';
import type { Group } from 'three';
import type { WorldFrame } from './types.ts';

const { sin, cos, PI } = Math;
const saturate = (v: number) => Math.min(1, Math.max(0, v));

// Projection UVs are fixed to the painted surface. Moving the vertices in world
// space lets the crest roll over the hollow while the far shoreline stays put.
function deform(node: Mesh, mask: (u: number, v: number) => number) {
  const { position, uv } = node.geometry.attributes;
  const base = new Float32Array(position.count * 3);
  const weight = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    base[i * 3] = position.getX(i);
    base[i * 3 + 1] = position.getY(i);
    base[i * 3 + 2] = position.getZ(i);
    weight[i] = mask(uv.getX(i), uv.getY(i));
  }
  const delta = { x: 0, y: 0, z: 0 };
  return (step: (x: number, y: number, z: number, output: typeof delta) => void) => {
    for (let i = 0; i < position.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
      if (weight[i] === 0) continue;
      step(x, y, z, delta);
      position.setXYZ(i, x + weight[i] * delta.x, y + weight[i] * delta.y, z + weight[i] * delta.z);
    }
    position.needsUpdate = true;
  };
}

// Soft radial falloff at the lens. No screen-space flare or extra texture.
function lantern(beacon: Mesh) {
  const vertices: number[] = [], color: number[] = [];
  for (let i = 0; i < 24; i++) {
    const a = i * PI / 12, b = (i + 1) * PI / 12;
    vertices.push(0, 0, 0, cos(a), sin(a), 0, cos(b), sin(b), 0);
    color.push(1, .72, .18, 1, 1, .58, .1, 0, 1, .58, .1, 0);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(color, 4));
  const light = new Mesh(geometry, new MeshBasicMaterial({
    side: DoubleSide, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending,
  }));
  light.name = 'LanternGlow';
  light.position.z = .6;
  beacon.add(light);
  return light;
}

export function animateWorld(scene: Group): (frame: WorldFrame) => void {
  const mesh = (name: string) => scene.getObjectByName(name) as Mesh;
  const sea = deform(mesh('TradeWindSea'), (u, v) =>
    saturate((v - .46) * 3.7) * saturate((u - .1) * 5 + (v - .81) * 6));
  const curl = deform(mesh('HollowBreaker'), (_, v) => saturate((.63 - v) * 3.8));
  const glow = lantern(mesh('Beacon'));
  const school = (prefix: string, size: number) => Array.from({ length: size }, (_, i) => {
    const object = mesh(prefix + i);
    return { object, origin: object.position.clone() };
  });
  const fish = school('ReefFish', 4);
  const petals = school('TropicalPetal', 3);
  const palms = school('PalmLeaf', 3);
  const birds = school('Tern', 2).map(bird => ({
    ...bird, wings: deform(bird.object, () => 1),
  }));
  const turtle = mesh('LagoonTurtle');
  const resting = turtle.position.clone();
  return frame => {
    const amplitude = frame.reduced ? 0 : 1;
    const t = frame.time * amplitude;
    const roll = frame.beat * PI / 2;
    const swell = amplitude * (1 + .28 * frame.pulse + .42 * frame.hit);
    sea((x, _y, z, delta) => {
      const tide = 2.5 * z - .98 * x - 2.6 * t;
      const chop = sin(5.8 * z + 1.9 * x - 3.4 * t);
      delta.y = swell * (.014 * sin(tide) + .006 * chop);
      delta.x = amplitude * (.022 * cos(tide) - .006 * chop);
      delta.z = amplitude * .014 * chop;
    });
    curl((x, y, z, delta) => {
      const arc = roll - .96 * x + .46 * y;
      delta.x = swell * (.064 * sin(arc) + .022 * sin(3.2 * y - 2.1 * t));
      delta.y = swell * (.052 * cos(arc) + .015 * cos(4 * x + 2 * t));
      delta.z = swell * .049 * sin(arc - z * .5);
    });
    for (const [i, { object, origin }] of fish.entries()) {
      const drift = t * (.91 + .12 * i) + i * 1.42;
      object.position.copy(origin);
      object.position.x -= amplitude * (.046 + .004 * i) * sin(drift);
      object.position.y += amplitude * .014 * sin(drift * 2.12 + .68);
      object.rotation.z = amplitude * .061 * cos(drift);
      object.rotation.y = amplitude * .095 * sin(drift * 5.2);
    }
    turtle.position.copy(resting);
    turtle.position.x += .021 * amplitude * sin(t * .97);
    turtle.position.y += .014 * swell * sin(roll);
    turtle.rotation.z = .042 * amplitude * sin(1.9 * t);
    for (const [i, { object, origin, wings }] of birds.entries()) {
      object.position.copy(origin);
      object.position.x += amplitude * 1.92 * sin(.48 * t + i);
      object.position.y += amplitude * .56 * cos(.9 * t + i);
      const flap = amplitude * .15 * sin(3.8 * t + i * 1.75);
      wings((x, _y, _z, delta) => {
        delta.x = 0;
        delta.y = flap * Math.max(0, Math.abs(x) - 1.1);
        delta.z = .18 * delta.y;
      });
    }
    for (const [i, { object }] of palms.entries()) {
      object.rotation.z = .031 * amplitude * sin(1.24 * t + i);
      object.rotation.y = .046 * amplitude * cos(2.31 * t + i * .8);
    }
    for (const [i, { object, origin }] of petals.entries()) {
      object.position.copy(origin);
      object.position.x += .046 * amplitude * cos(t + i * 1.93);
      object.position.y += .031 * swell * sin(roll + i);
      object.rotation.z = .114 * amplitude * sin(t * 2.4 + i);
      object.rotation.x = .29 * amplitude * cos(t * 1.6 + i);
    }
    const sweep = amplitude * Math.max(0, cos(t * 1.92)) ** 10;
    glow.material.opacity = .8 * sweep;
    glow.scale.set(1.3 + 1.1 * sweep, 1.15 + .62 * sweep, 1);
  };
}
