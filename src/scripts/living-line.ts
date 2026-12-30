import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three';
import { BASE_STEEPNESS, speedFraction } from './swimming';

const RINGS = 260;
const SIDES = 18;
const PATH_SAMPLES = 900;
const FLECKS = 70;
/** Tail beats per second at the "1.0×" setting, slowed down to be easy to see. */
const BASE_BEAT = 1.1;
const WAVES_ON_TAIL = 1.7;

// The route the head swims, relative to the name's box: x and y run 0 to 1 from
// its top left. z above 0 passes in front of the letters, below 0 behind them.
// It must never cross the openings of "c" and "C": bridging them makes the name
// read as "Vietor" or "Gruz". So it goes over the first and under the second.
const ROUTE: [number, number, number][] = [
  [-0.03, 0.4, -1],
  [0.12, 0.26, 1],
  [0.25, 0.05, -1],
  [0.4, 0.05, -1],
  [0.53, 0.2, 1],
  [0.65, 0.1, 1],
  [0.8, 0.22, -1],
  [1.02, 0.44, -1],
  [0.9, 0.74, 1],
  [0.7, 0.66, -1],
  [0.54, 0.96, 1],
  [0.36, 1.03, -1],
  [0.2, 0.84, -1],
  [0.05, 0.66, 1],
];

const vertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying float vDepth;
  void main() {
    vNormal = normal;
    vDepth = position.z;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Flat poster tones instead of smooth shading. Where the line runs behind the
// name, the letter mask cuts it away so the real page text shows through.
const fragmentShader = /* glsl */ `
  uniform sampler2D letters;
  uniform vec2 maskSize;
  uniform float canvasBottom;
  varying vec3 vNormal;
  varying float vDepth;
  void main() {
    vec3 n = normalize(vNormal);
    float light = dot(n, normalize(vec3(-0.45, 0.65, 0.62)));
    float edge = fwidth(light);
    vec3 shade = vec3(0.722, 0.231, 0.071);
    vec3 base = vec3(0.949, 0.420, 0.165);
    vec3 shine = vec3(1.0, 0.741, 0.502);
    vec3 color = mix(shade, base, smoothstep(0.12 - edge, 0.12 + edge, light));
    color = mix(color, shine, smoothstep(0.93 - edge, 0.93 + edge, light));
    // The mask only covers the opening, measured in page pixels from the top.
    float fromTop = canvasBottom - gl_FragCoord.y;
    vec2 at = vec2(gl_FragCoord.x, maskSize.y - fromTop) / maskSize;
    float letter = texture2D(letters, at).a * step(0.0, at.y);
    float alpha = 1.0 - letter * step(vDepth, 0.0);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(color * alpha, alpha);
  }
`;

const fleckVertexShader = /* glsl */ `
  attribute vec3 fleck;
  uniform vec4 area;
  uniform float drift;
  uniform float ratio;
  void main() {
    float width = area.z + 40.0;
    float x = area.x - 20.0 + mod(fleck.x * width - drift * (0.6 + 0.4 * fleck.z), width);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(x, area.y - fleck.y * area.w, 0.0, 1.0);
    gl_PointSize = (2.0 + 4.0 * fleck.z) * ratio;
  }
`;

const fleckFragmentShader = /* glsl */ `
  void main() {
    if (length(gl_PointCoord - 0.5) > 0.5) discard;
    gl_FragColor = vec4(0.36, 0.53, 0.70, 1.0);
  }
`;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export interface LivingLineElements {
  canvas: HTMLCanvasElement;
  /** Everything the line can swim over. All positions are measured from its top left. */
  world: HTMLElement;
  opening: HTMLElement;
  name: HTMLElement;
  stage: HTMLElement;
  /** The empty band inside the stage where the swimmer goes. */
  water: HTMLElement;
}

export interface LivingLine {
  readonly moving: boolean;
  setMoving(moving: boolean): void;
  setSwimmer(beatRate: number, waveSize: number): void;
}

export function createLivingLine(elements: LivingLineElements): LivingLine {
  const { canvas, world, opening, name, stage, water } = elements;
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
      canvasBottom: { value: 0 },
    },
  });

  const geometry = new BufferGeometry();
  const positions = new Float32Array(RINGS * SIDES * 3);
  const normals = new Float32Array(RINGS * SIDES * 3);
  const indices: number[] = [];
  for (let i = 0; i < RINGS - 1; i++) {
    for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j;
      const b = i * SIDES + ((j + 1) % SIDES);
      indices.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
  }
  const positionAttribute = new BufferAttribute(positions, 3);
  const normalAttribute = new BufferAttribute(normals, 3);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('normal', normalAttribute);
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  // Specks in the water. They drift past at the swimmer's speed, so you can see it.
  const flecks = new Float32Array(FLECKS * 3);
  for (let i = 0; i < FLECKS; i++) {
    // Evenly scattered and the same on every visit.
    flecks[i * 3] = (i * 0.7549) % 1;
    flecks[i * 3 + 1] = (i * 0.5698) % 1;
    flecks[i * 3 + 2] = (i * 0.3819) % 1;
  }
  const fleckGeometry = new BufferGeometry();
  fleckGeometry.setAttribute('position', new BufferAttribute(new Float32Array(FLECKS * 3), 3));
  fleckGeometry.setAttribute('fleck', new BufferAttribute(flecks, 3));
  const fleckMaterial = new ShaderMaterial({
    vertexShader: fleckVertexShader,
    fragmentShader: fleckFragmentShader,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      area: { value: new Vector4() },
      drift: { value: 0 },
      ratio: { value: 1 },
    },
  });
  const fleckPoints = new Points(fleckGeometry, fleckMaterial);
  fleckPoints.frustumCulled = false;
  fleckPoints.renderOrder = -1;
  scene.add(fleckPoints);

  const centers = Array.from({ length: RINGS }, () => new Vector3());
  const radii = new Float32Array(RINGS);
  const blurred = new Float32Array(RINGS * 3);
  const pathPoint = new Vector3();
  const pathAhead = new Vector3();
  const tangent = new Vector3();
  const side = new Vector3();
  const up = new Vector3();
  const towardViewer = new Vector3(0, 0, 1);

  let path: Vector3[] = [];
  let pathLength = 1;
  let fontSize = 100;
  let ratio = 1;
  let canvasHeight = 1;
  let screenHeight = 1;
  let worldTop = 0;
  let stageTop = 1;
  let stageBottom = 1;
  const swimmer = { headX: 0, y: 0, length: 1, headRadius: 1 };

  let moving = false;
  let frame = 0;
  let previous = 0;
  // A fixed starting moment, so the still version is always the same good pose.
  let time = 5.2;
  let beatPhase = 0.6;
  let drift = 0;
  let beatRate = 1;
  let waveSize = 1;
  let shownWaveSize = 1;
  // 0 while the line circles the name, 1 once it is the swimmer.
  let dive = 0;

  const pointer = new Vector2(-9999, -9999);
  const pull = new Vector2(-9999, -9999);
  let pullStrength = 0;
  let pointerInside = false;

  const scrolled = () => window.scrollY - worldTop;
  const diveTarget = () => clamp01((scrolled() / stageTop - 0.12) / 0.78);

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

    const stageBox = stage.getBoundingClientRect();
    const waterBox = water.getBoundingClientRect();
    stageTop = stageBox.top - origin.top;
    stageBottom = stageBox.bottom - origin.top;
    swimmer.length = waterBox.width * 0.88;
    swimmer.headX = waterBox.left - origin.left + waterBox.width * 0.96;
    swimmer.y = -(waterBox.top - origin.top + waterBox.height / 2);
    swimmer.headRadius = Math.min(38, Math.max(13, swimmer.length * 0.032));
    fleckMaterial.uniforms.area.value.set(0, origin.top - waterBox.top, width, waterBox.height);
    fleckMaterial.uniforms.ratio.value = ratio;

    drawLetterMask(origin);
    dive = moving ? diveTarget() : Math.round(diveTarget());
    draw();
  }

  /** Radius of the plain strand around the name, `d` pixels behind its tip. */
  function strandRadius(d: number, s: number) {
    const body = fontSize * 0.05;
    const h = Math.min(1, d / (body * 5));
    const tip = Math.sqrt(1 - Math.pow(1 - Math.min(1, h * 2.2), 2));
    return body * tip * (1 + 0.55 * (1 - smooth(h))) * (0.12 + 0.88 * Math.pow(1 - s, 0.8));
  }

  /** Radius of the swimmer: an oval head, then a thin tail. */
  function swimmerRadius(d: number, s: number) {
    const r = swimmer.headRadius;
    const half = r * 1.6;
    const oval = d < half * 2 ? r * Math.sqrt(Math.max(0, 1 - Math.pow((d - half) / half, 2))) : 0;
    const tail = d > half ? r * (0.07 + 0.27 * Math.pow(1 - s, 0.9)) : 0;
    return Math.max(oval, tail);
  }

  /** Part way through the dive the line folds over itself. Averaging neighbors opens the folds. */
  function untangle() {
    const reach = Math.round(26 * Math.sin(dive * Math.PI));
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

  function draw() {
    if (scrolled() > stageBottom) return;

    // The canvas moves with the page and is redrawn in place, so the line stays
    // locked to the text even when scrolling runs ahead of drawing.
    const furthest = Math.max(0, stageBottom - canvasHeight);
    const top = Math.round(Math.min(furthest, Math.max(0, scrolled() - screenHeight * 0.15)));
    canvas.style.transform = `translateY(${top}px)`;
    camera.top = -top;
    camera.bottom = -(top + canvasHeight);
    camera.updateProjectionMatrix();
    material.uniforms.canvasBottom.value = Math.round((top + canvasHeight) * ratio);
    fleckMaterial.uniforms.drift.value = drift;

    const strandLength = pathLength * 0.62;
    const headAt = time * fontSize * 0.32;
    const strandWave = fontSize * 0.85;
    const swimWave = swimmer.length / WAVES_ON_TAIL;
    const swimHeight = (shownWaveSize * BASE_STEEPNESS * swimWave) / (Math.PI * 2);

    for (let i = 0; i < RINGS; i++) {
      const s = Math.pow(i / (RINGS - 1), 1.35);
      const c = centers[i];
      // The head dives first and the tail follows.
      const t = smooth(clamp01(dive * 1.6 - s * 0.6));

      const back = s * strandLength;
      samplePath(headAt - back, pathPoint);
      samplePath(headAt - back + 4, pathAhead);
      tangent.subVectors(pathAhead, pathPoint).normalize();
      side.crossVectors(tangent, towardViewer).normalize();
      // The beat travels from head to tail and grows on the way.
      const sway = smooth(Math.min(1, s / 0.35)) * fontSize * 0.085;
      const phase = (back / strandWave) * Math.PI * 2 - time * 5;
      c.copy(pathPoint).addScaledVector(side, Math.sin(phase) * sway);
      c.z += Math.cos(phase) * sway * 0.4;

      const behind = s * swimmer.length;
      const swimPhase = (behind / swimWave) * Math.PI * 2 - beatPhase;
      const swimSway = swimHeight * mix(0.12, 1, smooth(Math.min(1, s / 0.45)));
      c.x = mix(c.x, swimmer.headX - behind, t);
      c.y = mix(c.y, swimmer.y + Math.sin(swimPhase) * swimSway, t);
      c.z = mix(c.z, Math.cos(swimPhase) * swimSway * 0.3, t);
      radii[i] = mix(strandRadius(back, s), swimmerRadius(behind, s), t);

      const dx = pull.x - c.x;
      const dy = pull.y - c.y;
      const reach = mix(fontSize * 0.7, swimmer.length * 0.14, t);
      const near = Math.exp(-(dx * dx + dy * dy) / (reach * reach)) * pullStrength * 0.4;
      c.x += dx * near;
      c.y += dy * near;
    }
    if (dive > 0.001 && dive < 0.999) untangle();

    for (let i = 0; i < RINGS; i++) {
      const before = Math.max(0, i - 1);
      const after = Math.min(RINGS - 1, i + 1);
      tangent.subVectors(centers[before], centers[after]);
      const step = tangent.length() || 1;
      tangent.divideScalar(step);
      side.crossVectors(tangent, towardViewer).normalize();
      up.crossVectors(side, tangent);
      // Tilt the normals where the shape swells, so the head looks round.
      const slope = Math.max(-3, Math.min(3, (radii[after] - radii[before]) / step));
      const scale = 1 / Math.hypot(1, slope);

      const c = centers[i];
      const radius = radii[i];
      for (let j = 0; j < SIDES; j++) {
        const angle = (j / SIDES) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const k = (i * SIDES + j) * 3;
        const nx = side.x * cos + up.x * sin;
        const ny = side.y * cos + up.y * sin;
        const nz = side.z * cos + up.z * sin;
        normals[k] = (nx + tangent.x * slope) * scale;
        normals[k + 1] = (ny + tangent.y * slope) * scale;
        normals[k + 2] = (nz + tangent.z * slope) * scale;
        positions[k] = c.x + nx * radius;
        positions[k + 1] = c.y + ny * radius;
        positions[k + 2] = c.z + nz * radius;
      }
    }
    positionAttribute.needsUpdate = true;
    normalAttribute.needsUpdate = true;
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    const dt = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    time += dt;
    const ease = 1 - Math.exp(-dt * 6);
    dive += (diveTarget() - dive) * ease;
    shownWaveSize += (waveSize - shownWaveSize) * ease;
    pull.lerp(pointer, ease);
    pullStrength += ((pointerInside ? 1 : 0) - pullStrength) * ease;

    const beats = beatRate * BASE_BEAT;
    beatPhase += beats * Math.PI * 2 * dt;
    const waveSpeed = beats * (swimmer.length / WAVES_ON_TAIL);
    drift += waveSpeed * speedFraction(shownWaveSize * BASE_STEEPNESS) * dt;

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
      dive = Math.round(diveTarget());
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
    setSwimmer(nextBeatRate, nextWaveSize) {
      beatRate = nextBeatRate;
      waveSize = nextWaveSize;
      if (moving) return;
      shownWaveSize = waveSize;
      draw();
    },
  };
}
