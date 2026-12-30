import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three';

const RINGS = 260;
const SIDES = 40;
const PATH_SAMPLES = 900;
/** Tail beats per second, slowed down to be easy to see. */
const BEATS = 1.1;
const TENTACLE_RINGS = 9;
const WAVES_ON_TAIL = 1.7;
const CROWD = 500;
const CROWD_SEGMENTS = 18;

// The route the head swims, relative to the name's box: x and y run 0 to 1 from
// its top left. z above 0 passes in front of the letters, below 0 behind them.
// It must never cross the openings of "c" and "C": bridging them makes the name
// read as "Vietor" or "Gruz". So it goes over the first and under the second.
// It only crosses in front of the big "V": the slug is nearly as white as the letters,
// so in front of a smaller one it would hide it.
const ROUTE: [number, number, number][] = [
  [-0.03, 0.4, -1],
  [0.12, 0.26, 1],
  [0.25, 0.05, -1],
  [0.4, 0.05, -1],
  [0.53, 0.2, -1],
  [0.65, 0.1, -1],
  [0.8, 0.22, -1],
  [1.02, 0.44, -1],
  [0.9, 0.74, -1],
  [0.7, 0.66, -1],
  [0.54, 0.96, -1],
  [0.36, 1.03, -1],
  [0.2, 0.84, -1],
  [0.05, 0.66, 1],
];

const vertexShader = /* glsl */ `
  // Distance from the head, turn around the body, how slug-like, and eye or not.
  attribute vec4 skin;
  varying vec3 vNormal;
  varying float vDepth;
  varying vec4 vSkin;
  void main() {
    vNormal = normal;
    vDepth = position.z;
    vSkin = skin;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const onWhite = /* glsl */ `
  uniform float canvasBottom;
  uniform vec4 whiteBands;
  float whiteBehind() {
    float y = canvasBottom - gl_FragCoord.y;
    return max(step(whiteBands.x, y) * step(y, whiteBands.y), step(whiteBands.z, y) * step(y, whiteBands.w));
  }
`;

// Flat poster tones instead of smooth shading. Where the slug runs behind the
// name, the letter mask cuts it away so the real page text shows through.
const fragmentShader = /* glsl */ `
  uniform sampler2D letters;
  uniform vec2 maskSize;
  varying vec3 vNormal;
  varying float vDepth;
  varying vec4 vSkin;
  ${onWhite}
  vec3 random(vec2 cell) {
    return fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
  }
  float spots(vec2 p) {
    float covered = 0.0;
    vec2 home = floor(p);
    float soft = length(fwidth(p)) * 0.6;
    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        vec2 cell = home + vec2(float(x), float(y));
        vec3 r = random(vec2(cell.x, mod(cell.y, 5.0)));
        float size = r.z > 0.5 ? 0.12 + 0.3 * (r.z - 0.5) * 2.0 : 0.0;
        float d = length((p - cell - 0.25 - 0.5 * r.xy) * vec2(1.0, 1.15));
        covered = max(covered, size > 0.0 ? 1.0 - smoothstep(size - soft, size + soft, d) : 0.0);
      }
    }
    return covered;
  }
  void main() {
    vec3 n = normalize(vNormal);
    float light = dot(n, normalize(vec3(-0.45, 0.65, 0.62)));
    float edge = fwidth(light);
    float dark = 1.0 - smoothstep(0.12 - edge, 0.12 + edge, light);
    float bright = smoothstep(0.93 - edge, 0.93 + edge, light);

    vec3 slug = mix(vec3(0.87), vec3(0.58), dark);
    slug = mix(slug, vec3(0.04), spots(vSkin.xy) * smoothstep(0.45, 0.6, n.z));
    slug = mix(slug, vec3(1.0), bright);
    float rim = fwidth(n.z);
    // A black outline separates it from the white letters and the white sections.
    slug = mix(vec3(0.04), slug, smoothstep(0.36 - rim, 0.36 + rim, n.z));
    // Eyes are dark dots on pale tips, so they show on black and on white.
    slug = mix(slug, vec3(0.04), vSkin.w * smoothstep(0.75 - rim, 0.75 + rim, n.z));

    // The swimmer is white on black and black on white.
    float paper = whiteBehind();
    vec3 swimmer = mix(vec3(1.0), vec3(0.6), dark);
    swimmer = mix(swimmer, mix(vec3(0.04), vec3(0.3), bright), paper);
    vec3 color = mix(swimmer, slug, vSkin.z);

    // The mask only covers the opening, measured in page pixels from the top.
    float fromTop = canvasBottom - gl_FragCoord.y;
    vec2 at = vec2(gl_FragCoord.x, maskSize.y - fromTop) / maskSize;
    float letter = texture2D(letters, at).a * step(0.0, at.y);
    float alpha = 1.0 - letter * step(vDepth, 0.0);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(color * alpha, alpha);
  }
