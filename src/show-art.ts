import { CanvasTexture, NearestFilter, SRGBColorSpace } from 'three';

export const workshopLighting = `
  uniform float tablePool;
  uniform float jarLight;
  uniform float jarTime;
  uniform float shelfSway;
  uniform float missLight;
  uniform float handoff;
  uniform float windowWash;

  vec3 lightWorkshop(vec3 room, vec2 art) {
    if (tablePool + jarLight + shelfSway + missLight <= 0.0) return room;
    vec2 p = floor(art / 5.2) * 5.2 + 2.6;
    float desk = smoothstep(686.0, 721.0, p.y) * (1.0 - smoothstep(766.0, 790.0, p.y));
    vec2 pool = (p - vec2(1264.0 - 145.0 * tablePool, 749.0)) / vec2(140.0 + 390.0 * tablePool, 45.0);
    float warmth = (1.0 - smoothstep(0.12, 1.0, length(pool))) * desk * tablePool;
    room += vec3(0.24, 0.082, 0.021) * warmth;
    vec2 spill = (p - vec2(943.0 + (p.y - 737.0) * 1.8, 742.0)) / vec2(265.0, 19.0);
    float reflection = (1.0 - smoothstep(0.14, 1.0, length(spill))) * windowWash * desk;
    room += vec3(0.26, 0.103, 0.032) * reflection;
    if (handoff >= 0.0) {
      vec2 shine = (p - vec2(mix(1078.0, 847.0, handoff), 741.0)) / vec2(76.0, 9.5);
      float band = (1.0 - smoothstep(0.08, 1.0, length(shine))) * smoothstep(0.0, 0.15, handoff)
        * (1.0 - smoothstep(0.65, 1.0, handoff));
      room += vec3(0.47, 0.22, 0.058) * band;
    }

    vec2 contactShade = (p - vec2(848.0, 714.0)) / vec2(146.0, 73.0);
    room *= 1.0 - 0.31 * missLight * (1.0 - smoothstep(0.14, 1.0, length(contactShade)));

    float underShelf = smoothstep(232.0, 244.0, p.y) * (1.0 - smoothstep(297.0, 326.0, p.y));
    float swingX = 148.0 + (p.y - 235.0) * (0.28 + 0.79 * shelfSway);
    float shadow = (1.0 - smoothstep(8.0, 16.0, abs(p.x - swingX))) * underShelf;
    room *= 1.0 - 0.39 * shadow * shelfSway;

    if (jarLight > 0.01 && p.x > 19.0 && p.x < 111.0 && p.y > 337.0 && p.y < 423.0) {
      vec2 glass = (p - vec2(65.0, 383.0)) / vec2(46.0, 50.0);
      float inside = 1.0 - smoothstep(0.78, 1.02, length(glass));
      float stars = 0.0;
      for (int i = 0; i < 7; i++) {
        float id = float(i);
        float t = fract(jarTime * 0.00061 + id * 0.163);
        float x = 38.0 + mod(id * 19.0, 55.0) + sin(t * 6.28 + id) * 7.0;
        vec2 d = abs(p - vec2(x, 414.0 - 62.0 * t));
        float point = step(max(d.x, d.y), 3.3) + 0.6 * step(min(d.x, d.y), 2.3) * step(max(d.x, d.y), 6.2);
        stars = max(stars, point * smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.70, 1.0, t)));
      }
      room = mix(room, vec3(1.0, 0.66, 0.23), min(1.0, stars) * 0.85 * inside * jarLight);
      room += vec3(0.17, 0.057, 0.016) * inside * jarLight;
    }
    float jarReflection = (1.0 - smoothstep(0.15, 1.0, length((p - vec2(67.0, 436.0)) / vec2(59.0, 12.0))));
    room += vec3(0.10, 0.036, 0.008) * jarReflection * jarLight;
    if (p.x > 1000.0 && p.x < 1530.0 && p.y > 289.0 && p.y < 650.0 && jarLight > 0.0) {
      // A handful of pixel-sized motes rise at the edge of the shade.
      for (int i = 0; i < 9; i++) {
        float id = float(i);
        float t = fract(jarTime * 0.00018 + id * 0.313);
        float x = 1265.0 + (mod(id, 2.0) * 2.0 - 1.0) * (129.0 + mod(id * 51.0, 80.0));
        vec2 delta = abs(p - vec2(x + 23.0 * sin(6.283 * t + id), 644.0 - 335.0 * t));
        float fade = sin(3.14159 * t);
        float point = step(max(delta.x, delta.y), 3.2) + 0.1 * max(0.0, 1.0 - length(delta) / 14.0);
        room += vec3(0.78, 0.38, 0.117) * point * fade * jarLight;
      }
    }
    return room;
  }
`;

