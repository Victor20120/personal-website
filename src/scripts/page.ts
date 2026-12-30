import type { LivingLine } from './living-line';
import { relativeSpeed } from './swimming';

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const stillPreferred = matchMedia('(prefers-reduced-motion: reduce)');
const motionButtons = document.querySelectorAll<HTMLButtonElement>('.motion');
const beat = find<HTMLInputElement>('#beat');
const wave = find<HTMLInputElement>('#wave');

let line: LivingLine | undefined;

function setMoving(moving: boolean) {
  if (!line) return;
  line.setMoving(moving);
  for (const button of motionButtons) button.textContent = moving ? 'Pause motion' : 'Play motion';
}

const times = (value: number) => `${value.toFixed(1)}×`;

function updateSwimmer() {
  const beatRate = beat.valueAsNumber;
  const waveSize = wave.valueAsNumber;
  find('#beat-value').textContent = times(beatRate);
  find('#wave-value').textContent = times(waveSize);
  find('#speed').textContent = times(relativeSpeed(beatRate, waveSize));
  line?.setSwimmer(beatRate, waveSize);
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
    stage: find('#stage'),
    water: find('#water'),
    events: find('#events'),
    crowd: find('#crowd'),
    screen: find('#screen'),
    places: [...document.querySelectorAll<HTMLElement>('.places .dot')],
    sound: find('#sound'),
    flourish: find('#flourish'),
  });
  for (const button of motionButtons) button.hidden = false;
  find('#controls').hidden = false;
  updateSwimmer();
  setMoving(!stillPreferred.matches);
}

for (const button of motionButtons) button.addEventListener('click', () => setMoving(!line?.moving));
stillPreferred.addEventListener('change', () => setMoving(!stillPreferred.matches));
beat.addEventListener('input', updateSwimmer);
wave.addEventListener('input', updateSwimmer);

// The resume link stays readable while the orange section is behind it.
new IntersectionObserver(
  ([entry]) => find('#resume').classList.toggle('on-orange', entry.isIntersecting),
  { rootMargin: '-5% 0px -94% 0px' },
).observe(find('#events'));

// All text is ordinary page text, so without WebGL the page still works.
start().catch((error) => console.warn('The living line could not start.', error));
