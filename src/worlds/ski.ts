import { Mesh, MeshBasicMaterial, type Group } from 'three';
import type { WorldFrame } from './types.ts';

// Measure light and displacement on the original projection of the *mesh*.
// The pattern consequently sticks to the slope when the viewer moves.
const projection = `
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  vHill = vec2(835., 470.5) + vec2(1310., -1312.282) * p.xy / max(.1,-p.z);
`;
const curtain = `
  float freeSky = (1.-smoothstep(81.,179.,vHill.y))
                 * smoothstep(340.,500.,vHill.x) * (1.-smoothstep(1250.,1360.,vHill.x));
  vec2 wave = vec2(10.*sin(vHill.y*.021 + uTime*.75 + vHill.x*.009),
                   6.*sin(vHill.x*.012 - uTime*.85)+2.*sin(vHill.x*.031 + uTime*.47));
  transformed.xy += (-p.z/1310.) * freeSky * wave * uMotion;
`;
const night = `
  float cyan = smoothstep(.16,.61,diffuseColor.g) * (1.-smoothstep(.4,.75,diffuseColor.r));
  float stream = .5+.5*sin(vHill.x*.018 + vHill.y*.026 - 1.44*uTime);
  float arc = cyan * (1.-smoothstep(130.,172.,vHill.y));
  diffuseColor.rgb += arc * vec3(.015,.16,.103) * (stream + uHit*.38 + uPulse*.18);
  float star = smoothstep(.68,.95,min(diffuseColor.b, min(diffuseColor.g,diffuseColor.r)));
  diffuseColor.rgb *= 1. + star*.20*sin(uTime*2.+floor(vHill.x/18.));
`;
const powder = `
  // Fast ice flecks cross the near field, broad ribbons move more slowly.
  float nearSnow = smoothstep(454.,850.,vHill.y);
  float along = vHill.x + uTime * (135. + nearSnow*345.);
  float trail = vHill.y - vHill.x*.174;
  vec2 grid = floor(vec2((along+trail*1.7)/65.,trail/3.));
  float hash = fract(52.982*fract(dot(grid,vec2(.06711056,.00583715))));
  float x = fract((along+trail*1.7)/65.);
  float fleck = smoothstep(.966,1.,hash) * (1.-smoothstep(.06,.42,abs(x-.5)));
  float ribbon = sin(along*.014 + trail*.042 + sin(trail*.09));
  diffuseColor.rgb += nearSnow * vec3(.97,.92,1.) *
    (.031*ribbon + fleck*(.36+.18*uHit) + uPulse*.011) * uMotion;
`;
const amber = `
  float hot = smoothstep(.22,.85,diffuseColor.r);
  float phase = .5+.5*cos(uBeat*1.57079633 - floor(vHill.x/55.)*.56);
  diffuseColor.rgb += hot * vec3(.31,.23,.085) *
    (.12+.24*phase+(.23+.55*phase)*uPulse+.45*uHit);
`;

export function animateWorld(scene: Group): (frame: WorldFrame) => void {
  const uniforms = {
    uTime: { value: 0 }, uBeat: { value: 0 }, uPulse: { value: 0 },
    uHit: { value: 0 }, uMotion: { value: 0 },
  };
  const header = `
    varying vec2 vHill;
    uniform float uTime, uBeat, uPulse, uHit, uMotion;
  `;
  // Keep each surface's glTF atlas, sampler, sRGB conversion and depth testing.
  function finish(name: string, effect: string, displacement = '') {
    scene.getObjectByName(name)?.traverse(node => {
      if (!(node instanceof Mesh) || !(node.material instanceof MeshBasicMaterial) || !node.material.map) return;
      const material = node.material.clone();
      material.customProgramCacheKey = () => effect;
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = header + shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n' + projection + displacement);
        shader.fragmentShader = header + shader.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n' + effect);
      };
      node.material = material;
    });
  }

  finish('Aurora', night, curtain);
  finish('Piste', powder);
  for (const name of ['Gable', 'CabinWall', 'Roof', 'Lamp0', 'Lamp1', 'Lamp2', 'Lamp3', 'Lamp4']) {
    finish(name, amber);
  }
  const pines = ['WestPine', 'RightPine', 'BankFir', 'BankFirTwin', 'EastFir', 'CrownFir', 'Juniper']
    .map(name => scene.getObjectByName(name)!);
  const pennants = Array.from({ length: 4 }, (_, i) => scene.getObjectByName('Garland' + i)!);
  const plume = scene.getObjectByName('Smoke')!;
  const scarf = scene.getObjectByName('Scarf')!;

  return ({ time, beat, pulse, hit, progress, reduced }) => {
    const t = reduced ? 0 : time;
    const breeze = reduced ? 0 : .66 + .22 * Math.sin(t * .74) + .12 * progress + .18 * hit;
    uniforms.uTime.value = t;
    uniforms.uBeat.value = reduced ? 0 : beat;
    uniforms.uMotion.value = reduced ? 0 : 1;
    uniforms.uPulse.value = reduced ? 0 : pulse;
    uniforms.uHit.value = reduced ? 0 : hit;
    pines.forEach((tree, i) => {
      tree.rotation.z = breeze * (.009 * Math.sin(t * 1.28 + i) + .003 * Math.sin(t * 2.13 + i * 3));
    });
    // Origins are at the root or base. The chimney stays registered at all times.
    plume.rotation.z = breeze * .083 * Math.sin(t * 1.18);
    plume.scale.x = 1 + breeze * .066 * Math.cos(t * 1.9);
    plume.scale.y = 1 + breeze * .09 * Math.sin(t * .94);
    scarf.rotation.z = breeze * .035 * Math.sin(t * 3.6);
    pennants.forEach((line, i) => {
      line.rotation.x = breeze * .16 * Math.sin(t * 2.17 - i * 1.45);
      line.scale.y = 1 + breeze * .042 * Math.sin(t * 2.6 - i * 1.83);
    });
  };
}