export const windowShowFragment = `
  uniform sampler2D stillRoom;
  uniform sampler2D instruments;
  uniform sampler2D scenery;
  uniform float glassLight;
  uniform float goldLight;
  uniform float purpleLight;
  uniform float trumpet;
  uniform float clarinet;
  uniform float roofLight;
  uniform float sweep;
  uniform float curtain;
  uniform float motion;
  uniform float slowTime;
  uniform float cloud;
  uniform float smoke;
  uniform float lantern;
  uniform float comet;
  varying vec2 point;

  float band(float value, float start, float end) {
    return step(start, value) * (1.0 - step(end, value));
  }

  float lineDistance(vec2 p, vec2 a, vec2 b) {
    vec2 v = b - a;
    return length(p - a - v * clamp(dot(p - a, v) / dot(v, v), 0.0, 1.0));
  }

  float shaft(vec2 p, vec2 origin, vec2 end, float spread) {
    vec2 axis = end - origin;
    vec2 from = p - origin;
    float t = dot(from, axis) / dot(axis, axis);
    float edge = 11.0 + max(0.0, t) * spread;
    float across = abs(axis.x * from.y - axis.y * from.x) / length(axis);
    float beam = (1.0 - smoothstep(edge * 0.50, edge, across)) * step(0.0, t);
    return beam * smoothstep(0.0, 0.51, t);
  }

  float fleck(vec2 p, vec2 centre, float size) {
    vec2 d = abs(p - centre);
    return step(d.x + d.y * 1.4, size);
  }

  vec4 sceneryTile(vec2 p, vec2 origin, vec2 size, float tile) {
    vec2 local = (p - origin) / size;
    if (min(local.x, local.y) < 0.0 || max(local.x, local.y) >= 1.0) return vec4(0.0);
    return texture2D(scenery, vec2((tile + local.x) / 3.0, 1.0 - local.y));
  }

  vec3 paintedInstrument(vec3 color, vec2 p, vec2 origin, vec2 size, float tile, float strength, vec3 edgeColor) {
    vec2 local = (p - origin) / size;
    if (min(local.x, local.y) < 0.0 || max(local.x, local.y) >= 1.0 || strength <= 0.0) return color;
    vec2 uv = vec2((local.x + tile) * 0.5, 1.0 - local.y);
    vec4 ink = texture2D(instruments, uv);
    float shape = step(0.46, ink.a);
    float top = step(0.46, texture2D(instruments, uv + vec2(0.0, 1.0 / 48.0)).a);
    float left = step(0.46, texture2D(instruments, uv - vec2(1.0 / 128.0, 0.0)).a);
    float rim = max(1.0 - top, 0.62 * (1.0 - left));
    vec3 shadow = mix(vec3(0.022, 0.014, 0.049), edgeColor, max(rim * 0.83, (1.0 - ink.r) * 0.51));
    return mix(color, shadow, strength * shape);
  }

  void main() {
    vec2 art = vec2(348.0 + point.x * 1050.0, (1.0 - point.y) * 505.0);
    vec2 p = floor(art / 5.2) * 5.2 + 2.6;
    vec3 backdrop = texture2D(stillRoom, vec2(art.x / 1672.0, 1.0 - art.y / 941.0)).rgb;
    float columns = band(art.x, 378.0, 601.0) + band(art.x, 627.0, 862.0)
      + band(art.x, 887.0, 1130.0) + band(art.x, 1156.0, 1376.0);
    float rows = band(art.y, 0.0, 53.0) + band(art.y, 79.0, 289.0) + band(art.y, 310.0, 461.0);
    float blue = smoothstep(0.022, 0.116, backdrop.b - 1.08 * max(backdrop.r, backdrop.g));
    float panes = columns * rows * blue;

    float trim = band(p.y, 466.0, 475.0) + band(p.y, 291.0, 296.0);
    trim += band(p.x, 375.0, 381.0) + band(p.x, 1374.0, 1381.0);
    trim = min(1.0, trim) * band(p.x, 374.0, 1385.0) * band(p.y, 55.0, 481.0);
    vec2 shade = (art - vec2(1294.0, 483.0)) / vec2(166.0, 108.0);
    trim *= smoothstep(0.98, 1.06, length(shade));
    float lightEdge = trim * glassLight * 0.60;
    float curtainLight = 0.0;
    vec3 frameColor = vec3(0.42, 0.14, 0.50);
    if (curtain >= 0.0) {
      float fromCenter = abs((p.x - 878.0) / 510.0);
      float sweepCentre = 1.0 - curtain;
      float chase = motion > 0.0 ? 1.0 - smoothstep(0.018, 0.19, abs(fromCenter - sweepCentre)) : 0.52;
      curtainLight = chase * smoothstep(0.0, 0.12, curtain) * (1.0 - smoothstep(0.65, 1.0, curtain));
      lightEdge = trim * max(lightEdge, curtainLight * 0.87);
      frameColor = mix(frameColor, vec3(1.0, 0.62, 0.24), curtainLight);
    }

    if (max(panes, lightEdge) <= 0.0) discard;
    vec3 lit = mix(backdrop, backdrop * vec3(1.11, 0.81, 1.17) + vec3(0.085, 0.015, 0.094), glassLight);
    float sky = smoothstep(0.15, 0.33, backdrop.b)
      * smoothstep(0.07, 0.21, backdrop.b - max(backdrop.r, backdrop.g));
    vec4 upperCloud = sceneryTile(p, vec2(452.0 + 361.0 * cloud, -21.0), vec2(317.0, 107.0), 0.0);
    vec4 farCloud = sceneryTile(p, vec2(825.0 + 257.0 * cloud, 38.0), vec2(294.0, 92.0), 0.0);
    float cloudLight = min(1.0, glassLight * 2.2) * sky;
    lit = mix(lit, upperCloud.rgb, upperCloud.a * cloudLight * 0.77);
    lit = mix(lit, farCloud.rgb, farCloud.a * cloudLight * 0.57);
    if (sky > 0.0 && p.y < 207.0) {
      vec2 cell = floor(p / vec2(103.0, 86.0));
      float seed = fract(dot(cell, vec2(0.371, 0.829)));
      vec2 centre = (cell + 0.2 + 0.6 * fract(seed * vec2(7.3, 5.7))) * vec2(103.0, 86.0);
      vec2 offset = abs(p - centre);
      float blink = clamp(0.52 + 0.47 * slowTime * (seed * 2.0 - 1.0), 0.0, 1.0);
      float star = step(max(offset.x, offset.y), 3.1)
        + step(min(offset.x, offset.y), 2.6) * step(max(offset.x, offset.y), 8.0) * step(0.79, blink);
      lit += vec3(0.65, 0.64, 0.86) * star * blink * sky;
      if (comet >= 0.0) {
        vec2 head = mix(vec2(869.0, 54.0), vec2(473.0, 162.0), comet);
        vec2 d = abs(p - head);
        float tail = lineDistance(p, head, head + vec2(116.0, -32.0));
        float streak = (1.0 - smoothstep(1.4, 4.4, tail)) * (1.0 - smoothstep(0.0, 116.0, d.x));
        float core = step(min(d.x, d.y), 2.8) * step(max(d.x, d.y), 12.0);
        float flash = max(core, streak) + .36 * (1.0 - smoothstep(0.0, 25.0, length(d)));
        lit += vec3(1.0, .79, .41) * flash * sky * smoothstep(0.0, .17, comet) * (1.0 - smoothstep(.77, 1.0, comet));
      }
    }
    if (smoke >= 0.0) {
      vec4 plume = sceneryTile(p, vec2(1012.0 + 20.0 * smoke, 51.0 - 29.0 * smoke), vec2(91.0, 105.0), 1.0);
      float puff = smoothstep(0.0, 0.21, smoke) * (1.0 - smoothstep(0.60, 1.0, smoke));
      lit = mix(lit, plume.rgb, plume.a * puff * sky * min(0.8, roofLight));
    }
    if (lantern >= 0.0) {
      vec4 lights = sceneryTile(p, vec2(724.0 + 359.0 * lantern, 103.0 - 11.0 * lantern), vec2(159.0, 89.0), 2.0);
      lit = mix(lit, lights.rgb, lights.a * sky * min(0.87, roofLight));
    }
    float gold = shaft(p, vec2(461.0, 366.0), vec2(758.0 + slowTime * 15.0, 0.0), 162.0) * goldLight;
    float violet = shaft(p, vec2(1080.0, 410.0), vec2(963.0 + slowTime * 25.0, 0.0), 149.0) * purpleLight;
    lit = mix(lit, vec3(0.93, 0.36, 0.11), gold * 0.63);
    lit = mix(lit, vec3(0.49, 0.18, 0.84), violet * 0.70);
    lit = mix(lit, vec3(0.92, 0.45, 0.19), curtainLight * 0.33 * smoothstep(123.0, 355.0, p.y));

    float roofA = min(lineDistance(p, vec2(702.0, 155.0), vec2(736.0, 94.0)),
      lineDistance(p, vec2(736.0, 94.0), vec2(771.0, 155.0)));
    float roofB = min(lineDistance(p, vec2(976.0, 286.0), vec2(1043.0, 210.0)),
      lineDistance(p, vec2(917.0, 373.0), vec2(973.0, 312.0)));
    float roofC = lineDistance(p, vec2(1169.0, 241.0), vec2(1291.0, 81.0));
    float roofs = (1.0 - smoothstep(1.6, 7.0, min(roofA, min(roofB, roofC)))) * roofLight;
    lit = mix(lit, vec3(0.30, 0.61, 0.96), roofs * 0.72);
    if (sweep >= 0.0) {
      float centre = 383.0 + 1020.0 * sweep;
      float tail = max(0.0, 1.0 - abs(p.x - centre - p.y * 0.22) / 131.0);
      lit = mix(lit, vec3(0.63, 0.52, 0.99), tail * motion * 0.34);
    }

    float lift = slowTime * 7.0;
    float amberDust = fleck(p, vec2(638.0, 146.0 + lift), 5.5) + fleck(p, vec2(657.0, 130.0 + lift), 4.0)
      + fleck(p, vec2(682.0, 168.0 + lift), 6.5) + fleck(p, vec2(712.0, 111.0 - lift), 4.0);
    float violetDust = fleck(p, vec2(1041.0, 98.0 - lift), 4.0) + fleck(p, vec2(1099.0, 166.0 + lift), 6.5)
      + fleck(p, vec2(1088.0, 118.0 - lift), 4.0);
    lit = mix(lit, vec3(1.0, 0.74, 0.35), amberDust * motion * smoothstep(0.36, 0.88, goldLight));
    lit = mix(lit, vec3(0.80, 0.67, 1.0), violetDust * motion * smoothstep(0.40, 0.90, purpleLight));

    lit = paintedInstrument(lit, p, vec2(433.0, 97.0 - 18.0 * goldLight * motion), vec2(168.0, 126.0),
      0.0, trumpet, vec3(0.90, 0.42, 0.17));
    lit = paintedInstrument(lit, p, vec2(941.0 + 13.0 * purpleLight * motion, 88.0), vec2(169.0, 126.0),
      1.0, clarinet, vec3(0.67, 0.41, 0.96));

    float alpha = max(panes, lightEdge);
    gl_FragColor = vec4(mix(lit, frameColor, lightEdge / max(alpha, 0.0001)), alpha);
    #include <colorspace_fragment>
  }
`;

