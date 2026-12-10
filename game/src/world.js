// world.js — builds the seeded mountain pass: nine connected regions on one
// ASCII map, exactly one quest for the seed, a true clue, gear that gates the
// dangerous ground, and the creatures that live in each region.

import { hashSeed, makeRng, randInt, pick, chance } from './random.js';

export const MAP_W = 54;
export const MAP_H = 27;
export const REGION_W = 18;
export const REGION_H = 9;

export const regionOf = (x, y) =>
  Math.floor(y / REGION_H) * 3 + Math.floor(x / REGION_W) + 1;
export const inMap = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
export const key = (x, y) => `${x},${y}`;

// Region names by position: summit row on top, trailhead bottom-left (R7).
const REGION_NAMES = [
  ['Rimefall Summit', 'Whitehorn Crown', 'The Cold Throne'],
  ['Eagle Shelf', 'Bellweather Ridge', 'Goatfall Steps'],
  ['Last Light Col', 'Sunspill Pass', 'Amber Gate'],
  ['Pinehowl Hollow', 'Wolfwood Shelf', 'Mossdeep'],
  ['The Sunken Choir', 'Lanternless Deep', 'Echo Hollow'],
  ['Windknife Ridge', 'Gale Teeth', 'The Howling Cut'],
  ['Trailhead Pines', 'First Camp', 'Emberfoot'],
  ['Screefoot Flats', 'Stonefall Meadow', 'The Long Shingle'],
  ['Thornmere', 'Briarwater', 'The Drowned Stair'],
];

// Gear: each piece turns one kind of dangerous ground into a road, or bends a
// fight. The pack holds four, so what you carry is a decision, not a list.
export const GEAR = {
  crampons: { glyph: 'C', name: 'Crampons', use: 'ice = is safe, no slipping' },
  rope: { glyph: 'r', name: 'Climbing Rope', use: 'ford the river ~ anywhere' },
  lantern: { glyph: 'L', name: 'Storm Lantern', use: 'lights dark %; shades recoil' },
  cloak: { glyph: 'W', name: 'Windcloak', use: 'wind > cannot shove you' },
  axe: { glyph: 'A', name: 'Trail Axe', use: '+1 damage; chop thorn scrub "' },
  shield: { glyph: 'D', name: 'Pine Shield', use: 'brace [B] blocks all, counter 2' },
  sling: { glyph: 'o', name: 'Sling', use: 'shoot [F] 4 tiles, 2 dmg' },
};
export const PACK_LIMIT = 4;

export const CREATURES = {
  wolf: { glyph: 'w', name: 'Pass Wolf', hp: 6, dmg: 2 },
  goat: { glyph: 'g', name: 'Cliff Goat', hp: 7, dmg: 3 },
  crow: { glyph: 'c', name: 'Thief Crow', hp: 3, dmg: 1 },
  shade: { glyph: 's', name: 'Hollow Shade', hp: 5, dmg: 2 },
  beast: { glyph: 'B', name: 'The Pass Beast', hp: 16, dmg: 4 },
};

const QUESTS = {
  relic: {
    title: 'Recover the Relic',
    verb: 'Take the * relic, then carry it home to H.',
  },
  curse: {
    title: 'Break the Curse',
    verb: 'Stand at the shrine S and channel [E] for 3 turns, then come home to H.',
  },
  beast: {
    title: 'Drive Out the Beast',
    verb: 'Frighten the beast B (hits and thrown stones raise its fear) until it flees, then come home to H.',
  },
};

const RELICS = ['Sun Relic', 'Bell of First Snow', 'Heart of the Pass', 'Pilgrim Crown'];
const CURSES = ['Curse of the Sunken Choir', 'the Long Night Curse', 'Curse of Bells'];
const BEASTS = ['Old One-Eye', 'the Bell-Eater', 'Marrowback'];

