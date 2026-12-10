// engine.js — the turn itself: movement, gear-gated ground, telegraphed
// creature intents, the tactical choices that answer them, the changed pass
// on the way home, and death or homecoming ending the run with its report.

import {
  generateWorld, tileAt, regionOf, inMap, GEAR, CREATURES, PACK_LIMIT, BLOCKING,
} from './world.js';
import { makeRng } from './random.js';

export function createGame(seedValue) {
  const world = generateWorld(seedValue);
  const state = {
    world,
    seed: world.seed,
    turn: 0,
    phase: 'outward', // outward -> return -> ended
    player: {
      x: world.start.x, y: world.start.y,
      hp: 20, maxHp: 20, stamina: 6, maxStamina: 6,
      stones: 4, potions: 1, pack: [], braced: false,
    },
    enemies: world.enemies,
    items: world.items,
    log: [
      `Seed ${world.seed}. One quest: ${world.quest.title} — ${world.quest.name}.`,
      world.quest.clue,
      'Gear gates the dangerous ground. Pack holds 4. Death ends the run.',
    ],
    visited: new Set([regionOf(world.start.x, world.start.y)]),
    kills: 0,
    channel: 0,
    changedTiles: new Set(),
    changeNotes: [],
    outcome: null,
    pendingSwap: null,
    rng: makeRng(world.seed ^ 0x9e3779b9),
  };
  return state;
}