export function makeInstruments(): CanvasTexture {
  const ink = document.createElement('canvas');
  ink.width = 128;
  ink.height = 48;
  const drawing = ink.getContext('2d')!;
  const rect = (x: number, y: number, w: number, h: number) => drawing.fillRect(x, y, w, h);
  function polygon(points: readonly [number, number][]) {
    drawing.beginPath();
    for (const [x, y] of points) drawing.lineTo(x, y);
    drawing.closePath();
    drawing.fill();
  }

  drawing.fillStyle = '#fff';
  rect(6, 22, 40, 5);
  rect(5, 20, 5, 9);
  rect(14, 22, 5, 13);
  rect(16, 31, 31, 5);
  rect(43, 22, 4, 13);
  polygon([[45, 21], [52, 19], [58, 14], [62, 14], [62, 35], [58, 35], [52, 30], [45, 28]]);
  rect(61, 12, 2, 25);
  for (const valve of [24, 30, 36]) {
    rect(valve, 16, 3, 17);
    rect(valve - 1, 14, 5, 3);
  }
  drawing.fillStyle = '#969696';
  rect(53, 22, 6, 2);
  rect(18, 24, 5, 1);

  drawing.translate(64, 0);
  drawing.fillStyle = '#fff';
  polygon([[12, 7], [18, 5], [40, 30], [49, 35], [51, 40], [44, 45], [39, 42], [34, 33], [17, 14]]);
  polygon([[11, 7], [14, 3], [20, 7], [16, 11]]);
  drawing.fillStyle = '#828282';
  for (const [x, y] of [[22, 16], [27, 22], [32, 28], [37, 34]]) {
    rect(x, y, 3, 2);
    rect(x + 2, y - 1, 2, 2);
  }
  rect(43, 39, 5, 2);

  const texture = new CanvasTexture(ink);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}

