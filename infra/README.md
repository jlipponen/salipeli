# Global leaderboard deployment

Production uses an existing private S3 bucket and CloudFront distribution.
CloudFront forwards `/api/*` to the HTTP API in `eu-north-1`, preserving the
path and injecting `X-Origin-Verify`. All clients use relative URLs. Do not
deploy another stack, add CORS or put secrets in Vite variables.

## Local checks

From the repository root, using Node.js 22.12+:

```sh
npm ci
npm run typecheck
npm test -- tests/api.test.ts tests/board.test.ts
npm run build:backend
VITE_USE_REMOTE_LEADERBOARD=true npm run build
node tests/mock-api.mjs dist
```

Open `http://127.0.0.1:4177/` and complete a workout lasting at least one
minute. Check the result and global board. With the mock, a nickname starting
with `Kaatu` simulates an outage; the result should show a device rank and
a warning. Stop the mock with Ctrl+C. The mock is not a validator; Vitest
exercises the real handlers with in-memory SDK replacements. Neither requires
AWS credentials. For device-only play, use `npm run dev` without the flag.

## Production release

Pushes to `main` and manual runs of [deploy.yml](../.github/workflows/deploy.yml)
publish production code after type checks and tests. Confirm the release before
triggering either. The workflow uses these GitHub Actions variables:

| Variable | Target |
| --- | --- |
| `AWS_ROLE_ARN` | OIDC role `salipeli-github-deploy` |
| `AWS_REGION` | `eu-north-1` |
| `S3_BUCKET` | `salipeli-web-171034699777-eu-north-1` |
| `CF_DISTRIBUTION_ID` | `E1NHL66R5MYWZD` |

The frontend job builds `dist/` with the remote board enabled, uploads
`index.html` last and invalidates CloudFront. The backend job checks for all
three `backend/src/` entry points, then uses `npm run build:backend` to create
one `backend/dist/<name>/index.mjs` per function. Each ZIP contains just
`index.mjs` at the root. Lambda provides AWS SDK v3; esbuild includes the
shared workout rules. The deployment role updates code only. The project
owner manages infrastructure, roles and Lambda configuration separately.

### Optional isolated SAM stack

[`template.yaml`](template.yaml) is an alternative for a separately approved,
billable stack, **not** a description of existing production resources.
The workflow never deploys it. Build the backend first. Supply `Stage=dev`
and `HmacParameterName` pointing to a separate, pre-created SSM SecureString
in the stack's region, encrypted with the default SSM key. Pass its absolute
name, not its value. The stack generates its own origin secret in Secrets
Manager, configures CloudFront and Lambda together, and creates a separate
bucket, distribution, HTTP API, functions and table. Unlike production,
its API cache policy allows up to 15 seconds of CloudFront caching.

| HTTP API v2 route | Existing Lambda (`index.handler`, Node.js 22, arm64) |
| --- | --- |
| `POST /api/session` | `salipeli-session` |
| `POST /api/scores` | `salipeli-post-score` |
| `GET /api/scores`, `GET /api/scores/me?nick=Tuula` | `salipeli-get-scores` |

All functions require `ORIGIN_SECRET`. The POST handlers decrypt `HMAC_PARAM`
(`/salipeli/hmac-secret`) via SSM and cache the key per warm runtime. Recycle
both POST runtimes when rotating the key. Never expose either secret to clients.

## Storage and limits

- `TABLE_NAME=salipeli-scores`. Conditional writes keep one best per
  `nick_lower`; only score items have `board=GLOBAL` and enter `board-score`.
  There is no daily board. Nicknames are public, case-insensitive and unauthenticated.
- Sessions are single-use and valid for 60–1,800 seconds. A submitted `version`
  is a string. The server checks the score range and replays the action log
  including energy costs; random outcomes and spectators remain self-reported.
  Negative results stay local.
- Each nickname gets ten valid attempts per rolling hour, including ties.
  Spent nonces and rate-limit items carry Unix-second `ttl` values. Physical
  cleanup depends on table TTL configuration; enforcement does not. Separate
  conditional puts can consume a token before a subsequent write fails.
- `GET /api/scores/me` returns a consistent personal best or 404. Use it to
  verify ambiguous write outcomes. Ranks count strictly higher scores across
  index pages; ties share rank. Index updates are eventually consistent. The
  top list caps `limit` at 50 and allows 15 seconds of browser caching.
  CloudFront does not cache API responses. The HTTP API is limited to five
  requests per second overall (burst ten); fetch on demand, never poll.
