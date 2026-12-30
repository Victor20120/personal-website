import type { LivingLine } from './living-line';

const root = document.documentElement;
const canvas = document.querySelector<HTMLCanvasElement>('#line')!;
const name = document.querySelector<HTMLElement>('#name')!;
const button = document.querySelector<HTMLButtonElement>('#motion')!;
const stillPreferred = matchMedia('(prefers-reduced-motion: reduce)');

let line: LivingLine | undefined;

function setMoving(moving: boolean) {
  if (!line) return;
  line.setMoving(moving);
  button.textContent = moving ? 'Pause motion' : 'Play motion';
}

async function start() {
  await document.fonts.ready;
  const { createLivingLine } = await import('./living-line');
  line = createLivingLine(canvas, name);
  button.hidden = false;
  setMoving(!stillPreferred.matches);
}

button.addEventListener('click', () => setMoving(!line?.moving));
stillPreferred.addEventListener('change', () => setMoving(!stillPreferred.matches));

document.querySelectorAll<HTMLInputElement>('input[name=lettering]').forEach((input) => {
  input.addEventListener('change', async () => {
    root.dataset.lettering = input.value;
    const style = getComputedStyle(name);
    await document.fonts.load(`${style.fontWeight} 100px ${style.fontFamily}`);
    line?.layout();
  });
});

// The name and intro are ordinary page text, so without WebGL the page still works.
start().catch((error) => console.warn('The living line could not start.', error));