export function makeWindowScenery(): CanvasTexture {
  const atlas = document.createElement('canvas');
  atlas.width = 192;
  atlas.height = 32;
  const drawing = atlas.getContext('2d')!;
  function rows(x: number, y: number, color: string, spans: readonly [number, number][]) {
    drawing.fillStyle = color;
    spans.forEach(([left, length], index) => drawing.fillRect(x + left, y + index, length, 1));
  }
  rows(0, 8, '#5963ac', [
    [17, 8], [15, 13], [13, 20], [12, 32], [8, 39], [5, 47], [1, 61], [0, 63],
    [0, 62], [3, 59], [6, 50], [11, 40], [18, 24], [25, 13],
  ]);
  rows(0, 9, '#8490c4', [[18, 8], [16, 13], [13, 23], [12, 32], [7, 37], [6, 29], [15, 15]]);
  rows(0, 17, '#6872b6', [[7, 51], [9, 49], [12, 42], [15, 32], [21, 21]]);
  rows(0, 24, '#5b69b0', [[31, 18], [27, 27], [26, 30], [33, 16]]);

  rows(64, 4, '#737eaf', [
    [33, 8], [29, 15], [27, 20], [27, 21], [29, 18], [30, 11], [25, 12],
    [22, 13], [19, 13], [18, 13], [21, 9], [23, 9], [25, 8], [23, 6],
    [19, 10], [16, 10], [15, 11], [16, 8], [19, 6], [20, 7], [21, 6],
    [19, 7], [17, 7], [17, 5], [18, 4], [19, 3],
  ]);
  rows(64, 5, '#929bc3', [[34, 7], [30, 11], [29, 13], [32, 10]]);
  rows(64, 12, '#8b96bc', [[22, 7], [20, 9], [20, 8]]);
  rows(64, 20, '#8790b3', [[17, 6], [16, 7], [17, 5]]);

  function paperLantern(x: number, y: number) {
    rows(x, y, '#362a48', [[4, 1], [4, 1], [2, 5], [1, 7], [0, 9], [0, 9], [0, 9],
      [1, 7], [2, 5], [4, 1], [3, 2], [3, 1]]);
    rows(x, y + 3, '#aa664b', [[2, 5], [1, 7], [1, 7], [1, 7], [2, 5]]);
    rows(x, y + 4, '#e2a36d', [[3, 3], [2, 4], [2, 4], [3, 2]]);
  }
  paperLantern(144, 15);
  paperLantern(162, 10);

  const texture = new CanvasTexture(atlas);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}