export const hasGear = (state, kind) => state.player.pack.includes(kind);
export const enemyAt = (state, x, y) =>
  state.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y);
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function say(state, line) {
  state.log.push(line);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

/** What each nearby creature will do next turn, and the choice that answers it. */
export function intents(state) {
  const p = state.player;
  return state.enemies
    .filter((e) => e.hp > 0 && dist(e, p) <= 7)
    .sort((a, b) => dist(a, p) - dist(b, p))
    .slice(0, 3)
    .map((e) => ({ enemy: e, ...intentOf(state, e) }));
}

function intentOf(state, e) {
  const p = state.player;
  const d = dist(e, p);
  if (e.stunned > 0) return { text: 'STUNNED — free hit', counter: 'strike now, or walk past' };
  if (e.lure) return { text: 'LURED by your stone', counter: 'it will chase the noise, not you' };
  if (e.kind === 'goat' && e.chargeDir) {
    return { text: 'CHARGE telegraphed: 3 dmg in a line', counter: 'sidestep — it will smash rock and stun itself' };
  }
  if (e.kind === 'wolf' && d <= 1) {
    const pack = state.enemies.some((o) => o !== e && o.hp > 0 && dist(o, p) <= 1);
    return pack
      ? { text: 'FLANK: 4 dmg, you are cornered', counter: 'brace [B], or break to high ground ^' }
      : { text: 'BITE: 2 dmg', counter: 'brace [B] halves + counters, stone [T] lures it off' };
  }
  if (e.kind === 'crow' && d <= 2) {
    return { text: 'SWOOP: steals a stone/potion', counter: 'throw [T] first, or brace [B] to swat it' };
  }
  if (e.kind === 'shade' && d <= 2) {
    return hasGear(state, 'lantern')
      ? { text: 'REPELLED by your lantern', counter: 'it cannot drain you in the light' }
      : { text: 'DRAIN: -2 stamina, 2 dmg in dark', counter: 'find the lantern L, or leave the % dark' };
  }
  if (e.kind === 'beast') {
    return { text: `MAUL: 4 dmg · fear ${e.fear}/3`, counter: 'stones [T] + hits raise fear; scree : slows it' };
  }
  return { text: 'stalking closer', counter: 'high ground ^ = +1 dmg; scree : slows wolves' };
}

/** Tiles a telegraphed goat charge will cross, for the renderer to paint. */
export function telegraphTiles(state) {
  const tiles = [];
  for (const e of state.enemies) {
    if (e.kind === 'goat' && e.chargeDir && e.hp > 0) {
      for (let i = 1; i <= 4; i++) {
        const x = e.x + e.chargeDir.x * i;
        const y = e.y + e.chargeDir.y * i;
        if (!inMap(x, y) || BLOCKING.has(tileAt(state.world, x, y))) break;
        tiles.push({ x, y });
      }
    }
  }
  return tiles;
}

/**
 * One player action = one turn. Actions:
 * {type:'move',dx,dy} {type:'wait'} {type:'brace'} {type:'throw',dx,dy}
 * {type:'shoot'} {type:'potion'} {type:'interact'} {type:'swap',index}
 */
export function playerAction(state, action) {
  if (state.phase === 'ended') return state;
  const p = state.player;
  p.braced = false;

  if (action.type === 'swap') {
    if (state.pendingSwap) {
      const dropped = p.pack[action.index];
      p.pack[action.index] = state.pendingSwap.kind;
      state.items.push({ kind: dropped, x: p.x, y: p.y });
      say(state, `Swapped ${GEAR[dropped].name} for ${GEAR[state.pendingSwap.kind].name}.`);
      state.pendingSwap = null;
    }
    return state; // choosing gear is free; the mountain waits
  }
  if (action.type === 'keep') { state.pendingSwap = null; return state; }

  let spent = true;
  if (action.type === 'move') spent = tryMove(state, action.dx, action.dy);
  else if (action.type === 'wait') {
    p.stamina = Math.min(p.maxStamina, p.stamina + 2);
    say(state, 'You wait, breath steadying (+2 stamina).');
  } else if (action.type === 'brace') {
    if (p.stamina < 1) { say(state, 'Too winded to brace. Wait [.] to recover.'); return state; }
    p.stamina -= 1;
    p.braced = true;
    say(state, hasGear(state, 'shield')
      ? 'Braced behind the pine shield: next hit blocked, counter 2.'
      : 'Braced: next hit halved, counter 1.');
  } else if (action.type === 'throw') spent = throwStone(state, action.dx, action.dy);
  else if (action.type === 'shoot') spent = shoot(state);
  else if (action.type === 'potion') {
    if (p.potions < 1) { say(state, 'No potions left.'); return state; }
    p.potions -= 1;
    p.hp = Math.min(p.maxHp, p.hp + 8);
    say(state, 'Potion drunk: +8 HP. The pass tastes of pine resin.');
  } else if (action.type === 'interact') spent = interact(state);

  if (!spent || state.phase === 'ended') return state;
  state.turn += 1;
  state.visited.add(regionOf(p.x, p.y));
  enemyTurn(state);
  checkEnd(state);
  return state;
}

function tryMove(state, dx, dy) {
  const p = state.player;
  const nx = p.x + dx;
  const ny = p.y + dy;
  const foe = enemyAt(state, nx, ny);
  if (foe) { strike(state, foe); return true; }

  const tile = tileAt(state.world, nx, ny);
  if (BLOCKING.has(tile)) {
    say(state, tile === 'T' ? 'Pine trunks block you. They are cover, not road.' : 'Cliff face. Find a pass gate (+).');
    return false;
  }
  if (tile === '"' && !hasGear(state, 'axe')) {
    hurt(state, 1, 'thorn scrub');
    say(state, 'Thorn scrub " tears you (-1 HP). An axe A would chop a way.');
    p.x = nx; p.y = ny;
    afterStep(state);
    return true;
  }
  if (tile === '"' && hasGear(state, 'axe')) {
    state.world.tiles[ny][nx] = '.';
    say(state, 'Your axe chops the thorn scrub clear.');
  }
  if (tile === '~' && !hasGear(state, 'rope')) {
    hurt(state, 2, 'the river');
    say(state, 'The river ~ sweeps you back (-2 HP). A rope r would ford it anywhere.');
    return true;
  }
  if (tile === '=' && !hasGear(state, 'crampons') && state.rng() < 0.55) {
    hurt(state, 1, 'the ice');
    say(state, 'You slip on ice = (-1 HP) and stay put. Crampons C grip it.');
    return true;
  }
  if (tile === '%' && !hasGear(state, 'lantern')) {
    p.stamina = Math.max(0, p.stamina - 1);
    say(state, 'Dark hollow %: no lantern, the cold eats stamina.');
  }
  p.x = nx; p.y = ny;
  if (tile === '>' && !hasGear(state, 'cloak')) {
    const gx = nx + 1;
    if (!BLOCKING.has(tileAt(state.world, gx, ny)) && !enemyAt(state, gx, ny)) {
      p.x = gx;
      say(state, 'Wind > shoves you east! A windcloak W would hold you.');
    }
  }
  afterStep(state);
  return true;
}

function afterStep(state) {
  const p = state.player;
  const tile = tileAt(state.world, p.x, p.y);
  if (tile === '*') completeQuest(state, `You take the ${state.world.quest.name}. Now carry it home.`);
  if (tile === '?') say(state, state.world.quest.clue);
  if (tile === '+') say(state, `Pass gate. Region ${regionOf(p.x, p.y)} — ${state.world.regionNames[regionOf(p.x, p.y) - 1]}.`);

  const idx = state.items.findIndex((i) => i.x === p.x && i.y === p.y);
  if (idx >= 0) {
    const item = state.items[idx];
    if (item.kind === 'potion') {
      p.potions += 1;
      state.items.splice(idx, 1);
      say(state, 'Picked up a potion ! [Q].');
    } else if (p.pack.includes(item.kind)) {
      say(state, `Another ${GEAR[item.kind].name}; your pack already holds one.`);
    } else if (p.pack.length < PACK_LIMIT) {
      p.pack.push(item.kind);
      state.items.splice(idx, 1);
      say(state, `Took ${GEAR[item.kind].name} ${GEAR[item.kind].glyph} — ${GEAR[item.kind].use}. Pack ${p.pack.length}/${PACK_LIMIT}.`);
    } else {
      state.pendingSwap = item;
      say(state, `Pack full (4/4). Swap for ${GEAR[item.kind].name}? Press 1-4 to drop, [Esc] keep.`);
    }
  }
  if (p.stones < 6 && state.rng() < 0.12) {
    p.stones += 1;
    say(state, 'You pocket a good throwing stone.');
  }
}

function strike(state, foe) {
  const p = state.player;
  let dmg = 2 + (hasGear(state, 'axe') ? 1 : 0);
  if (tileAt(state.world, p.x, p.y) === '^') dmg += 1;
  if (foe.kind === 'shade' && !hasGear(state, 'lantern')) dmg = Math.max(1, dmg - 1);
  foe.hp -= dmg;
  say(state, `You hit the ${CREATURES[foe.kind].name} for ${dmg}${tileAt(state.world, p.x, p.y) === '^' ? ' (high ground ^)' : ''}.`);
  if (foe.kind === 'beast') raiseFear(state, foe, 1);
  if (foe.hp <= 0) kill(state, foe);
}

function throwStone(state, dx, dy) {
  const p = state.player;
  if (p.stones < 1) { say(state, 'No stones left to throw.'); return false; }
  p.stones -= 1;
  const tx = p.x + dx * 3;
  const ty = p.y + dy * 3;
  let lured = 0;
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    if (Math.abs(e.x - tx) + Math.abs(e.y - ty) <= 3 && ['wolf', 'crow', 'beast'].includes(e.kind)) {
      e.lure = { x: tx, y: ty };
      lured += 1;
      if (e.kind === 'beast') raiseFear(state, e, 1);
    }
  }
  const hit = enemyAt(state, tx, ty);
  if (hit) { hit.hp -= 1; if (hit.hp <= 0) kill(state, hit); }
  say(state, lured
    ? `Stone clatters away — ${lured} creature(s) turn toward the noise.`
    : 'Stone clatters away. Nothing takes the bait.');
  return true;
}

