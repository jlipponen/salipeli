# Salipeli

Salipeli is a Finnish-language gym comedy game for the browser, designed for
landscape play on a phone. Choose an athlete, move around the gym, complete
sets, and earn points for balanced training and impressive lifts. Watch your
fatigue and avoid disrupting other lifters.

The game uses TypeScript, Phaser 3 and Vite. Its illustrated Nordic gym and
current gameplay decisions differ from the original Finnish [specification](spec.md);
see [DELIVERY.md](DELIVERY.md) and [CONTRACT.md](CONTRACT.md) for the updated
direction and rules.

## Play

1. Choose one of four athletes and enter a nickname (required).
2. Tap a station or the floor to move; select an exercise, weight and repetitions
   when you reach a station. The camera can also be dragged or moved using area
   buttons.
3. Balance the four muscle groups, use the **Rähise** boost carefully (three
   times per workout), and consider the risk of lifting heavy in front of spectators.
4. Finish from the pause menu before your energy runs out: running dry ends the
   workout and costs a quarter of the score. View your result, leaderboard
   position and shareable result card.

Energy is hidden and does not recover during a workout. Other gym-goers use
equipment, react to lifts and may penalize you for crossing in front of them.
Desktop browsers can use a mouse in place of touch.

Any weight can be chosen, in 2.5, 5 or 10 kg steps. Trivially light sets never
fail and absurd ones always do; in between, every extra kilogram and rep raises
the displayed risk, reps clearly and small weight steps only a little. Low
mobility only raises the odds, most on technical lifts. A failing set gives out
at a random moment during the set. Applause counts up to 2,000 points per workout,
and a set needs a short pause after the previous one. Tap
**Nostolava** to see the platform, then tap the left board for the leaderboard
or the right one for both Herwannan Hauiskääntö record sheets.

Use the fullscreen button at the top right to enter or leave fullscreen. On
iPhone, Safari does not let web pages hide its toolbars. For full-screen play,
tap **Share** and choose **Add to Home Screen**; the game shows this tip on iPhone.

## Run locally

Requirements: Node.js 22.12 or newer and npm. No AWS account is required for
local play.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The default leaderboard is stored on the device.
To build and preview the production site:

```sh
npm run build
npm run preview
```

The build type-checks the project and writes the site to `dist/`. Run unit
and API tests with:

```sh
npm test
```

The soundtrack is pre-rendered by [tools/soundtrack.mjs](tools/soundtrack.mjs):
physically modelled guitars and bass through an amp and cabinet model, synthesised
acoustic drums, reverb and mastering, encoded to MP3 in [game/music/](game/music/).
Run `npm run music` after changing the score, or `npm run music -- <folder>` to also
write WAV previews. To use a licensed recording instead, replace `normal.mp3` and
`boost.mp3` with seamless loops and update their lengths in `soundtrack.json`.

Browser-based checks use Playwright Core and a separately installed Chrome;
see [HANDOFF.md](HANDOFF.md) for commands and [docs/device-checklist.md](docs/device-checklist.md)
for physical-device checks.

## Leaderboard and AWS

The default build uses a device-local leaderboard. Set
`VITE_USE_REMOTE_LEADERBOARD=true` **when building** to enable the global
leaderboard. A remote build expects same-origin `/api/*` routes; if the service
is unavailable, the game falls back to the device board and labels it accordingly.
The flag alone does not start an API server or provision AWS resources.

[deploy.yml](.github/workflows/deploy.yml) publishes to **existing production
resources** on pushes to `main` or manual dispatch. After tests and type checks,
it enables the global board in the frontend build, uploads to S3, invalidates
CloudFront and updates the three Node.js 22 Lambda functions via GitHub OIDC.
The workflow never provisions infrastructure. See [infra/README.md](infra/README.md)
for required variables, local checks and the separate optional SAM stack.

The server checks signed sessions and replays workouts with the shared scoring
rules. Nicknames and best scores are public; nicknames are not authenticated.

## Repository guide

| Path | Contents |
| --- | --- |
| [game/](game/) | Game, interface, Finnish text, artwork and audio |
| [shared/](shared/) | Character data, exercises, balance, scoring and validation shared by client and server |
| [backend/](backend/) | Leaderboard Lambda handlers and bundle script |
| [infra/](infra/) | Existing AWS resources and deployment instructions |
| [tests/](tests/) | Vitest suites and browser checks |
| [tools/](tools/) | Layout generation and pacing tools |
| [nordic-study/](nordic-study/) | Source and tooling for the baked gym artwork |
| [docs/](docs/) | Layout, pacing, performance and device-check notes |

The original [spec.md](spec.md) contains the product goals and planned features;
it is not a guarantee that every feature or release check is complete. See
[HANDOFF.md](HANDOFF.md) for implementation status and outstanding checks.

## License

[MIT](LICENSE)