/** Generate the whole pass for a seed. Pure and deterministic. */
export function generateWorld(seedValue) {
  const seed = hashSeed(seedValue);
  const rng = makeRng(seed);

  // The seed alone chooses the one quest this run will have.
  const questType = ['relic', 'curse', 'beast'][seed % 3];
  const targetRegion = pick(rng, [3, 3, 2, 6]);
  const regionNames = REGION_NAMES.map((names) => pick(rng, names));

  const tiles = [];
  for (let y = 0; y < MAP_H; y++) {
    const row = [];
    for (let x = 0; x < MAP_W; x++) row.push(groundFor(rng, x, y));
    tiles.push(row);
  }

  carveBorders(rng, tiles);
  carveRiver(rng, tiles);
  scatterHazards(rng, tiles);

  const start = { x: 2, y: 24 };
  tiles[start.y][start.x] = 'H';
  clearAround(tiles, start.x, start.y, 2);

  // Quest objective, far from the trailhead, in the target region.
  const objective = placeInRegion(rng, tiles, targetRegion, ['.', ',', ':']);
  const questName =
    questType === 'relic' ? pick(rng, RELICS)
    : questType === 'curse' ? pick(rng, CURSES)
    : pick(rng, BEASTS);
  if (questType === 'relic') tiles[objective.y][objective.x] = '*';
  if (questType === 'curse') tiles[objective.y][objective.x] = 'S';
  clearAround(tiles, objective.x, objective.y, 1, true);

  // Gear is seeded early enough to matter, never all of it reachable free:
  // the good pieces sit past the ground another piece makes safe.
  const gearSpots = [
    ['crampons', pick(rng, [7, 4])],
    ['rope', pick(rng, [8, 7])],
    ['lantern', 4],
    ['cloak', 5],
    ['axe', 8],
    ['shield', pick(rng, [4, 8])],
    ['sling', 7],
    ['potion', 7],
    ['potion', pick(rng, [5, 6])],
    ['potion', pick(rng, [2, 3])],
  ];
  const items = [];
  for (const [kind, region] of gearSpots) {
    const spot = placeInRegion(rng, tiles, region, ['.', ',', ':'], items);
    items.push({ kind, x: spot.x, y: spot.y });
  }

  // Clue stones: reading one repeats the true clue, word for word.
  const clueStones = [4, 8].map((region) => {
    const spot = placeInRegion(rng, tiles, region, ['.', ','], items);
    tiles[spot.y][spot.x] = '?';
    return spot;
  });

  const enemies = [];
  const spawn = (kind, region, count) => {
    for (let i = 0; i < count; i++) {
      const spot = placeInRegion(rng, tiles, region, ['.', ',', ':', '^', '='], [...enemies, ...items], 6);
      enemies.push({
        kind, x: spot.x, y: spot.y,
        hp: CREATURES[kind].hp, maxHp: CREATURES[kind].hp,
        fear: 0, stunned: 0, lure: null, chargeDir: null, id: enemies.length + 1,
      });
    }
  };
  spawn('wolf', 4, 2);
  spawn('wolf', 5, 1);
  spawn('wolf', 9, 1);
  spawn('goat', 6, 2);
  spawn('goat', 8, 1);
  spawn('crow', 2, 2);
  spawn('crow', 9, 1);
  spawn('shade', 5, 2);
  spawn('shade', 1, 1);
  if (questType === 'beast') {
    enemies.push({
      kind: 'beast', x: objective.x, y: objective.y,
      hp: CREATURES.beast.hp, maxHp: CREATURES.beast.hp,
      fear: 0, stunned: 0, lure: null, chargeDir: null, id: enemies.length + 1,
    });
  }

  const quest = {
    type: questType,
    name: questName,
    title: QUESTS[questType].title,
    verb: QUESTS[questType].verb,
    targetRegion,
    objective,
    done: false,
    clue: trueClue(questType, questName, targetRegion, regionNames, objective),
  };

  return { seed, tiles, regionNames, start, quest, items, enemies, clueStones };
}

/** The clue is generated from the objective's real place: it never lies. */
function trueClue(type, name, region, regionNames, objective) {
  const corner =
    (objective.y % REGION_H < 3 ? 'north' : objective.y % REGION_H > 5 ? 'south' : 'middle') +
    (objective.x % REGION_W < 6 ? '-west' : objective.x % REGION_W > 11 ? '-east' : '');
  const sign = {
    relic: `Raven feathers point uphill: the ${name} (*) lies in Region ${region}, ${regionNames[region - 1]}, its ${corner}.`,
    curse: `Bells toll under stone: the shrine (S) of ${name} stands in Region ${region}, ${regionNames[region - 1]}, its ${corner}.`,
    beast: `Claw marks, fresh: ${name} (B) lairs in Region ${region}, ${regionNames[region - 1]}, its ${corner}. Stones frighten it.`,
  }[type];
  return `TRUE CLUE — ${sign}`;
}