function shoot(state) {
  const p = state.player;
  if (!hasGear(state, 'sling')) { say(state, 'No sling. Stones [T] are thrown by hand.'); return false; }
  const target = state.enemies
    .filter((e) => e.hp > 0 && dist(e, p) <= 4)
    .sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (!target) { say(state, 'Nothing in sling range (4).'); return false; }
  target.hp -= 2;
  say(state, `Sling stone cracks the ${CREATURES[target.kind].name} for 2.`);
  if (target.kind === 'beast') raiseFear(state, target, 1);
  if (target.hp <= 0) kill(state, target);
  return true;
}

function interact(state) {
  const p = state.player;
  const tile = tileAt(state.world, p.x, p.y);
  if (state.world.quest.type === 'curse' && tile === 'S' && !state.world.quest.done) {
    state.channel += 1;
    say(state, `You channel at the shrine (${state.channel}/3). Shades will come — brace, or break off.`);
    if (state.channel >= 3) completeQuest(state, 'The bells stop. The curse breaks like ice on a lake.');
    return true;
  }
  if (tile === '?') { say(state, state.world.quest.clue); return true; }
  say(state, 'Nothing to do here. [E] works at a shrine S or clue stone ?.');
  return false;
}

function raiseFear(state, beast, amount) {
  beast.fear += amount;
  say(state, `The beast's fear rises (${beast.fear}/3).`);
  if (beast.fear >= 3 && !state.world.quest.done) {
    beast.hp = 0;
    beast.fled = true;
    completeQuest(state, 'The beast crashes through the pass gate and is gone. Driven out!');
  }
}

