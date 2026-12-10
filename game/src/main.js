// main.js — wires the keyboard to the engine and the engine to the canvas.
// Turns only advance when the adventurer acts; the pulse is just the relic
// glinting. ?seed= names the mountain, ?shot= stages a screenshot scene.

import { createGame, playerAction } from './engine.js';
import { draw } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);

let seed = params.get('seed') ?? '4176';
let state = createGame(seed);
const shot = params.get('shot');
if (shot) stageShot(state, shot);
let throwing = false;

const DIRS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
};

function restart(newSeed) {
  seed = newSeed;
  state = createGame(seed);
  throwing = false;
  history.replaceState(null, '', `?seed=${encodeURIComponent(seed)}`);
}

addEventListener('keydown', (event) => {
  const k = event.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k)) event.preventDefault();

  if (state.pendingSwap && ['1', '2', '3', '4'].includes(k)) {
    playerAction(state, { type: 'swap', index: Number(k) - 1 });
    return;
  }
  if (k === 'Escape') { playerAction(state, { type: 'keep' }); throwing = false; return; }
  if (k === '?') { state.help = !state.help; return; }
  if (k === 'R') { restart(seed); return; }
  if (k === 'N') { restart(String(Math.floor(Math.random() * 900000) + 1000)); return; }

  if (throwing && DIRS[k]) {
    const [dx, dy] = DIRS[k];
    playerAction(state, { type: 'throw', dx, dy });
    throwing = false;
    return;
  }
  if (DIRS[k]) {
    const [dx, dy] = DIRS[k];
    playerAction(state, { type: 'move', dx, dy });
  }
  else if (k === '.' || k === ' ') playerAction(state, { type: 'wait' });
  else if (k === 'B' || k === 'b') playerAction(state, { type: 'brace' });
  else if (k === 'T' || k === 't') {
    throwing = true;
    state.log.push('Throw a stone which way? (direction key, Esc cancels)');
  }
  else if (k === 'F' || k === 'f') playerAction(state, { type: 'shoot' });
  else if (k === 'Q' || k === 'q') playerAction(state, { type: 'potion' });
  else if (k === 'E' || k === 'e') playerAction(state, { type: 'interact' });

  status.textContent = state.log[state.log.length - 1] ?? '';
});

function frame(timeMs) {
  draw(ctx, state, shot ? 900 : timeMs);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
