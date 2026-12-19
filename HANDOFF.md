# Salipeli — implementation handoff to Opus

**19 December 2026 · Direction accepted · Playable baseline committed on `dev` · Not released**

The playable baseline is commit `0b115b9` on branch `dev` (packages A–E + layout data). `captures/` stays local and is gitignored. **Git policy (owner, 19 Dec):** commit and push shipped, playable packages to `origin dev`. Pushing to `main` runs `.github/workflows/deploy.yml`, a **production** AWS deploy. Push to `main` only on an explicit owner go-ahead, and only after package F has adapted that workflow. Never clean, reset or stash the working tree. No AWS account or region has been approved.

## Start here

> Continue Salipeli in the existing checkout. Read HANDOFF.md, then CONTRACT.md and spec.md §12. Keep the approved Nordic room and illustrated gym regulars. Start at the first unchecked package (the 240 m² layout packages L1–L6 below come after E/F's local parts) and complete that package only. Use the actual game, not a mock-up. Show screenshots of any visual changes. Run the relevant checks below, record the result and remaining failures here, and report the next package. No balance changes, redesign or release. Git: commit to the package branch; pushing follows the git policy above. Do not treat the initial spec's pixel style or schedule as current instructions.

Work one package at a time. Keep Finnish player-facing copy in `game/fi.json`. [DELIVERY.md](DELIVERY.md) describes the experience; [CONTRACT.md](CONTRACT.md) gives the interfaces; [spec.md](spec.md) is the original Finnish brief. Later design decisions here override conflicting art instructions. Do not silently resolve new scoring or scope conflicts.

## Visual baseline — keep, don't re-pitch

The owner accepted the **direction**, not every pose or release criterion. Original illustrated gym caricatures: grounded adult proportions, recognisable builds, fine contours, warm directional shading and humour from stances, faces and kit. The user's illustrated gym lineup is the primary reference, not fighting-game characters. The Bulk inspired Möykky-Make's contrast between deadpan stillness and an all-out roar. Keep the Finnish names, not the example roster.

| Inspect | What to preserve |
|---|---|
| [Ten regulars](captures/29-gym-regulars.png) · [idle & flex](captures/19-full-cast.png) | Make's beard, barbell shirt, belt and wraps; Jonna's ponytail and mint/pink kit; Tuula's bun, freckles and yellow vest; Tiina's puff, hoops and berry top; Kalle's glasses and blue tracksuit. NPCs have distinct silhouettes. |
| [Comparison](captures/18-athlete-comparison.png) · [arm sequences](captures/20-arm-study.png) | Compare row 2 to row 1. No plastic highlights, ball joints, dark transverse seams or disconnected hands. Inspect bends and the 3.5→0 wrap. [First pass](captures/17-cast-before.png) is rejected, not a target. |
| [Selection](captures/21-tiina.png) · [phone](captures/26-mobile-roster.png) | Same faces on cards, in game and results. No raised stray hand on Tiina. Five cards at once, no carousel. |
| [Room](captures/04-nordic.png) · [spawn](captures/22-training-floor.png) · [Make](captures/30-make.png) · [roar](captures/31-make-roar.png) | Nordic daylight, oak, lake, soft shadows. Player arrow, foot ring, NPCs, station labels and speech must read at game scale. |
| [Set](captures/23-set-options.png) · [squat](captures/24-squat.png) · [result](captures/25-result.png) · [mobile floor](captures/27-mobile-floor.png) · [controls](captures/28-mobile-controls.png) | No deck until arrival. Labels remain tappable after moving. Panel must not hide the player. Random outcomes and crowd poses vary. |

The scripts **replace** captures 18–31 (except 21-tiina-indexed). Before editing visuals, preserve the affected references under a new local name; never overwrite 17. Use a new descriptive filename for each package's proof. `studies/`, `comic-study/`, old `game/art/body.ts`, `room.ts`, and `portraits/` are not the production look. `nordic-study/` **is** the current room source.

## Reproduce the checkpoint

Node 24 and installed Google Chrome worked locally. Use the lockfile (`npm ci` on a fresh, fully copied project only). In the desktop app start **Salipeli** (Vite dev 5173) and **Salipeli build** (preview 4173, after building) via `.claude/launch.json`. Outside the app use `npm run dev` and `npm run preview` in separate terminals. Keep remote leaderboard disabled for the baseline. `BROWSER_CHANNEL` can override the Chrome channel. Do not test while changing files on the dev server: hot reload restarts a workout.

| Run from repository root | Checkpoint result / scope |
|---|---|
| `npm test` | 106/106 across 8 files (scoring, API, routes, crowd, poses, board, nickname, rules). Add tests rather than preserving a fixed count. |
| `BASE_URL=… node tests/flows.mjs` | 14/14 gameplay flows on the integrated production build. |
| `BASE_URL=… node tests/ranking.mjs local` | 27/27 (remote mode with `tests/mock-api.mjs`: 13/13 at package D). |
| `npm run build` | Strict TS + Vite OK. Total `dist` 2,131,819 bytes uncompressed, below 5 MB. Room 663 kB + bar patches 43 kB. Not a network timing measurement. |
| `node backend/build.mjs` | Three local Lambda bundles built. No SAM validation or AWS calls. |
| `node tests/athletes.mjs --check` | Requires **dev** server for TS imports (`DEV_URL`). 10 actors × 20 poses × 8 frames × 4 fatigue levels = 6,400 canvases; zero edges with alpha >120. Does not check internal seams, grip placement or scenery. Inspect the sheets. |
| `BASE_URL=http://localhost:4173 node tests/capture.mjs` | Production Chrome passed: Tuula rack set, finish, local board, replay as Tiina, shifted sign, portrait auto-pause with panel open, finish, replay as Make and roar. Three starts, not three full-length workouts. Checks browser exceptions. |

Always run tests and build. For scene/UI changes run production capture, for art also run the athlete check, and for shared/API changes rebuild Lambdas. Inspect screenshots, not just exit codes. If a tool or device is missing, mark it **not run**. Keep `VITE_USE_REMOTE_LEADERBOARD` unset or false except for explicitly isolated local mocks or an authorised environment.

## Status by package (19 December 2026, parallel pass)

Packages ran in parallel with separate file ownership, each against its own production build. Then everything was integrated and re-verified on one build (see the checkpoint table).

### [x] A — Machine contact and movement
`node tests/stations.mjs <id>` plays every unlocked exercise at its real machine and writes `captures/40-stations-<id>.png` plus full-resolution `captures/stations/<id>-<station>.png` (rep phases, set done, idle). Sheets exist for jonna (13 moves), tiina (11) and make (7). `Stage.stance()` in `game/stage.ts` puts bodies on the baked bench, leg press, cable seat and extension; the sprite's own duplicate bench/press furniture was removed. The platform step ramps over the last tile, and an idle actor gets the resting bar drawn in front of the shins. The phone scroller only picks seated machines (`crowd.ts`).
**Open:** the baked extension roller stays at rest while the drawn pad moves; moving barbells are horizontal against diagonal baked bars (resting bar always hidden during the lift); getting on/off a machine is an instant pose change; regulars may walk close to a platform lift; 812×375 station sheets not run.

### [x] B — Gameplay regressions
`BASE_URL=… node tests/flows.mjs [flow…]` (14 flows, `SHOTS=1` for images) seeds `crypto.getRandomValues`, drives `page.clock` and forces outcomes from test code only. It covers busy machines and routes, locks for all characters, presets and memory, crossing, audience, plate, roar, exhaustion, pause, four replays, coverage, result actions and the protected machine. Every finished workout's breakdown is compared to `replay()`. Fixes: visitors could take the machine the player stood on; a floor tap on a machine's own tile now counts as choosing that machine (busy check applies); labels avoid speech bubbles.

### [x] C — Pacing (simulation; human sessions still wanted)
`npx vite-node tools/pacing.ts` (`-- --seeds N`, `--log id:strategy:seed`, `--set key=value` for in-memory what-ifs). Method and recording template: [docs/pacing.md](docs/pacing.md). At the original 100 energy the median was 3:15 with ~0 % of runs in 6–10 min.
**Owner-approved change, applied:** `maxEnergy` 100 → **250**; when the protein bar and its +25 shake were removed (19 Dec), the owner raised it to **275** to keep the same energy budget and run length. This deviates from spec §4.1. Result titles moved to [250, 750, 1750, 3000] (`game/view.ts`). Fatigue art (60/35/15 %) and the screen dim (<15 %) now scale with `maxEnergy`. The device board key moved to `salipeli.bests.2`, so old 100-energy scores aren't mixed in. After the change (40 seeds × 15 combinations): median 7:21, 78 % of runs in 6–10 min, cautious players often over 10 min; titles split 10/6/40/41/3 %. `scoreLimit` is now 108,625. Record 5–10 real sessions before any further tuning.

### [x] D — Local ranking, privacy and failure handling
`tests/board.test.ts`, `tests/nick.test.ts`, `tests/ranking.mjs local|remote` with `tests/mock-api.mjs` (same-origin mock; the nickname prefix selects reject/fail/slow). Fixed: HTML injection through a server rank, duplicate submissions per token, a second tab's scores being overwritten, competition ranking for ties (1, 2, 2, 4), honest memory-only labels, share outcomes (cancel does nothing, unsupported downloads), and NFC nicknames. The nickname filter also catches stretched spellings (shared with the backend).

### [ ] E — Real mobile gate
Throttled desktop measurements and the owner's device checklist: [docs/perf.md](docs/perf.md), [docs/device-checklist.md](docs/device-checklist.md), `tests/perf.mjs`. Physical iPhone/Android sign-off is still required and cannot be done locally.
**Applied (19 Dec):** perf findings 1 (plain textures + eager canvas release; `getImageData` gone from the profile), 3 (shadow repaint per whole keyframe, roughly halved), 4 (room prefetch on the roster), 5 (safe-area scaling, device check needed), 6 (label write guard via `dataset.at`), and 2: **frame cache 96 → 160, owner-approved**. Flows 14/14, athletes check 0/6400 clipped.

### [ ] F — Cloud gate (owner instruction required)
Read [docs/deploy-plan.md](docs/deploy-plan.md) first. Remote `main` adds only `.github/workflows/deploy.yml` (fast-forward, no conflicts). As written it cannot deploy this game: it builds an npm workspace `game` into `game/dist`, deploys Lambdas only if `backend/src/{session,post-score,get-scores}.ts` exist, never sets `VITE_USE_REMOTE_LEADERBOARD`, and deploys to prod on every push to `main`. Its only run failed at checkout. Adapt the workflow to `infra/template.yaml` in the same push as the game. Before any push, the owner must confirm the AWS account and region, whether there's a dev stack first, the push trigger, and the commit scope (leave out `captures/`). Do not push or deploy by implication.

## 240 m² layout phase (owner approved the defaults on 19 Dec)

Plan and implications: [docs/layout-plan.md](docs/layout-plan.md). Measured plan: [docs/gym-layout-measured.svg](docs/gym-layout-measured.svg). The PDF page crops the bottom row; `tools/layout/measured.json` comes from its vector data.

**Approved decisions (spec deviations):**
- Follow camera, drag-pan and area chips. No whole-gym zoom-out on phones.
- About 10 NPCs (spec: 4–6).
- The danger sector is the plan's painted strip. Only the segment of the lane in use is active. **It is hidden from the player** (owner, 19 Dec): no painted strip, overlay or warning bubble, and the player's route does not avoid it. The only visible cue is the lifter's reaction when the player walks in front during a snatch (Tempaus) or clean & jerk (Työntö) set; deadlifts on the platform carry no hazard.
- **Flexibility** (owner, 19 Dec): Maastaveto and Takakyykky are always available; flexibility below their mobility requirement adds failure risk. Tempaus and Työntö are always available, but with too little flexibility they always fail ("En mä taivu tähän!"), and the replay rejects a success. Other exercises keep the mobility lock.
- **Compact set panel** (owner, 19 Dec): no percentage presets.
- **NPC focus** (owner, 19 Dec): an NPC does about 4 sets on one station with rests in between, then picks the next exercise. Little aimless walking.
- "Ovi" and "Peiliseinä" are not shown (owner, 19 Dec). Starting energy is 250 (lowered from 275 with the steady drain, owner 19 Dec).
- Phase 1 keeps the 13 exercises, each runnable on several stations of its kind.
- The mirror wall is behind the dumbbell racks. **The protein bar (Protskubaari) and its energy shake are removed entirely** (owner, 19 Dec): no bar station, no `shake` action in the rules (server redeploy with the next backend release), no energy top-up. Proteiini-Pena stays and drinks from his own shaker.
- Frame cache is 160.

**Map:** `node tools/layout.mjs [--ascii]` generates `game/gym-240.json` (Tiled isometric, 30×18 tiles ≈ 0.76 m, L-shaped).
- 21 `station` points (unique `name`, `kind` = equipment.json station, `front`, `through`) and 17 NPC `use` points.
- Footprints, glass wall with opening, door/spawn, 3 platform lanes with `hazard` segments, areas.
- Edit the measured JSON or the spec table in the tool, not the output by hand; or edit in Tiled and stop regenerating.

**World contract:** screen = (760 + (x−y)·37.46261, 170 + (x+y)·17.52461) in logical units. The world is 1760×1060 logical; room art is baked at 5/3.

| Package | Status | Owner files |
|---|---|---|
| L0 map data + generator | [x] done | `tools/layout*`, `game/gym-240.json` |
| L1 camera/world, routing, labels, culling, flows | running (worktree) | floor, gym, hud, main, style.css, crowd (map only), stage actor code, flows |
| L2 room split + equipment art + stances | running (worktree) | nordic-study, `game/room.ts`, room assets, stance data |
| L3 idle animation set | running | sprites/pose.ts, athletes/figure.ts, athlete.ts, poses tests |
| L4 ~10 NPCs, area routines, chat pairs, player fidgets | after L1+L3 | crowd.ts, casting |
| L5 pacing with real paths, viewer/score re-tune, captures | after L4 | tools/pacing.ts, tests |
| L6 optional ~7 new exercises + backend redeploy | owner gate | shared/, backend |
| L7 rare events (stuck bench, vomit + cleaning, smelling salts, Herwannan Hauiskääntö club, spotting) | after L5; rules v2 | see [docs/backlog.md](docs/backlog.md) |
| L8 early-exit roast after a single set | after L1, client only | view/hud, fi.json |

## Owner change list (19 Dec, second pass)

Applied on `claude/eager-thompson-rk9vsc`: phone fit (the stage is re-measured on every viewport change; the first measurement on Android could be stale and cut off the HUD), fullscreen + landscape lock on the first tap and a web manifest, cast names without prefixes (Make is shown as **Raudo**; the id stays `make`), hamburger menu icon, gym backdrop on the menu and result screens, white NPC comic bubbles that stay up ~3.4 s, steady energy drain, 0 % risk at the lightest load, `maxEnergy` 250 (board key `salipeli.bests.3`). Room: white brick walls, no windows, no wood panelling, no posters, no plants, no glass partition (the back room is open to the hall), three whiteboards (two in the hall, one in the stretch room), wider platform, rack 2 next to the squat stand, cable high pulley turned and back to back with the low row, pulldown/shoulder press/cardio/stretch-room machines turned 180°, a real hack squat machine, benches spread evenly along the south wall, a low plain crate stencilled "HERWANNAN HAUISKÄÄNTÖ". Pacing after these changes (`npx vite-node tools/pacing.ts -- --seeds 40`, simulator follows the drain): median 5:41 (was 7:21), 36 % of runs in 6–10 min, titles 9/13/58/19/0 %, `scoreLimit` 99,020. Every machine is a player station with its own exercise (see CONTRACT.md); new poses are in `game/art/sprites/pose.ts`, placements in `game/room.ts`. Layout overrides are tile boxes in `tools/layout.mjs` (`moved`). Checks on this pass: `npm test` 164/164, `tests/flows.mjs` 20/20, `tests/ranking.mjs local` 27/27, `tests/roast.mjs` 6/6, `tests/capture.mjs` OK, build and Lambda bundles OK. `tests/athletes.mjs --check` **not run** (needs the local, gitignored `captures/17-cast-before.png`). Physical phone check still needed. `BROWSER_PATH` runs the bake and the browser tests on a Chromium binary instead of the Chrome channel.

## Contracts to preserve

- `game/main.ts` owns lifecycle, selection and interruption. `game/view.ts`, `style.css`, `gym.css`, `hud.ts` own Finnish DOM overlays. `game/gym.ts` owns the Phaser workout clock, movement and events. `game/audio.ts` owns gesture-unlocked Web Audio. Logical 960×540, backing canvas 1600×900. Destroy workout-specific textures and handlers on replay, keep room assets. Bound body frame cache to 160 (owner-approved, perf finding 2).
- `game/art/sprites/pose.ts` defines the rig. `athlete.ts` composes the limbs, props and `faces.ts`; `athletes/figure.ts` paints anatomy and clothes. `portrait.ts` crops the same vector paths before rasterisation. Body texture 256×216 by default, bottom-centre, half-scale. Four keys + four half-frames; reps remain 500 ms. Do not restore separate old heads.
- `shared/types.ts`, `equipment.json`, `balance.json`, `scoring.ts` are shared by client and server. Use `risk`, `maxKg`, `replay` and computed `scoreLimit`, not a second formula. Store lifts at start time, apply them at completion. No overlapping actions. Last lift may overdraw, then stop. No numeric energy in UI. No energy top-up (protein bar removed); `maxEnergy` 250 plus a steady drain of 0.1 per second of active time; the lightest load has 0 % risk. Fatigue art and dim use fractions of `maxEnergy`. Roar costs 5, next set only, 60 s expiry; repeat within 180 s halves benefit. Successful coverage splits by group; ≥1 earns a group, >50% successful work in one group penalises. Show and embarrassment start at ≥90% load, up to 3 viewers with 16 s attention delay. Crossing: 1.5 s warning, 6 s active, −100, freeze 2 s, cooldown 3 s. Plate: −25 only directly after eligible failed lift. Flexibility: deadlift/squat always available (+0.15 risk per missing L point), snatch/jerk available but always fail below mobility (replay rejects success), others locked (see CONTRACT.md). The deck has no % presets; first visit starts at `safeLoad` (75 %) of Wmax. Do not hardcode these outside shared rules.
- **Adding an exercise:** data row with unique ID, existing station, groups, base, mobility, c/k/s; Finnish `moves` label; pose and any prop; include it in `tests/athletes.mjs`, route/mobility/scoring and contact tests. Keep the L1 cable crunch for Make's core coverage. Use explicit mobility data over flavour text.
- **Adding a physical station:** also add `game/gym.json` object (grid ×32), Finnish station label, route/solid footprint and NPC handling, adjust `nordic-study/` models and bake with `node nordic-study/bake.mjs` against dev only when authorised to change scenery. Check both WebPs, patches and `game/floor.ts` projection. JSON alone does **not** move baked furniture. A fully rearrangeable room needs a separate design decision.

Stop and report if a package needs a changed art direction, new data collection, scoring redesign, external publication or credentials. PWA, daily challenges, ghosts and extra machines are not part of this closure pass.