function kill(state, foe) {
  foe.hp = 0;
  state.kills += 1;
  say(state, `The ${CREATURES[foe.kind].name} falls.`);
  if (foe.kind === 'beast' && !state.world.quest.done) {
    completeQuest(state, 'The beast is dead. The pass is quiet — too quiet.');
  }
}

/** Objective done: the pass changes behind you for the journey home. */
function completeQuest(state, line) {
  const quest = state.world.quest;
  if (quest.done) return;
  quest.done = true;
  state.phase = 'return';
  say(state, line);
  applyReturnChange(state);
}

export function applyReturnChange(state) {
  const { tiles } = state.world;
  const notes = [];
  const mark = (x, y, glyph) => {
    tiles[y][x] = glyph;
    state.changedTiles.add(`${x},${y}`);
  };
  // 1. The river rises: stepping stones drown, rope or the new ice bridge only.
  for (let y = 0; y < tiles.length; y++) {
    for (let x = 20; x < 34; x++) {
      if (tiles[y][x] === '.' && tiles[y][x - 1] === '~' && tiles[y][x + 1] === '~') mark(x, y, '~');
    }
  }
  notes.push('river risen — stepping stones drowned');
  // 2. An ice bridge freezes across the river in Region 5.
  const bridgeY = 13;
  for (let x = 21; x < 34; x++) if (tiles[bridgeY][x] === '~') mark(x, bridgeY, '=');
  notes.push('ice bridge = frozen across R5 (crampons!)');
  // 3. Rockfall seals a gate on the high road.
  outer: for (let y = 0; y < 9; y++) {
    for (let x = 0; x < tiles[0].length; x++) {
      if (tiles[y][x] === '+') { mark(x, y, '#'); notes.push('rockfall # seals a high gate'); break outer; }
    }
  }
  // 4. Storm wind reverses on the ridge; thorns burn back in Thornmere.
  for (let y = 0; y < tiles.length; y++) {
    for (let x = 0; x < tiles[0].length; x++) {
      if (tiles[y][x] === '>') mark(x, y, '<');
      if (tiles[y][x] === '"' && state.rng() < 0.5) mark(x, y, ',');
    }
  }
  notes.push('storm wind reversed < · thorn scrub burned back');
  // 5. Wolves migrate down toward the trailhead.
  let moved = 0;
  for (const e of state.enemies) {
    if (e.kind === 'wolf' && e.hp > 0 && moved < 2) {
      e.x = 8 + moved * 5; e.y = 22;
      moved += 1;
    }
  }
  notes.push('wolves migrated toward the trailhead');
  state.changeNotes = notes;
  say(state, `THE PASS HAS CHANGED: ${notes.join(' · ')}. Get home to H.`);
}

function hurt(state, dmg, cause) {
  const p = state.player;
  let taken = dmg;
  if (p.braced) taken = hasGear(state, 'shield') ? 0 : Math.ceil(dmg / 2);
  p.hp -= taken;
  p.lastCause = cause;
  return taken;
}

function enemyTurn(state) {
  const p = state.player;
  for (const e of state.enemies) {
    if (e.hp <= 0 || state.phase === 'ended') continue;
    if (dist(e, p) > 9 && !e.lure) continue;
    if (e.stunned > 0) { e.stunned -= 1; continue; }
    // Scree slows heavy feet: wolves and the beast lose alternate turns there.
    if (tileAt(state.world, e.x, e.y) === ':' && state.turn % 2 === 0 &&
        (e.kind === 'wolf' || e.kind === 'beast')) continue;

    if (e.kind === 'goat' && e.chargeDir) { goatCharge(state, e); continue; }

    const goal = e.lure ?? p;
    if (e.lure && dist(e, e.lure) <= 1) { e.lure = null; continue; }

    if (dist(e, p) <= 1 && !e.lure) { enemyAttack(state, e); continue; }

    // A goat with a clear line telegraphs its charge instead of moving.
    if (e.kind === 'goat' && !e.lure) {
      const dx = Math.sign(p.x - e.x);
      const dy = Math.sign(p.y - e.y);
      const aligned = (dx === 0) !== (dy === 0);
      const d = dist(e, p);
      if (aligned && d >= 2 && d <= 4) {
        e.chargeDir = { x: dx, y: dy };
        say(state, 'The cliff goat paws the ground — CHARGE telegraphed! Sidestep!');
        continue;
      }
    }
    stepToward(state, e, goal);
  }
}

