# IRON HAVOC

Play it: https://rishivexe-alt.github.io/IRON-HAVOC/

A standalone pixel-art football game built around quarterback movement. 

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
