// render.js — draws the whole run as ASCII on one canvas: the nine-region
// pass on the left, and a panel that names the seed, region, quest, true clue,
// gear and the tactical choice in front of you. Readable at a glance, and
// readable shrunk in a screenshot.

import { MAP_W, MAP_H, REGION_W, REGION_H, regionOf, GEAR, CREATURES } from './world.js';
import { intents, telegraphTiles, scoreOf, hasGear } from './engine.js';

const W = 1280;
const H = 800;
const MAP_X = 16;
const MAP_Y = 78;
const CELL_W = 14;
const CELL_H = 22;
const PANEL_X = 788;
const PANEL_W = W - PANEL_X - 16;

const TILE_STYLE = {
  '.': ['#a2936f', null], ',': ['#71975a', null], 'T': ['#2e6b3e', null],
  '^': ['#c9b18a', '#2a2118'], '#': ['#6b7280', '#1c2129'],
  '~': ['#57b7e8', '#0d2c42'], '=': ['#cfeef7', '#17394a'],
  ':': ['#b09a72', '#241d14'], '%': ['#8b7bb8', '#171126'],
  '"': ['#7fae4c', '#1a2a12'], '>': ['#ffd166', '#33270d'], '<': ['#ffd166', '#33270d'],
  '+': ['#ffe9a8', '#3a2f14'], 'H': ['#ffffff', '#14532d'],
  '*': ['#ffd700', '#4a3600'], 'S': ['#e9d5ff', '#3b1d5e'], '?': ['#7dd3fc', '#0c2a3a'],
};
const REGION_TINT = [
  'rgba(207,238,247,0.07)', 'rgba(87,183,232,0.06)', 'rgba(255,209,102,0.07)',
  'rgba(46,107,62,0.10)', 'rgba(139,123,184,0.10)', 'rgba(255,140,66,0.07)',
  'rgba(95,122,74,0.10)', 'rgba(176,154,114,0.09)', 'rgba(127,174,76,0.09)',
];

export function draw(ctx, state, timeMs = 0) {
  ctx.fillStyle = '#0b0f14';
  ctx.fillRect(0, 0, W, H);
  drawHeader(ctx, state);
  drawMap(ctx, state, timeMs);
  drawPanel(ctx, state);
  drawFooter(ctx, state);
  if (state.help) drawHelp(ctx);
  if (state.phase === 'ended') drawOutcome(ctx, state);
}