function goatCharge(state, e) {
  const dir = e.chargeDir;
  e.chargeDir = null;
  for (let i = 0; i < 4; i++) {
    const nx = e.x + dir.x;
    const ny = e.y + dir.y;
    if (nx === state.player.x && ny === state.player.y) {
      const taken = hurt(state, 3, 'a goat charge');
      say(state, `The goat slams you for ${taken}. Bracing or sidestepping answers a charge.`);
      counter(state, e);
      return;
    }
    if (BLOCKING.has(tileAt(state.world, nx, ny)) || enemyAt(state, nx, ny)) {
      e.stunned = 2;
      say(state, 'The goat smashes into rock and stuns itself. Free hit!');
      return;
    }
    e.x = nx; e.y = ny;
  }
}

function enemyAttack(state, e) {
  const p = state.player;
  if (e.kind === 'crow') {
    if (p.braced) { e.hp -= 2; say(state, 'You swat the crow mid-swoop (2 dmg).'); if (e.hp <= 0) kill(state, e); return; }
    if (p.stones > 0) { p.stones -= 1; say(state, 'The crow steals a throwing stone and is gone upward.'); }
    else if (p.potions > 0) { p.potions -= 1; say(state, 'The crow steals a potion!'); }
    else { const t = hurt(state, 1, 'a thief crow'); say(state, `The crow pecks you for ${t}.`); }
    e.x += e.x < p.x ? -2 : 2;
    return;
  }
  let dmg = CREATURES[e.kind].dmg;
  if (e.kind === 'wolf') {
    const pack = state.enemies.some((o) => o !== e && o.hp > 0 && dist(o, p) <= 1);
    if (pack) dmg = 4;
  }
  if (e.kind === 'shade') {
    if (hasGear(state, 'lantern')) { say(state, 'The shade recoils from your lantern light.'); return; }
    p.stamina = Math.max(0, p.stamina - 2);
  }
  const taken = hurt(state, dmg, `the ${CREATURES[e.kind].name}`);
  say(state, `The ${CREATURES[e.kind].name} hits you for ${taken}${p.braced ? ' (braced)' : ''}.`);
  counter(state, e);
}

function counter(state, e) {
  if (!state.player.braced || e.hp <= 0) return;
  const dmg = hasGear(state, 'shield') ? 2 : 1;
  e.hp -= dmg;
  say(state, `Your brace counters for ${dmg}.`);
  if (e.kind === 'beast') raiseFear(state, e, 1);
  if (e.hp <= 0) kill(state, e);
}

function stepToward(state, e, goal) {
  const options = [
    { x: e.x + Math.sign(goal.x - e.x), y: e.y },
    { x: e.x, y: e.y + Math.sign(goal.y - e.y) },
    { x: e.x + Math.sign(goal.x - e.x), y: e.y + Math.sign(goal.y - e.y) },
  ].filter((c) => (c.x !== e.x || c.y !== e.y));
  for (const c of options) {
    if (!inMap(c.x, c.y)) continue;
    if (BLOCKING.has(tileAt(state.world, c.x, c.y))) continue;
    if (enemyAt(state, c.x, c.y)) continue;
    if (c.x === state.player.x && c.y === state.player.y) continue;
    if (tileAt(state.world, c.x, c.y) === '~' && e.kind !== 'crow') continue;
    e.x = c.x; e.y = c.y;
    return;
  }
}

function checkEnd(state) {
  const p = state.player;
  if (p.hp <= 0) {
    state.phase = 'ended';
    state.outcome = {
      won: false,
      headline: 'THE MOUNTAIN KEEPS YOU',
      detail: `Death ends the run: killed by ${p.lastCause ?? 'the pass'} in Region ${regionOf(p.x, p.y)}, ${state.world.regionNames[regionOf(p.x, p.y) - 1]}. No reload, no second life — the next seed is a new mountain.`,
    };
    say(state, state.outcome.headline);
    return;
  }
  const home = tileAt(state.world, p.x, p.y) === 'H';
  if (home && state.world.quest.done) {
    state.phase = 'ended';
    state.outcome = {
      won: true,
      headline: 'HOME BEFORE THE STORM',
      detail: `${state.world.quest.title} complete: ${state.world.quest.name}. You crossed the changed pass and reached the trailhead alive.`,
    };
    say(state, state.outcome.headline);
  }
}

export function scoreOf(state) {
  const p = state.player;
  return Math.max(0,
    (state.world.quest.done ? 500 : 0) +
    (state.outcome?.won ? 500 : 0) +
    state.visited.size * 40 +
    state.kills * 25 +
    p.hp * 5 -
    state.turn);
}