`;

const crowdVertexShader = /* glsl */ `
  attribute vec4 swimmer;
  attribute float seed;
  uniform float time;
  void main() {
    float back = position.x;
    float head = 0.13 * sqrt(max(0.0, 1.0 - pow((back - 0.16) / 0.16, 2.0)));
    float tail = back > 0.16 ? mix(0.045, 0.012, back) : 0.0;
    float wiggle = sin(back * 7.0 - time * 8.0 + seed * 6.28) * 0.13 * back;
    vec2 p = vec2(0.5 - back, position.y * max(head, tail) + wiggle) * swimmer.w;
    float c = cos(swimmer.z);
    float s = sin(swimmer.z);
    vec2 at = swimmer.xy + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 0.0, 1.0);
  }
`;

const crowdFragmentShader = /* glsl */ `
  ${onWhite}
  void main() {
    gl_FragColor = vec4(vec3(mix(1.0, 0.04, whiteBehind())), 1.0);
  }
`;

/** A soft tube whose rings are moved every frame. */
function createTube(rings: number, material: ShaderMaterial) {
  const positions = new Float32Array(rings * SIDES * 3);
  const normals = new Float32Array(rings * SIDES * 3);
  const skins = new Float32Array(rings * SIDES * 4);
  const indices: number[] = [];
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j;
      const b = i * SIDES + ((j + 1) % SIDES);
      indices.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
  }
  const geometry = new BufferGeometry();
  const attributes = [
    new BufferAttribute(positions, 3),
    new BufferAttribute(normals, 3),
    new BufferAttribute(skins, 4),
  ];
  geometry.setAttribute('position', attributes[0]);
  geometry.setAttribute('normal', attributes[1]);
  geometry.setAttribute('skin', attributes[2]);
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;

  const tangent = new Vector3();
  const side = new Vector3();
  const up = new Vector3();
  const towardViewer = new Vector3(0, 0, 1);

  /** `skin` gives distance along the body, how slug-like, and eye or not, per ring. */
  function shape(centers: Vector3[], radii: ArrayLike<number>, skin: (i: number) => [number, number, number]) {
    for (let i = 0; i < rings; i++) {
      const before = Math.max(0, i - 1);
      const after = Math.min(rings - 1, i + 1);
      tangent.subVectors(centers[before], centers[after]);
      const step = tangent.length() || 1;
      tangent.divideScalar(step);
      side.crossVectors(tangent, towardViewer).normalize();
      up.crossVectors(side, tangent);
      // Tilt the normals where the shape swells, so it looks round.
      const slope = Math.max(-3, Math.min(3, (radii[after] - radii[before]) / step));
      const scale = 1 / Math.hypot(1, slope);
      const [distance, slug, eye] = skin(i);
      const c = centers[i];
      for (let j = 0; j < SIDES; j++) {
        const angle = (j / SIDES) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const v = i * SIDES + j;
        const nx = side.x * cos + up.x * sin;
        const ny = side.y * cos + up.y * sin;
        const nz = side.z * cos + up.z * sin;
        normals[v * 3] = (nx + tangent.x * slope) * scale;
        normals[v * 3 + 1] = (ny + tangent.y * slope) * scale;
        normals[v * 3 + 2] = (nz + tangent.z * slope) * scale;
        positions[v * 3] = c.x + nx * radii[i];
        positions[v * 3 + 1] = c.y + ny * radii[i];
        positions[v * 3 + 2] = c.z + nz * radii[i];
        skins[v * 4] = distance;
        skins[v * 4 + 1] = (1 - cos) * 1.6;
        skins[v * 4 + 2] = slug;
        skins[v * 4 + 3] = eye;
      }
    }
    for (const attribute of attributes) attribute.needsUpdate = true;
  }

  return { mesh, shape };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Evenly spaced copies of a hand-made path, with its sharp corners slightly rounded. */
function evenPath(raw: Vector3[], count = 500) {
  const lengths = [0];
  for (let i = 1; i < raw.length; i++) lengths.push(lengths[i - 1] + raw[i].distanceTo(raw[i - 1]));
  const length = lengths[lengths.length - 1];
  const even: Vector3[] = [];
  let j = 1;
  for (let i = 0; i < count; i++) {
    const d = (i / (count - 1)) * length;
    while (j < raw.length - 1 && lengths[j] < d) j++;
    const span = lengths[j] - lengths[j - 1] || 1;
    even.push(new Vector3().lerpVectors(raw[j - 1], raw[j], (d - lengths[j - 1]) / span));
  }
  const points = even.map((_, i) => {
    const r = Math.min(5, i, count - 1 - i);
    const sum = new Vector3();
    for (let k = i - r; k <= i + r; k++) sum.add(even[k]);
    return sum.divideScalar(2 * r + 1);
  });
  return { points, length };
}

type EvenPath = ReturnType<typeof evenPath>;

function along(path: EvenPath, t: number, out: Vector3) {
  const at = clamp01(t) * (path.points.length - 1);
  const i = Math.min(path.points.length - 2, Math.floor(at));
  return out.lerpVectors(path.points[i], path.points[i + 1], at - i);
}

/** One shape the line takes. `s` runs from 0 at the head to 1 at the tip of the tail. */
interface Pose {
  /** Where this shape is centered on the page, in pixels from the top. */
  anchor: number;
  /** How far from the pointer it reacts. */
  reach: number;
  /** 1 for a slug, 0 for a sperm cell. */
  slug: number;
  /** Body length and thickness in pixels. */
  length: number;
  size: number;
  place(s: number, out: Vector3): void;
  radius(s: number): number;
}

export interface LivingLineElements {
  canvas: HTMLCanvasElement;
  /** Everything the line can swim over. All positions are measured from its top left. */
  world: HTMLElement;
  opening: HTMLElement;
  name: HTMLElement;
  intro: HTMLElement;
  /** The empty band where the swimmer goes. */
  water: HTMLElement;
  /** The two white sections, where the swimmers turn black. */
  whiteSections: HTMLElement[];
  crowd: HTMLElement;
  crowdTitle: HTMLElement;
  screen: HTMLElement;
  places: HTMLElement[];
  sound: HTMLElement;
  flourish: HTMLElement;
}

export interface LivingLine {
  readonly moving: boolean;
  setMoving(moving: boolean): void;
}

export function createLivingLine(elements: LivingLineElements): LivingLine {
  const { canvas, world, opening, name, water } = elements;
  const canvasBottom = { value: 0 };
  const whiteBands = { value: new Vector4(-1, -1, -1, -1) };
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0, 0);

  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 0, -1, -2000, 2000);

  const maskCanvas = document.createElement('canvas');
  let mask = new CanvasTexture(maskCanvas);
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    premultipliedAlpha: true,
    uniforms: {
      letters: { value: mask },
      maskSize: { value: new Vector2(1, 1) },
      canvasBottom,
      whiteBands,
    },
  });

  const body = createTube(RINGS, material);
  scene.add(body.mesh);
  // Two long tentacles with eyes, and two short ones below them.
  const tentacles = [-1, 1, -1, 1].map((sideways, i) => {
    const tube = createTube(TENTACLE_RINGS, material);
    scene.add(tube.mesh);
    return {
      ...tube,
      sideways,
      long: i < 2,
      centers: Array.from({ length: TENTACLE_RINGS }, () => new Vector3()),
      radii: new Float32Array(TENTACLE_RINGS),
    };
  });

  // The crowd: small flat swimmers, one per person.
  const crowdGeometry = new InstancedBufferGeometry();
  const ribbon: number[] = [];
  const ribbonIndex: number[] = [];
  for (let i = 0; i <= CROWD_SEGMENTS; i++) {
    const back = i / CROWD_SEGMENTS;
    ribbon.push(back, 1, 0, back, -1, 0);
    if (i < CROWD_SEGMENTS) {
      const k = i * 2;
      ribbonIndex.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  crowdGeometry.setAttribute('position', new BufferAttribute(new Float32Array(ribbon), 3));
  crowdGeometry.setIndex(ribbonIndex);
  const crowdSwimmers = new InstancedBufferAttribute(new Float32Array(CROWD * 4), 4);
  crowdGeometry.setAttribute('swimmer', crowdSwimmers);
  crowdGeometry.setAttribute(
    'seed',
    new InstancedBufferAttribute(Float32Array.from({ length: CROWD }, (_, i) => (i * 0.618) % 1), 1),
  );
  const crowdTime = { value: 0 };
  const crowdMesh = new Mesh(
    crowdGeometry,
    new ShaderMaterial({
      vertexShader: crowdVertexShader,
      fragmentShader: crowdFragmentShader,
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
      uniforms: { time: crowdTime, canvasBottom, whiteBands },
    }),
  );
  crowdMesh.frustumCulled = false;
  crowdMesh.visible = false;
  scene.add(crowdMesh);

  const centers = Array.from({ length: RINGS }, () => new Vector3());
  const radii = new Float32Array(RINGS);
  const blurred = new Float32Array(RINGS * 3);
  const next = new Vector3();
  const pathPoint = new Vector3();
  const pathAhead = new Vector3();
  const tangent = new Vector3();
  const side = new Vector3();
  const towardViewer = new Vector3(0, 0, 1);

  let path: Vector3[] = [];
  let pathLength = 1;
  let introTop = 0;
  let fontSize = 100;
  let ratio = 1;
  let canvasHeight = 1;
  let screenHeight = 1;
  let worldTop = 0;
  let worldHeight = 1;
  const crowdArea = { x: 0, y: 0, width: 1, height: 1 };
  let poses: Pose[] = [];
  // Blocks of text between the shapes, and the clear channel beside or between columns.
  let texts: { top: number; bottom: number; margin: number; channel: number }[] = [];
  let researchEnd = { arriving: 0, leaving: 0 };
  const swimmer = { headX: 0, y: 0, length: 1, headRadius: 1 };

  let moving = false;
  let frame = 0;
  let previous = 0;
  // A fixed starting moment, so the still version is always the same good pose.
  let time = 5.2;
  let beatPhase = 0.6;
  // Which pose the line is in. 1.5 is halfway between the second and the third.
  let journey = 0;

  const pointer = new Vector2(-9999, -9999);
  const pull = new Vector2(-9999, -9999);
  let pullStrength = 0;
  let pointerInside = false;

  const scrolled = () => window.scrollY - worldTop;

  function journeyTarget() {
    const middle = scrolled() + window.innerHeight / 2;
    for (let i = poses.length - 2; i >= 0; i--) {
      const from = poses[i].anchor;
      if (middle < from) continue;
      // Hold each shape for a moment before leaving and after arriving.
      return i + clamp01(((middle - from) / (poses[i + 1].anchor - from) - 0.12) / 0.76);
    }
    return 0;
  }

  function samplePath(distance: number, out: Vector3) {
    const wrapped = ((distance % pathLength) + pathLength) % pathLength;
    const at = (wrapped / pathLength) * PATH_SAMPLES;
    const i = Math.floor(at) % PATH_SAMPLES;
    return out.lerpVectors(path[i], path[(i + 1) % PATH_SAMPLES], at - Math.floor(at));
  }

  function drawLetterMask(origin: DOMRect) {
    const box = opening.getBoundingClientRect();
    maskCanvas.width = Math.round(box.width * ratio);
    maskCanvas.height = Math.round(box.height * ratio);
    const ctx = maskCanvas.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const style = getComputedStyle(name);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const ascent = ctx.measureText('V').fontBoundingBoxAscent;
    const range = document.createRange();
    // Letters are placed one at a time from their real positions on the page.
    for (const span of name.querySelectorAll('span')) {
      const text = span.firstChild!;
      for (let i = 0; i < text.textContent!.length; i++) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const letter = range.getBoundingClientRect();
        ctx.fillText(
          text.textContent![i],
          letter.left - origin.left,
          letter.top - origin.top + ascent,
        );
      }
    }
    mask.dispose();
    mask = new CanvasTexture(maskCanvas);
    mask.generateMipmaps = false;
    mask.minFilter = LinearFilter;
    material.uniforms.letters.value = mask;
    material.uniforms.maskSize.value.set(maskCanvas.width, maskCanvas.height);
  }

  function layout() {
    const width = world.clientWidth;
    canvasHeight = canvas.clientHeight;
    screenHeight = canvasHeight / 1.3;
    ratio = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, canvasHeight, false);
    camera.right = width;

    const origin = world.getBoundingClientRect();
    worldTop = origin.top + window.scrollY;

    const box = name.getBoundingClientRect();
    fontSize = parseFloat(getComputedStyle(name).fontSize);
    const curve = new CatmullRomCurve3(
      ROUTE.map(
        ([x, y, z]) =>
          new Vector3(
            box.left - origin.left + x * box.width,
            -(box.top - origin.top + y * box.height),
            z * fontSize * 0.3,
          ),
      ),
      true,
      'centripetal',
    );
    curve.arcLengthDivisions = 600;
    pathLength = curve.getLength();
    path = curve.getSpacedPoints(PATH_SAMPLES).slice(0, PATH_SAMPLES);

    const area = (element: HTMLElement) => {
      const b = element.getBoundingClientRect();
      const left = b.left - origin.left;
      const top = b.top - origin.top;
      return {
        left,
        top,
        width: b.width,
        height: b.height,
        x: left + b.width / 2,
        y: -(top + b.height / 2),
        middle: top + b.height / 2,
      };
    };
    worldHeight = origin.height;
    introTop = area(elements.intro).top;

    const waterArea = area(water);
    swimmer.length = waterArea.width * 0.9;
    swimmer.headX = waterArea.left + waterArea.width * 0.96;
    swimmer.y = waterArea.y;
    swimmer.headRadius = Math.min(38, Math.max(12, swimmer.length * 0.036));

    const [first, second] = elements.whiteSections.map(area);
    whiteBands.value
      .set(first.top, first.top + first.height, second.top, second.top + second.height)
      .multiplyScalar(ratio);
    const crowd = area(elements.crowd);
    Object.assign(crowdArea, crowd);

    texts = [...world.querySelectorAll<HTMLElement>('.story')].map((story) => {
      const box = area(story);
      const lead = area(story.children[0] as HTMLElement);
      const body = area(story.children[1] as HTMLElement);
      const columns = body.left > lead.left + 1;
      return {
        top: box.top,
        bottom: box.top + box.height,
        margin: parseFloat(getComputedStyle(story).paddingTop) * 0.8,
        channel: columns ? (lead.left + lead.width + body.left) / 2 : width - 7,
      };
    });

    const introBox = area(elements.intro);
    const introEdge = introBox.left + introBox.width + fontSize * 0.2;
    // The swimmer opens out below the research heading, so on the way in only the
    // heading is in its way. On phones it then has to pass the text below it.
    const belowHeading = waterArea.top + waterArea.height * 0.3;
    const sideBySide = texts[0].channel < width * 0.9;
    researchEnd = {
      arriving: belowHeading,
      leaving: sideBySide ? belowHeading : texts[0].bottom,
    };
    texts.unshift({
      top: introBox.top - 70,
      // Reaches into the next block, so there is no gap to swing out into.
      bottom: texts[0].top + texts[0].margin + 70,
      margin: 70,
      channel: introEdge < width * 0.8 ? introEdge : width - 7,
    });

    // The crowd is the same black as its heading, so it goes around that too.
    const heading = document.createRange();
    heading.selectNodeContents(elements.crowdTitle);
    const words = heading.getBoundingClientRect();
    const wordsEnd = words.right - origin.left + 50;
    texts.push({
      top: words.top - origin.top - 60,
      bottom: words.bottom - origin.top + 10,
      margin: 50,
      channel: wordsEnd < width * 0.8 ? wordsEnd : width - 7,
    });

    const rope = Math.min(24, Math.max(9, width * 0.017));
    poses = [
      {
        anchor: area(opening).middle,
        reach: fontSize * 0.7,
        place: placeStrand,
        radius: slugRadius,
        slug: 1,
        length: strandLength(),
        size: slugSize(),
      },
      {
        anchor: waterArea.middle,
        reach: swimmer.length * 0.14,
        place: placeSwimmer,
        radius: swimmerRadius,
        slug: 0,
        length: swimmer.length,
        size: swimmer.headRadius,
      },
      {
        // The line hands over to the crowd, so here it shrinks to nothing.
        anchor: crowd.middle,
        reach: 1,
        place: (s, out) =>
          out.set(crowd.x + (0.5 - s) * crowd.width * 0.7, crowd.y + Math.sin(s * 9) * 30, 0),
        radius: () => 0,
        slug: 0,
        length: swimmer.length,
        size: 0,
      },
      screenPose(area(elements.screen), rope),
      flightPose(elements.places.map(area), rope),
      soundPose(area(elements.sound), rope),
      flourishPose(area(elements.flourish), rope),
    ];
    const last = poses[poses.length - 1];
    last.anchor = Math.min(last.anchor, worldHeight - window.innerHeight / 2);

    drawLetterMask(origin);
    journey = moving ? journeyTarget() : Math.round(journeyTarget());
    draw();
  }

  type Area = { left: number; top: number; width: number; height: number; x: number; y: number; middle: number };

  const ropeRadius = (rope: number, length: number) => (s: number) => {
    const tip = Math.min(1, (s * length) / (rope * 2));
    const end = Math.sqrt(Math.min(1, ((1 - s) * length) / (rope * 8)));
    return rope * Math.sqrt(1 - (1 - tip) * (1 - tip)) * (0.3 + 0.7 * Math.pow(1 - s, 0.7)) * end;
  };

  /** Swims around the edge of the product screen like a picture frame. */
  function screenPose(box: Area, rope: number): Pose {
    const corner = Math.min(box.width, box.height) * 0.09;
    const halfWidth = box.width / 2 - corner;
    const halfHeight = box.height / 2 - corner;
    const raw: Vector3[] = [];
    for (const [cx, cy, start] of [
      [1, 1, 0],
      [-1, 1, 1],
      [-1, -1, 2],
      [1, -1, 3],
    ]) {
      for (let k = 0; k <= 12; k++) {
        const angle = (start + k / 12) * (Math.PI / 2);
        raw.push(
          new Vector3(
            box.x + cx * halfWidth + Math.cos(angle) * corner,
            box.y + cy * halfHeight + Math.sin(angle) * corner,
            0,
          ),
        );
      }
    }
    raw.push(raw[0].clone());
    const edge = evenPath(raw);
    return {
      anchor: box.middle,
      reach: box.width * 0.12,
      place(s, out) {
        const lap = time * 0.045 - s * 0.94;
        along(edge, lap - Math.floor(lap), out);
        const wobble = Math.sin(s * 60 - time * 4) * rope * 0.35 * smooth(Math.min(1, s * 4));
        out.x += wobble * 0.7;
        out.y += wobble * 0.7;
      },
      radius: ropeRadius(rope, edge.length),
      slug: 1,
      length: edge.length,
      size: rope,
    };
  }

  /** Hops from place to place like a plane on a map. */
  function flightPose(stops: Area[], rope: number): Pose {
    const raw: Vector3[] = [];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      const height = Math.abs(b.x - a.x) * 0.62;
      for (let k = 0; k <= 40; k++) {
        const t = k / 40;
        raw.push(new Vector3(mix(a.x, b.x, t), mix(a.y, b.y, t) + 4 * t * (1 - t) * height, 0));
      }
    }
    raw.reverse();
    const route = evenPath(raw);
    return {
      anchor: stops[0].middle - (stops[1].x - stops[0].x) * 0.3,
      reach: (stops[1].x - stops[0].x) * 0.35,
      place(s, out) {
        along(route, s, out);
        out.y += Math.sin(s * 34 - time * 3) * rope * 0.3;
      },
      radius: ropeRadius(rope * 0.85, route.length),
      slug: 1,
      length: route.length,
      size: rope * 0.85,
    };
  }

  function soundPose(box: Area, rope: number): Pose {
    return {
      anchor: box.middle,
      reach: box.width * 0.1,
      place(s, out) {
        const swell = 0.35 + 0.65 * Math.abs(Math.sin(s * 8 + time * 0.9) * Math.cos(s * 3.1 - time * 0.5));
        const height = box.height * 0.42 * Math.sin(Math.PI * s) * swell;
        out.set(box.left + box.width * (1 - s), box.y + Math.sin(s * 56 - time * 5) * height, 0);
      },
      radius: ropeRadius(rope * 0.65, box.width * 2),
      slug: 1,
      length: box.width * 2,
      size: rope * 0.65,
    };
  }

  /** Loops like the end of a signature. */
  function flourishPose(box: Area, rope: number): Pose {
    const raw: Vector3[] = [];
    const loop = Math.min(box.height * 0.36, box.width * 0.17);
    // Starts and stops just short of the ends, where the loops shrink to a point.
    for (let k = 16; k <= 382; k++) {
      const t = k / 400;
      const turn = t * Math.PI * 2 * 4;
      const size = loop * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), 0.8);
      raw.push(
        new Vector3(
          box.left + loop * 0.5 + t * (box.width - loop) - Math.sin(turn) * size,
          box.y - Math.cos(turn) * size,
          Math.sin(turn) * rope * 3,
        ),
      );
    }
    raw.reverse();
    const stroke = evenPath(raw);
    return {
      anchor: box.middle,
      reach: loop * 0.8,
      place(s, out) {
        along(stroke, s, out);
        out.y += Math.sin(s * 26 - time * 2.5) * rope * 0.45;
      },
      radius: ropeRadius(rope, stroke.length),
      slug: 1,
      length: stroke.length,
      size: rope,
    };
  }

  const strandLength = () => pathLength * 0.29;
  const slugSize = () => fontSize * 0.115;

  function placeStrand(s: number, out: Vector3) {
    const at = (time * 0.17 + 1.5) * fontSize - s * strandLength();
    samplePath(at, pathPoint);
    samplePath(at + 4, pathAhead);
    tangent.subVectors(pathAhead, pathPoint).normalize();
    side.crossVectors(tangent, towardViewer).normalize();
    // The beat travels from head to tail and grows on the way.
    const sway = smooth(Math.min(1, s / 0.35)) * fontSize * 0.04;
    const phase = ((s * strandLength()) / (fontSize * 0.9)) * Math.PI * 2 - time * 2;
    out.copy(pathPoint).addScaledVector(side, Math.sin(phase) * sway);
    out.z += Math.cos(phase) * sway * 0.4;

    // Ease off before touching the intro below the name.
    const room = out.y + introTop - fontSize * 0.15 - 8;
    const softness = fontSize * 0.06;
    if (room < softness) out.y += softness * Math.exp(room / softness - 1) - room;
  }

  function placeSwimmer(s: number, out: Vector3) {
    const height = (0.62 * swimmer.length) / WAVES_ON_TAIL / (Math.PI * 2);
    const phase = s * WAVES_ON_TAIL * Math.PI * 2 - beatPhase;
    const sway = height * mix(0.12, 1, smooth(Math.min(1, s / 0.45)));
    out.set(
      swimmer.headX - s * swimmer.length,
      swimmer.y + Math.sin(phase) * sway,
      Math.cos(phase) * sway * 0.3,
    );
  }

  /** A slug: blunt head, narrower neck, a hump over the shoulders, a pointed tail. */
  function slugRadius(s: number) {
    const size = slugSize();
    const tip = Math.min(1, (s * strandLength()) / (size * 1.1));
    const hump = Math.exp(-Math.pow((s - 0.32) / 0.14, 2));
    const tail = Math.sqrt(1 - Math.pow(clamp01((s - 0.35) / 0.65), 1.7));
    return size * Math.sqrt(1 - (1 - tip) * (1 - tip)) * (0.76 + 0.3 * hump) * tail;
  }

  /** Radius of the swimmer: an oval head, then a thin tail. */
  function swimmerRadius(s: number) {
    const d = s * swimmer.length;
    const r = swimmer.headRadius;
    const half = r * 1.6;
    const oval = d < half * 2 ? r * Math.sqrt(Math.max(0, 1 - Math.pow((d - half) / half, 2))) : 0;
    const tail = d > half ? r * (0.07 + 0.27 * Math.pow(1 - s, 0.9)) : 0;
    return Math.max(oval, tail);
  }

  /** How firmly a block of text pushes things at this height aside, from 0 to 1. */
  const pushAside = (text: (typeof texts)[number], y: number) =>
    smooth(clamp01(Math.min(-y - text.top, text.bottom + y) / text.margin));

  /** Keeps anything passing a block of text in the clear channel next to it. */
  function besideText(x: number, y: number, looseness = 0) {
    for (const text of texts) x = mix(x, text.channel + looseness, pushAside(text, y));
    return x;
  }

  /** Part way between two shapes the line folds over itself. Averaging neighbors opens the folds. */
  function untangle(progress: number, most: number) {
    const reach = Math.round(most * Math.sin(progress * Math.PI));
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < RINGS; i++) {
        // The window shrinks near both ends so the tips stay where they are.
        const r = Math.min(reach, i, RINGS - 1 - i);
        let x = 0;
        let y = 0;
        let z = 0;
        for (let j = i - r; j <= i + r; j++) {
          x += centers[j].x;
          y += centers[j].y;
          z += centers[j].z;
        }
        const n = 2 * r + 1;
        blurred[i * 3] = x / n;
        blurred[i * 3 + 1] = y / n;
        blurred[i * 3 + 2] = z / n;
      }
      for (let i = 0; i < RINGS; i++) centers[i].fromArray(blurred, i * 3);
    }
  }

  function drawCrowd() {
    const here = 1 - Math.abs(journey - 2);
    crowdMesh.visible = here > 0.02;
    if (!crowdMesh.visible) return;
    crowdTime.value = time;
    const size = clamp01(here / 0.45);
    const spread = smooth(clamp01((here - 0.15) / 0.85));
    const length = Math.min(46, Math.sqrt((crowdArea.width * crowdArea.height) / CROWD) * 0.95);
    for (let i = 0; i < CROWD; i++) {
      // A slow whirlpool, evenly filled.
      const ring = Math.sqrt(0.05 + (0.95 * i) / CROWD);
      const angle = i * 2.399963 + time * 0.07;
      const homeX = crowdArea.x + Math.cos(angle) * ring * crowdArea.width * 0.48;
      const homeY = crowdArea.y + Math.sin(angle) * ring * crowdArea.height * 0.48;
      const facing = Math.atan2(
        Math.cos(angle) * crowdArea.height,
        -Math.sin(angle) * crowdArea.width,
      );
      const start = centers[(i * 97) % RINGS];
      let x = mix(start.x, homeX, spread);
      let y = mix(start.y, homeY, spread);
      const dx = x - pull.x;
      const dy = y - pull.y;
      const push = Math.exp(-(dx * dx + dy * dy) / 9000) * pullStrength * 60;
      const distance = Math.hypot(dx, dy) || 1;
      x += (dx / distance) * push;
      y += (dy / distance) * push;
      x = besideText(x, y, ((i % 9) - 4) * Math.min(3, crowdArea.width / 400));
      // Only a few squeeze past the text. The rest wait, so the channel never clogs.
      const squeeze = i % 8 ? 1 - Math.max(...texts.map((text) => pushAside(text, y))) : 1;
      crowdSwimmers.setXYZW(i, x, y, facing, length * size * squeeze);
    }
    crowdSwimmers.needsUpdate = true;
  }

  function drawTentacles(size: number, slug: number) {
    tangent.subVectors(centers[0], centers[14]).normalize();
    side.crossVectors(tangent, towardViewer).normalize();
    for (const [n, tentacle] of tentacles.entries()) {
      tentacle.mesh.visible = slug > 0.05;
      if (!tentacle.mesh.visible) continue;
      const { long, sideways } = tentacle;
      const length = size * (long ? 2 : 0.95) * slug;
      const spread = (long ? 0.5 : 0.95) + Math.sin(time * 1.7 + n * 2.1) * 0.1;
      for (let i = 0; i < TENTACLE_RINGS; i++) {
        const t = 1 - i / (TENTACLE_RINGS - 1);
        const bend = spread * (0.55 + 0.45 * t);
        tentacle.centers[i]
          .copy(centers[0])
          .addScaledVector(tangent, -size * 0.55 + Math.cos(bend) * length * t)
          .addScaledVector(side, sideways * (size * (long ? 0.28 : 0.42) + Math.sin(bend) * length * t));
        // A small bulb at the tip, then an even stalk.
        const bulb = long ? 0.26 : 0.15;
        const stalk = 0.13;
        tentacle.radii[i] =
          size * slug * (i === 0 ? 0.02 : i === 1 ? bulb : i === 2 ? bulb * 0.95 : stalk + 0.05 * (1 - t));
      }
      tentacle.shape(tentacle.centers, tentacle.radii, (i) => [0.02, 1, long && i < 3 ? 1 : 0]);
    }
  }

  function draw() {
    // The canvas moves with the page and is redrawn in place, so the line stays
    // locked to the text even when scrolling runs ahead of drawing.
    const furthest = Math.max(0, worldHeight - canvasHeight);
    const top = Math.round(Math.min(furthest, Math.max(0, scrolled() - screenHeight * 0.15)));
    canvas.style.transform = `translateY(${top}px)`;
    camera.top = -top;
    camera.bottom = -(top + canvasHeight);
    camera.updateProjectionMatrix();
    canvasBottom.value = Math.round((top + canvasHeight) * ratio);

    const from = Math.min(poses.length - 2, Math.floor(journey));
    const progress = journey - from;
    texts[1].bottom = from === 0 ? researchEnd.arriving : researchEnd.leaving;
    const a = poses[from];
    const b = poses[from + 1];

    for (let i = 0; i < RINGS; i++) {
      const s = Math.pow(i / (RINGS - 1), 1.35);
      const c = centers[i];
      // The head leaves first and the tail follows.
      const t = smooth(clamp01(progress * 1.6 - s * 0.6));
      a.place(s, c);
      if (t > 0) c.lerp((b.place(s, next), next), t);
      radii[i] = mix(a.radius(s), b.radius(s), t);

      const dx = pull.x - c.x;
      const dy = pull.y - c.y;
      const reach = mix(a.reach, b.reach, t);
      const near = Math.exp(-(dx * dx + dy * dy) / (reach * reach)) * pullStrength * 0.4;
      c.x += dx * near;
      c.y += dy * near;
    }
    if (progress > 0.001 && progress < 0.999) {
      untangle(progress, 26);
      // Fades in and out, because the swimmer itself lives beside the text.
      const detour = smooth(clamp01(Math.min(progress, 1 - progress) * 5));
      for (const c of centers) c.x = mix(c.x, besideText(c.x, c.y), detour);
      untangle(progress, 7);
    }
    drawCrowd();

    // Out of the crowd it comes back as a slug right away.
    const slugBefore = from === 2 ? 1 : a.slug;
    const change = smooth(clamp01(progress * 1.6));
    const size = mix(a.size, b.size, change) || 1;
    body.shape(centers, radii, (i) => {
      const s = Math.pow(i / (RINGS - 1), 1.35);
      const t = smooth(clamp01(progress * 1.6 - s * 0.6));
      return [(s * mix(a.length, b.length, t)) / (size * 1.5), mix(slugBefore, b.slug, t), 0];
    });
    drawTentacles(size, mix(slugBefore, b.slug, change));
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    const dt = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    time += dt;
    const ease = 1 - Math.exp(-dt * 6);
    journey += (journeyTarget() - journey) * ease;
    pull.lerp(pointer, ease);
    pullStrength += ((pointerInside ? 1 : 0) - pullStrength) * ease;

    beatPhase += BEATS * Math.PI * 2 * dt;

    draw();
    frame = requestAnimationFrame(tick);
  }

  world.addEventListener('pointermove', (event) => {
    const origin = world.getBoundingClientRect();
    pointer.set(event.clientX - origin.left, -(event.clientY - origin.top));
    if (!pointerInside && pullStrength < 0.05) pull.copy(pointer);
    pointerInside = true;
  });
  for (const type of ['pointerleave', 'pointercancel'] as const) {
    world.addEventListener(type, () => (pointerInside = false));
  }

  // While still, the line does not travel. It is simply drawn in place in whichever
  // section is mostly in view.
  window.addEventListener(
    'scroll',
    () => {
      if (moving) return;
      journey = Math.round(journeyTarget());
      draw();
    },
    { passive: true },
  );

  new ResizeObserver(layout).observe(world);
  layout();

  return {
    get moving() {
      return moving;
    },
    setMoving(next) {
      if (next === moving) return;
      moving = next;
      cancelAnimationFrame(frame);
      if (moving) {
        previous = performance.now();
        frame = requestAnimationFrame(tick);
      }
    },
  };
}
