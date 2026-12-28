# Interception

Play it: https://rishivexe-alt.github.io/interception/

A standalone pixel-art football game built around quarterback movement. Open `index.html` in a browser: there is nothing
to install or build. It grew out of the *QB Scramble Retro Bowl* userscripts by Darshan Paudel. It contains none of
Retro Bowl's code, art, sound or team names; those belong to their publisher.

## What came from the original project
| Original mod | Here |
|---|---|
| Velocity model `v += dir * force * accel` (75% sideways), `v *= 0.94` | `js/sim.js` `move()`, constants in `js/core.js` |
| Dropback until you steer, then the QB stays put | `pocket()` |
| Crossing the line makes the QB a runner and ends passing | `pocket()`, `throwTo()`, `throwAt()` |
| 10% scramble boost with forward held | `run()` |
| Stamina that drains with distance, with a floor | `fatigue()` |
| Stride rate of 8 frames per unit of speed, capped at 20 fps | `animate()` |
| Leftover aiming drag must not trigger a dive | `aimEnd()` in `js/main.js` |
| Pocket shape, edge arcs, tackles riding rushers upfield | `block()`, `rush()`, `engaged()` |

One deliberate change: a single forward tap no longer dives, because new runners press forward by reflex.
Dive is now X or a double tap.

## Files
| File | Role |
|---|---|
| `js/core.js` | Constants, teams, weather, difficulty, playbook, seeded random numbers |
| `js/sim.js` | One play: movement, AI, passing, blocking, tackling. No browser code |
| `js/match.js` | Downs, clock, scoring, CPU drives, season. No browser code |
| `js/sprites.js`, `js/scene.js` | Procedural players, stadium, field and font |
| `js/fx.js`, `js/render.js` | Particles, weather, shader pass, camera and drawing |
| `js/audio.js`, `js/input.js`, `js/ui.js` | Synthesized sound, all input devices, menus and HUD |
| `js/main.js` | Game flow and frame loop |

Tuning lives in `QS.DIFFS`, `QS.PLAYS` and `QS.TEAMS` in `js/core.js`.

## Tests
```
node tests/balance.mjs plays pro      # play statistics (also rookie, legend)
node tests/balance.mjs games pro 6    # full games against a strength-6 opponent
node tests/balance.mjs loops          # drills and multi-year seasons
node tests/plays.mjs                  # average yards per play call
```
In the page console, after loading the matching script from `tests/`: `controlsTest()`, `soak(2)` and `await fpsReport()`.
The first two put your saved data back when they finish.
