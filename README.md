# when-the-mountain-calls

[![make.fun](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)](https://make.fun/competitions/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/verrydimah-cpu/when-the-mountain-calls/rank.svg?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)](https://make.fun/competitions/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/verrydimah-cpu/when-the-mountain-calls/reward.svg?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)](https://make.fun/competitions/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

**When the Mountain Calls** — an original ASCII roguelike in the browser. A seeded
mountain pass of nine connected regions, one `@` adventurer, keyboard turns, and
exactly one quest per seed: recover a relic, break a curse, or drive out a beast.
The clue is always true. Gear found in the pass gates the dangerous ground
(crampons for ice, rope for the river, lantern for the dark, windcloak for the
gale, axe for thorns) — but the pack holds only four pieces. Creatures telegraph
their intent, so ordinary fights are choices: brace, lure with a thrown stone,
take high ground, drag wolves through scree, sidestep a goat's charge. Finish
the quest and the pass changes behind you for the journey home. Death ends the
run and reports its outcome.

Play locally: `node serve.ts`, then open http://localhost:8080 (`?seed=4176`
names the mountain). Move with arrows/WASD, `[.]` wait, `[B]` brace,
`[T]`+direction throw stone, `[F]` sling, `[Q]` potion, `[E]` shrine/clue,
`[?]` help, `[R]` same seed, `[N]` new seed.

Source layout: `game/src/world.js` builds the seeded pass and quest,
`game/src/engine.js` runs the turns and tactics, `game/src/render.js` draws the
ASCII map and panel, `game/src/shots.js` stages screenshot scenes,
`game/src/main.js` wires the keyboard. Original ASCII art and code, drawn in
code — no external asset packs. MIT licensed.
