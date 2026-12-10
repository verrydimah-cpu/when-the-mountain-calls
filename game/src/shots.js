// shots.js — stages the four screenshot scenes by playing the real game into
// them: same world, same engine, same renderer as a live run. ?shot=cover |
// quest | return | outcome, always with the seed in the URL.

import { playerAction, applyReturnChange } from './engine.js';

function give(state, kinds) {
  state.player.pack = [...kinds];
}

function place(state, x, y) {
  state.player.x = x;
  state.player.y = y;
  state.visited.add(Math.floor(y / 9) * 3 + Math.floor(x / 18) + 1);
}

function moveEnemy(state, kind, x, y, hp) {
  const e = state.enemies.find((en) => en.kind === kind && en.hp > 0);
  if (e) { e.x = x; e.y = y; if (hp) e.hp = hp; e.lure = null; e.chargeDir = null; }
  return e;
}

export function stageShot(state, name) {
  const p = state.player;
  if (name === 'quest') {
    // The trailhead at dawn: quest, true clue and first gear in view.
    give(state, ['sling']);
    state.items = state.items.filter((i) => i.kind !== 'sling');
    state.turn = 3;
    state.log = [
      `Seed ${state.seed}. One quest: ${state.world.quest.title} — ${state.world.quest.name}.`,
      state.world.quest.clue,
      'Took Sling o — shoot [F] up to 4 tiles. Pack 1/4.',
    ];
  } else if (name === 'cover') {
    // Mid-pass, cornered by wolves with a goat winding up: the tactical choice.
    give(state, ['crampons', 'rope', 'lantern', 'shield']);
    place(state, 24, 13);
    p.hp = 14; p.stamina = 4; p.stones = 3; p.potions = 1;
    state.turn = 87;
    state.visited = new Set([7, 8, 4, 5]);
    moveEnemy(state, 'wolf', 23, 13, 4);
    const second = state.enemies.filter((e) => e.kind === 'wolf')[1];
    if (second) { second.x = 25; second.y = 13; second.hp = 6; }
    const goat = moveEnemy(state, 'goat', 24, 10, 7);
    if (goat) goat.chargeDir = { x: 0, y: 1 };
    moveEnemy(state, 'shade', 21, 15, 5);
    state.log = [
      'Pass gate. Region 5 — the Sunken Choir.',
      'The cliff goat paws the ground — CHARGE telegraphed! Sidestep!',
      'Wolves close from both sides: cornered, a flank bite is 4.',
      'Choice: brace [B] behind the shield, lure [T] a wolf away, or break north.',
    ];
  } else if (name === 'return') {
    // Objective done; the changed pass on the way home, relic in hand.
    give(state, ['crampons', 'rope', 'axe', 'shield']);
    state.world.quest.done = true;
    state.phase = 'return';
    applyReturnChange(state);
    place(state, 27, 11);
    p.hp = 11; p.stamina = 3; p.stones = 2; p.potions = 0;
    state.turn = 164;
    state.visited = new Set([7, 8, 4, 5, 2, 3, 6]);
    moveEnemy(state, 'wolf', 24, 15, 6);
    moveEnemy(state, 'crow', 31, 9, 3);
    state.log = [
      `You take the ${state.world.quest.name}. Now carry it home.`,
      'THE PASS HAS CHANGED — see the magenta ground.',
      'Ice bridge = in R5 wants crampons; the drowned stones want rope.',
      'Wolves wait near the trailhead. Get home to H.',
    ];
  } else if (name === 'outcome') {
    // Home again: the run reports its outcome.
    give(state, ['crampons', 'rope', 'axe', 'shield']);
    state.world.quest.done = true;
    state.phase = 'return';
    applyReturnChange(state);
    place(state, state.world.start.x, state.world.start.y);
    p.hp = 9; p.stamina = 2; p.stones = 1; p.potions = 0;
    state.turn = 203;
    state.kills = 4;
    state.visited = new Set([7, 8, 9, 4, 5, 6, 2, 3]);
    playerAction(state, { type: 'wait' }); // stepping home ends the run
  }
  return state;
}