function text(ctx, str, x, y, size, color, bold = false, align = 'left') {
  ctx.font = `${bold ? '700 ' : ''}${size}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

function wrap(ctx, str, x, y, maxWidth, size, color, lineHeight, bold = false) {
  ctx.font = `${bold ? '700 ' : ''}${size}px ui-monospace, Menlo, Consolas, monospace`;
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, cy, size, color, bold);
      cy += lineHeight;
      line = word;
    } else line = trial;
  }
  if (line) { text(ctx, line, x, cy, size, color, bold); cy += lineHeight; }
  return cy;
}

function box(ctx, x, y, w, h, title) {
  ctx.fillStyle = '#11161f';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#2c3646';
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  if (title) text(ctx, title, x + 10, y + 19, 13, '#ffd166', true);
}

function drawHeader(ctx, state) {
  const { quest } = state.world;
  text(ctx, 'WHEN THE MOUNTAIN CALLS', 16, 36, 27, '#f3e9c8', true);
  text(ctx, 'the ASCII roguelike · nine regions · one quest · death ends the run', 16, 58, 14, '#93a4bb');
  const phase = state.phase === 'return' ? 'RETURN — the pass has changed!'
    : state.phase === 'ended' ? 'RUN OVER' : 'OUTWARD';
  text(ctx, `SEED ${state.seed}   TURN ${state.turn}   ${phase}`, W - 16, 36, 17,
    state.phase === 'return' ? '#ff9d76' : '#7dd3fc', true, 'right');
  text(ctx, `QUEST: ${quest.title} — ${quest.name}${quest.done ? '  [DONE: get home to H]' : ''}`,
    W - 16, 58, 15, '#ffd700', true, 'right');
}

function drawMap(ctx, state, timeMs) {
  const { tiles, regionNames } = state.world;
  // Region tints first, so the nine regions read as nine places.
  for (let r = 0; r < 9; r++) {
    const rx = MAP_X + (r % 3) * REGION_W * CELL_W;
    const ry = MAP_Y + Math.floor(r / 3) * REGION_H * CELL_H;
    ctx.fillStyle = REGION_TINT[r];
    ctx.fillRect(rx, ry, REGION_W * CELL_W, REGION_H * CELL_H);
  }
  const telegraph = new Set(telegraphTiles(state).map((t) => `${t.x},${t.y}`));
  const pulse = 0.65 + 0.35 * Math.sin(timeMs / 280);

  ctx.font = '700 16px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const glyph = tiles[y][x];
      const [fg, bg] = TILE_STYLE[glyph] ?? ['#ccc', null];
      const px = MAP_X + x * CELL_W;
      const py = MAP_Y + y * CELL_H;
      if (bg) { ctx.fillStyle = bg; ctx.fillRect(px, py, CELL_W, CELL_H); }
      if (telegraph.has(`${x},${y}`)) {
        ctx.fillStyle = 'rgba(239,68,68,0.68)';
        ctx.fillRect(px, py, CELL_W, CELL_H);
      }
      if (state.changedTiles.has(`${x},${y}`)) {
        ctx.strokeStyle = '#e879f9';
        ctx.strokeRect(px + 0.5, py + 0.5, CELL_W - 1, CELL_H - 1);
      }
      ctx.fillStyle = glyph === '*' ? `rgba(255,215,0,${pulse})` : fg;
      ctx.fillText(glyph, px + CELL_W / 2, py + 16);
    }
  }
  // Region labels over the terrain.
  for (let r = 0; r < 9; r++) {
    const rx = MAP_X + (r % 3) * REGION_W * CELL_W + 4;
    const ry = MAP_Y + Math.floor(r / 3) * REGION_H * CELL_H + 4;
    const label = `R${r + 1} ${regionNames[r]}`;
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    const w = ctx.measureText(label).width + 8;
    ctx.fillStyle = 'rgba(5,8,12,0.72)';
    ctx.fillRect(rx, ry, w, 15);
    text(ctx, label, rx + 4, ry + 12, 11, '#dbe7f5', true);
  }
  // Items, creatures, adventurer.
  ctx.font = '700 16px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  for (const item of state.items) {
    const px = MAP_X + item.x * CELL_W;
    const py = MAP_Y + item.y * CELL_H;
    ctx.fillStyle = '#083344';
    ctx.fillRect(px, py, CELL_W, CELL_H);
    ctx.fillStyle = item.kind === 'potion' ? '#f472b6' : '#22d3ee';
    ctx.fillText(item.kind === 'potion' ? '!' : GEAR[item.kind].glyph, px + CELL_W / 2, py + 16);
  }
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const px = MAP_X + e.x * CELL_W;
    const py = MAP_Y + e.y * CELL_H;
    ctx.fillStyle = e.kind === 'beast' ? '#7f1d1d' : '#3a1420';
    ctx.fillRect(px, py, CELL_W, CELL_H);
    ctx.fillStyle = e.stunned > 0 ? '#9ca3af' : '#fb7185';
    ctx.fillText(CREATURES[e.kind].glyph, px + CELL_W / 2, py + 16);
    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(px + 1, py + CELL_H - 3, (CELL_W - 2) * (e.hp / e.maxHp), 2);
    }
  }
  const p = state.player;
  const px = MAP_X + p.x * CELL_W;
  const py = MAP_Y + p.y * CELL_H;
  ctx.fillStyle = '#facc15';
  ctx.fillRect(px - 1, py - 1, CELL_W + 2, CELL_H + 2);
  ctx.fillStyle = '#111827';
  ctx.font = '700 18px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('@', px + CELL_W / 2, py + 17);
  ctx.strokeStyle = '#2c3646';
  ctx.strokeRect(MAP_X - 0.5, MAP_Y - 0.5, MAP_W * CELL_W + 1, MAP_H * CELL_H + 1);
}

function bar(ctx, x, y, w, frac, color) {
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(x, y, w, 12);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, 12);
}

function drawPanel(ctx, state) {
  const p = state.player;
  const { quest, regionNames } = state.world;
  const region = regionOf(p.x, p.y);
  let y = MAP_Y;

  box(ctx, PANEL_X, y, PANEL_W, 86, `@ ADVENTURER — Region ${region}/9 · ${regionNames[region - 1]}`);
  text(ctx, `HP ${p.hp}/${p.maxHp}`, PANEL_X + 10, y + 42, 15, '#fda4af', true);
  bar(ctx, PANEL_X + 92, y + 31, 150, p.hp / p.maxHp, '#e11d48');
  text(ctx, `Stamina ${p.stamina}/${p.maxStamina}`, PANEL_X + 256, y + 42, 15, '#a7f3d0', true);
  bar(ctx, PANEL_X + 380, y + 31, 76, p.stamina / p.maxStamina, '#10b981');
  text(ctx, `Stones ${p.stones} [T] · Potions ${p.potions} [Q] · Kills ${state.kills} · Seen ${state.visited.size}/9`,
    PANEL_X + 10, y + 68, 14, '#cbd5e1');
  y += 94;

  box(ctx, PANEL_X, y, PANEL_W, 118, `QUEST — ${quest.title}: ${quest.name}`);
  let cy = wrap(ctx, quest.done ? 'Quest done — carry it home to H through the changed pass.' : quest.verb, PANEL_X + 10, y + 40, PANEL_W - 20, 14, '#e5e7eb', 18);
  wrap(ctx, quest.clue, PANEL_X + 10, cy + 2, PANEL_W - 20, 13.5, '#7dd3fc', 17, true);
  y += 126;

  box(ctx, PANEL_X, y, PANEL_W, 108, `PACK ${p.pack.length}/4 — gear gates the danger`);
  if (p.pack.length === 0) {
    text(ctx, 'Empty. Find gear: it turns hazards into roads.', PANEL_X + 10, y + 44, 14, '#94a3b8');
  }
  p.pack.forEach((kind, i) => {
    const gy = y + 42 + i * 17;
    text(ctx, `${i + 1}. ${GEAR[kind].glyph} ${GEAR[kind].name}`, PANEL_X + 10, gy, 14, '#22d3ee', true);
    text(ctx, GEAR[kind].use, PANEL_X + 198, gy, 12, '#cbd5e1');
  });
  if (state.pendingSwap) {
    text(ctx, `Swap? [1-4] drop for ${GEAR[state.pendingSwap.kind].name}, [Esc] keep`,
      PANEL_X + 10, y + 100, 13.5, '#ffd166', true);
  }
  y += 116;

  box(ctx, PANEL_X, y, PANEL_W, 150, 'ENCOUNTER — intents are telegraphed, choose your answer');
  const near = intents(state);
  if (near.length === 0) {
    text(ctx, 'No creature near. The pass is quiet — for now.', PANEL_X + 10, y + 44, 14, '#94a3b8');
    text(ctx, 'Tactics: brace [B] · lure [T] · high ground ^ · scree :', PANEL_X + 10, y + 68, 13, '#cbd5e1');
  }
  near.forEach(({ enemy, text: intent, counter }, i) => {
    const iy = y + 42 + i * 36;
    text(ctx, `${CREATURES[enemy.kind].glyph} ${CREATURES[enemy.kind].name} HP ${enemy.hp}/${enemy.maxHp}: ${intent}`,
      PANEL_X + 10, iy, 13.5, '#fb7185', true);
    text(ctx, `→ ${counter}`, PANEL_X + 10, iy + 17, 13, '#a7f3d0');
  });
  y += 158;

  const logH = MAP_Y + MAP_H * CELL_H - y;
  box(ctx, PANEL_X, y, PANEL_W, logH, state.phase === 'return' ? 'THE PASS HAS CHANGED' : 'LOG');
  let ly = y + 40;
  if (state.phase === 'return' && state.changeNotes.length) {
    for (const note of state.changeNotes) {
      ly = wrap(ctx, `◆ ${note}`, PANEL_X + 10, ly, PANEL_W - 20, 13, '#e879f9', 16, true);
    }
    ly += 4;
  }
  for (const line of state.log.slice(state.phase === 'outward' ? -4 : -1)) {
    if (ly > y + logH - 28) break;
    ly = wrap(ctx, line, PANEL_X + 10, ly, PANEL_W - 20, 12.5, '#b6c2d4', 15);
  }
}

function drawFooter(ctx, state) {
  const y = MAP_Y + MAP_H * CELL_H + 26;
  text(ctx, 'Move arrows/WASD (bump = attack) · [.] wait · [B] brace · [T]+dir stone · [F] sling · [Q] potion · [E] shrine/clue · [?] help · [R]/[N] seed',
    16, y, 14.5, '#dbe7f5', true);
  text(ctx, 'Legend: @ you · H home · + gate · # cliff · T pine · ^ high ground · : scree · ~ river/rope · = ice/crampons · % dark/lantern · > wind/cloak · " thorns/axe',
    16, y + 24, 12.5, '#93a4bb');
  text(ctx, 'Credits: original ASCII art and code by the maker — no external asset packs. Magenta = changed ground. Red = telegraphed charge.',
    16, y + 46, 13, '#7c8aa0');
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(4,7,11,0.88)';
  ctx.fillRect(0, 0, W, H);
  box(ctx, 240, 90, 800, 620, 'HOW TO CLIMB');
  const lines = [
    'One seed, one quest: recover a relic *, break a curse at a shrine S,',
    'or drive out the beast B. The clue is always true. Then get home to H —',
    'but the pass changes behind you: river risen, gates sealed, wind turned.',
    '',
    'Gear gates danger: crampons C cross ice =, rope r fords river ~,',
    'lantern L lights dark % and repels shades, windcloak W holds against',
    'wind >, axe A chops thorns " and hits harder, shield D makes brace',
    'block everything, sling o shoots 4 tiles. Your pack holds only 4.',
    '',
    'Ordinary fights are choices: wolves flank when they corner you, goats',
    'telegraph a charge you can sidestep into rock, crows steal your gear,',
    'shades drain stamina in the dark. Brace [B], lure with a stone [T],',
    'take high ground ^, drag wolves through scree : — or just run.',
    '',
    'Death ends the run and reports its outcome. No reload. Press [?] to close.',
  ];
  lines.forEach((line, i) => text(ctx, line, 280, 150 + i * 30, 17, '#e5e7eb'));
}

function drawOutcome(ctx, state) {
  const o = state.outcome;
  const p = state.player;
  ctx.fillStyle = 'rgba(4,7,11,0.82)';
  ctx.fillRect(0, 0, W, H);
  box(ctx, 290, 150, 700, 470, o.won ? 'OUTCOME REPORT — QUEST COMPLETE' : 'OUTCOME REPORT — DEATH ENDS THE RUN');
  text(ctx, o.headline, W / 2, 230, 34, o.won ? '#ffd700' : '#fb7185', true, 'center');
  let y = wrap(ctx, o.detail, 350, 272, 580, 16, '#e5e7eb', 22);
  const rows = [
    ['Seed', String(state.seed)],
    ['Quest', `${state.world.quest.title} — ${state.world.quest.name} (${state.world.quest.done ? 'done' : 'unfinished'})`],
    ['Turns', String(state.turn)],
    ['Regions visited', `${state.visited.size} of 9`],
    ['Creatures felled', String(state.kills)],
    ['HP remaining', `${Math.max(0, p.hp)}/${p.maxHp}`],
    ['Gear carried', p.pack.map((k) => GEAR[k].name).join(', ') || 'none'],
    ['Score', String(scoreOf(state))],
  ];
  y += 14;
  for (const [label, value] of rows) {
    text(ctx, label, 370, y, 16, '#93a4bb', true);
    text(ctx, value, 560, y, 16, '#f3e9c8');
    y += 28;
  }
  text(ctx, '[R] climb the same seed again · [N] a new mountain', W / 2, y + 26, 16, '#7dd3fc', true, 'center');
}