function groundFor(rng, x, y) {
  const region = regionOf(x, y);
  const roll = rng();
  if (region <= 3 && roll < 0.10) return '^';        // high rock, summit row
  if (region === 4 && roll < 0.16) return 'T';       // pinewood
  if (region === 7 && roll < 0.10) return 'T';
  if (region === 8 && roll < 0.22) return ':';       // scree flats
  if (roll < 0.05) return '^';
  if (roll < 0.09) return 'T';
  if (roll < 0.30) return ',';
  return '.';
}

/** Cliff walls between regions, each pierced by two pass gates (+). */
function carveBorders(rng, tiles) {
  const gates = [];
  for (const bx of [REGION_W, REGION_W * 2]) {
    for (let y = 0; y < MAP_H; y++) if (tiles[y][bx] !== '~') tiles[y][bx] = '#';
    for (const band of [0, 1, 2]) {
      for (let i = 0; i < 2; i++) {
        const gy = band * REGION_H + randInt(rng, 1, REGION_H - 2);
        tiles[gy][bx] = '+';
        gates.push({ x: bx, y: gy });
      }
    }
  }
  for (const by of [REGION_H, REGION_H * 2]) {
    for (let x = 0; x < MAP_W; x++) if (tiles[by][x] !== '~') tiles[by][x] = '#';
    for (const band of [0, 1, 2]) {
      for (let i = 0; i < 2; i++) {
        const gx = band * REGION_W + randInt(rng, 1, REGION_W - 2);
        tiles[by][gx] = '+';
        gates.push({ x: gx, y: by });
      }
    }
  }
  return gates;
}

/** The river runs down the middle column of regions (2, 5, 8). */
function carveRiver(rng, tiles) {
  let x = 26;
  const crossings = [];
  for (let y = 0; y < MAP_H; y++) {
    x = Math.max(22, Math.min(31, x + randInt(rng, -1, 1)));
    tiles[y][x] = '~';
    if (chance(rng, 0.5)) tiles[y][x + 1] = '~';
    if (y % 6 === 3) { // stepping stones: the free way across, for now
      tiles[y][x] = '.';
      crossings.push({ x, y });
    }
  }
  return crossings;
}

/** Dangerous ground, each kind answered by one piece of gear. */
function scatterHazards(rng, tiles) {
  const paint = (region, glyph, count) => {
    for (let i = 0; i < count; i++) {
      const spot = placeInRegion(rng, tiles, region, ['.', ',', ':']);
      tiles[spot.y][spot.x] = glyph;
    }
  };
  paint(2, '=', 26); paint(3, '=', 20); paint(1, '=', 14); // ice: crampons
  paint(5, '%', 30); paint(1, '%', 8);                     // dark: lantern
  paint(6, '>', 22); paint(3, '>', 8);                     // wind: cloak
  paint(9, '"', 24); paint(4, '"', 8);                     // thorns: axe
  paint(8, ':', 18);                                       // scree slows wolves
}

function clearAround(tiles, cx, cy, radius, keepObjective = false) {
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (!inMap(x, y)) continue;
      if (keepObjective && x === cx && y === cy) continue;
      if (tiles[y][x] === 'H') continue;
      if (x === cx && y === cy && !keepObjective) continue;
      tiles[y][x] = '.';
    }
  }
}

/** A random tile in a region whose glyph is allowed and not already taken. */
export function placeInRegion(rng, tiles, region, allowed, taken = [], minFromStart = 0) {
  const col = (region - 1) % 3;
  const row = Math.floor((region - 1) / 3);
  for (let tries = 0; tries < 400; tries++) {
    const x = col * REGION_W + randInt(rng, 1, REGION_W - 2);
    const y = row * REGION_H + randInt(rng, 1, REGION_H - 2);
    if (!allowed.includes(tiles[y][x])) continue;
    if (taken.some((t) => t.x === x && t.y === y)) continue;
    if (minFromStart && Math.abs(x - 2) + Math.abs(y - 24) < minFromStart) continue;
    return { x, y };
  }
  return { x: col * REGION_W + 2, y: row * REGION_H + 2 };
}

export const BLOCKING = new Set(['#', 'T']);
export function tileAt(world, x, y) {
  return inMap(x, y) ? world.tiles[y][x] : '#';
}
