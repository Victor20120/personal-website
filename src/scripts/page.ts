import type { LivingLine } from './living-line';

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const stillPreferred = matchMedia('(prefers-reduced-motion: reduce)');
const motionButtons = document.querySelectorAll<HTMLButtonElement>('.motion');

let line: LivingLine | undefined;

function setMoving(moving: boolean) {
  if (!line) return;
  line.setMoving(moving);
  for (const button of motionButtons) button.textContent = moving ? 'Pause motion' : 'Play motion';
}

async function start() {
  await document.fonts.ready;
  const { createLivingLine } = await import('./living-line');
  line = createLivingLine({
    canvas: find<HTMLCanvasElement>('#line'),
    world: find('#world'),
    opening: find('#opening'),
    name: find('#name'),
    intro: find('.intro'),
    water: find('#water'),
    whiteSections: [find('#events'), find('#away')],
    crowd: find('#crowd'),
    crowdTitle: find('#events .title'),
    screen: find('#screen'),
    places: [...document.querySelectorAll<HTMLElement>('.places .dot')],
    sound: find('#sound'),
    flourish: find('#flourish'),
  });
  for (const button of motionButtons) button.hidden = false;
  setMoving(!stillPreferred.matches);
}

for (const button of motionButtons) button.addEventListener('click', () => setMoving(!line?.moving));
stillPreferred.addEventListener('change', () => setMoving(!stillPreferred.matches));

// All text is ordinary page text, so without WebGL the page still works.
start().catch((error) => console.warn('The living line could not start.', error));
