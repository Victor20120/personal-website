import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';

const RINGS = 260;
const SIDES = 18;
const PATH_SAMPLES = 900;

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
  uniform vec2 resolution;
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
    float letter = texture2D(letters, gl_FragCoord.xy / resolution).a;
    float alpha = 1.0 - letter * step(vDepth, 0.0);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(color * alpha, alpha);
  }
`;

export interface LivingLine {
  readonly moving: boolean;
  setMoving(moving: boolean): void;
  layout(): void;
}

export function createLivingLine(canvas: HTMLCanvasElement, name: HTMLElement): LivingLine {
  const host = canvas.parentElement!;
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
    uniforms: { letters: { value: mask }, resolution: { value: new Vector2() } },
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

  const centers = Array.from({ length: RINGS }, () => new Vector3());
  const pathPoint = new Vector3();
  const pathAhead = new Vector3();
  const tangent = new Vector3();
  const side = new Vector3();
  const up = new Vector3();
  const towardViewer = new Vector3(0, 0, 1);

  let path: Vector3[] = [];
  let pathLength = 1;
  let fontSize = 100;
  let moving = false;
  let frame = 0;
  let previous = 0;
  // A fixed starting moment, so the still version is always the same good pose.
  let time = 5.2;

  const pointer = new Vector2(-9999, -9999);
  const pull = new Vector2(-9999, -9999);
  let pullStrength = 0;
  let pointerInside = false;

  function samplePath(distance: number, out: Vector3) {
    const wrapped = ((distance % pathLength) + pathLength) % pathLength;
    const at = (wrapped / pathLength) * PATH_SAMPLES;
    const i = Math.floor(at) % PATH_SAMPLES;
    return out.lerpVectors(path[i], path[(i + 1) % PATH_SAMPLES], at - Math.floor(at));
  }

  function drawLetterMask(width: number, height: number, ratio: number) {
    maskCanvas.width = Math.round(width * ratio);
    maskCanvas.height = Math.round(height * ratio);
    const ctx = maskCanvas.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const style = getComputedStyle(name);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const ascent = ctx.measureText('V').fontBoundingBoxAscent;
    const origin = host.getBoundingClientRect();
    const range = document.createRange();
    // Letters are placed one at a time from their real positions on the page.
    for (const span of name.querySelectorAll('span')) {
      const text = span.firstChild!;
      for (let i = 0; i < text.textContent!.length; i++) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const box = range.getBoundingClientRect();
        ctx.fillText(text.textContent![i], box.left - origin.left, box.top - origin.top + ascent);
      }
    }
    mask.dispose();
    mask = new CanvasTexture(maskCanvas);
    mask.generateMipmaps = false;
    mask.minFilter = LinearFilter;
    material.uniforms.letters.value = mask;
    material.uniforms.resolution.value.set(maskCanvas.width, maskCanvas.height);
  }

  function layout() {
    const width = host.clientWidth;
    const height = host.clientHeight;
    const ratio = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.right = width;
    camera.bottom = -height;
    camera.updateProjectionMatrix();

    const origin = host.getBoundingClientRect();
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
    drawLetterMask(width, height, ratio);
    draw();
  }

  function draw() {
    const bodyRadius = fontSize * 0.05;
    const length = pathLength * 0.62;
    const headAt = time * fontSize * 0.32;
    const waveLength = fontSize * 0.85;

    for (let i = 0; i < RINGS; i++) {
      const s = Math.pow(i / (RINGS - 1), 1.35);
      const back = s * length;
      samplePath(headAt - back, pathPoint);
      samplePath(headAt - back + 4, pathAhead);
      tangent.subVectors(pathAhead, pathPoint).normalize();
      side.crossVectors(tangent, towardViewer).normalize();

      // The beat travels from head to tail and grows on the way.
      const growth = Math.min(1, s / 0.35);
      const sway = growth * growth * (3 - 2 * growth) * fontSize * 0.085;
      const phase = (back / waveLength) * Math.PI * 2 - time * 5;
      const c = centers[i].copy(pathPoint).addScaledVector(side, Math.sin(phase) * sway);
      c.z += Math.cos(phase) * sway * 0.4;

      const dx = pull.x - c.x;
      const dy = pull.y - c.y;
      const reach = fontSize * 0.7;
      const near = Math.exp(-(dx * dx + dy * dy) / (reach * reach)) * pullStrength * 0.4;
      c.x += dx * near;
      c.y += dy * near;
    }

    for (let i = 0; i < RINGS; i++) {
      const s = Math.pow(i / (RINGS - 1), 1.35);
      tangent.subVectors(centers[Math.max(0, i - 1)], centers[Math.min(RINGS - 1, i + 1)]).normalize();
      side.crossVectors(tangent, towardViewer).normalize();
      up.crossVectors(side, tangent);

      const headLength = bodyRadius * 5;
      const h = Math.min(1, (s * length) / headLength);
      const head = Math.sqrt(Math.max(0, 1 - Math.pow(1 - Math.min(1, h * 2.2), 2)));
      const swell = 1 + 0.55 * (1 - h * h * (3 - 2 * h));
      const radius = bodyRadius * head * swell * (0.12 + 0.88 * Math.pow(1 - s, 0.8));

      for (let j = 0; j < SIDES; j++) {
        const angle = (j / SIDES) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const k = (i * SIDES + j) * 3;
        const c = centers[i];
        const nx = side.x * cos + up.x * sin;
        const ny = side.y * cos + up.y * sin;
        const nz = side.z * cos + up.z * sin;
        normals[k] = nx;
        normals[k + 1] = ny;
        normals[k + 2] = nz;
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
    pull.lerp(pointer, ease);
    pullStrength += ((pointerInside ? 1 : 0) - pullStrength) * ease;
    draw();
    frame = requestAnimationFrame(tick);
  }

  host.addEventListener('pointermove', (event) => {
    const origin = host.getBoundingClientRect();
    pointer.set(event.clientX - origin.left, -(event.clientY - origin.top));
    if (!pointerInside && pullStrength < 0.05) pull.copy(pointer);
    pointerInside = true;
  });
  for (const type of ['pointerleave', 'pointercancel'] as const) {
    host.addEventListener(type, () => (pointerInside = false));
  }

  new ResizeObserver(layout).observe(host);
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
    layout,
  };
}
