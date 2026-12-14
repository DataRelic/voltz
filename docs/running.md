# Running Voltz

[Quick start](../README.md#run-it-locally) · [Data sources and schedules](context.md) · [Household calculations](bills.md)

## Choose a setup

**For a display or home server**, use `docker compose up --build -d` from the repository root. [The Compose file](../compose.yaml) builds one image, runs it as the unprivileged Node user and stores readings in a named volume. It has a read-only root filesystem and restarts unless stopped. Docker Engine 25 or newer supports the [health check start interval](https://docs.docker.com/reference/dockerfile/#healthcheck).

**For development**, install Node.js 24.12 or newer, run `npm ci`, then `npm run dev`. Vite runs inside the Node service. Reload the page after frontend changes and restart the process after editing the server. Use `npm run build` and `npm start` to test the production bundle. Serving `dist/` alone leaves the app without its API.

**For a second device**, the defaults only accept connections from the machine running Voltz. Use a private reverse proxy or an SSH tunnel to reach it remotely. Pass through the whole site at the URL root, including `/api/snapshot`, `/healthz`, `/data/` and `/assets/`. The app has no built-in accounts or authentication. Review the [provider terms](../README.md#credits-and-reuse) before sharing access.

### Settings

No secrets or environment file are needed. Set these variables in the process environment as appropriate for the way you started the server.

| Setting | Applies to | Default | Effect |
| --- | --- | --- | --- |
| `VOLTZ_PORT` | Compose | `8080` | Changes the host port. The container still listens on 8080. |
| `HOST` | Node | `127.0.0.1` | Selects the network interface. |
| `PORT` | Node | `5173` in development, `8080` in production | Changes the listener port. |
| `VOLTZ_DATA_DIR` | Node | `$XDG_STATE_HOME/voltz/local` or `~/.local/state/voltz/local` | Writable directory for the server’s last successful readings. Compose sets this to `/data`. |
| `VOLTZ_SCREENSHOTS` | Browser tools | `docs/images` for the gallery, disabled for UI tests | Redirects PNGs to a directory of your choice. Use `.cache/screens` for scratch captures. |

For example, to move the host port to 8090, run either of these commands in a POSIX shell.

```sh
VOLTZ_PORT=8090 docker compose up --build -d
```

```sh
PORT=8090 VOLTZ_DATA_DIR="$HOME/.local/state/voltz/test" npm start
```

Give each server process its own state directory. Point multiple displays at the same process so they share upstream requests. After updating the checkout, rerun `docker compose up --build -d` or repeat the npm install and build steps before restarting Node. `docker compose down` keeps the named readings volume.

## What to expect on first boot

1. The server reads any compatible saved results, starts the collectors and begins answering requests. The browser waits for the first complete GB grid frame to draw the display. Without a local copy, the initial start needs Elexon to be reachable.
2. The other cards fill independently. European price requests share a provider quota, so the five zones start roughly 36 seconds apart. A new instance has little station plan history. The previous, current and next half hours load first.
3. The server writes each feed to a temporary file then renames it. A failed refresh keeps the previous reading and its timestamp. Retries back off and respect provider rate limits.
4. The browser checks the snapshot every 25 seconds while visible, more frequently during startup or after a connection problem. The server supports ETags and gzip. Map imagery, overlays, fonts and the station list come from the same origin. There are no external tile requests or analytics.

### Check the service

Use the correct port for your setup. The examples below use the production default.

```sh
curl -fsS http://127.0.0.1:8080/healthz
curl -fsSI http://127.0.0.1:8080/api/snapshot
```

- **`GET /healthz`** reports `ok`, `grid`, `asOf`, `sources` and `failed`. A successful HTTP response means the service is running. Look at `grid` for freshness. It starts as `waiting`, becomes `live`, and changes to `delayed` when the last interval start is more than 20 minutes old. `asOf` is absent before the first grid frame.
- **`GET /api/snapshot`** contains a [typed collection of feeds](../shared/snapshot.ts) and an array of failed keys. Each feed has an `updated` timestamp and a `data` payload. `updated` is when the server accepted the response. The time of the underlying measurement belongs to the data. A failed key can still have saved readings. Individual market series may also have warnings.
- **Data sources** in the footer shows all 17 checks and links to the providers. UTC timestamps in the API are displayed in British local time. Publication lag, a forecast and an operator report each have their own time label.

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| An empty repository after cloning | The working branch is `dev`. Check `git branch --show-current` and that your account has repository access. |
| `npm start` reports a missing build | Run `npm ci` and `npm run build` first. Use `npm run dev` for the development server. |
| TypeScript fails to start | Check `node --version` in the same terminal. The server runs TypeScript directly with Node. |
| The app is waiting for the grid | Check `/healthz`, then the terminal or `docker compose logs --tail=80 web`. The first complete five-minute interval comes from Elexon. A fresh request can take several seconds. |
| Only some European prices appear | Allow 2½ minutes for the initial requests. If a provider returns a rate limit, leave one instance running so the scheduled retries can work. Irish market results are linked separately. |
| The clock moves while a figure stays put | Look at its measurement time and the [publication schedule](context.md#update-intervals). The Scottish transfer updates daily. Some cost reports arrive weekly. |
| Saved readings disappear after restart | Check the state directory and write permissions. For Docker, use the same Compose project and named volume. |
| A home rate disappears or a full year is unavailable | Check that [the quarterly data](bills.md#checking-and-updating-the-figures) covers every day. The app deliberately leaves out incomplete comparisons. |

If outbound access is restricted, the live collectors use HTTPS on `data.elexon.co.uk`, `api.neso.energy`, `api.carbonintensity.org.uk`, `api.pvlive.uk`, `api.open-meteo.com` and `api.energy-charts.info`. Installing dependencies, downloading browsers and rebuilding reference files require their respective download hosts as well.

## Working on Voltz

| Location | Responsibility |
| --- | --- |
| [server](../server) | HTTP, feed scheduling, upstream requests, validation and persistent cache |
| [shared](../shared) | Types, unit conversions, matched periods, evidence links and bill calculations |
| [src/scenes](../src/scenes) | React views for readings, estimates and controls |
| [src/map](../src/map) | Geographic projection, map interaction, cable routes, station layers and wind animation |
| [public/data](../public/data) | Bundled assets needed on first load, including the station catalogue |
| [scripts](../scripts) and [tests](../tests) | Rebuilds, source checks, browser tests and fixture-based tests |

The ordinary build needs no Python tooling, access to the private deployment platform or raw geographic downloads. Use `npm test` and `npm run build` as a first check. The two browser suites expect a running, populated server. They use Playwright Core with Chromium and exercise mobile and desktop layouts, keyboard interaction, price arithmetic, replay, missing data and recovery. Accessibility checks use axe. The simulated failures stay inside the test page.

```sh
npx playwright-core install chromium
npm run test:ui
npm run test:a11y
```

All three browser commands default to the dev server on port 5173. To use the production server instead, append its origin.

```sh
npm run test:ui -- http://127.0.0.1:8080/
npm run test:a11y -- http://127.0.0.1:8080/
VOLTZ_SCREENSHOTS=.cache/screens npm run screenshots -- http://127.0.0.1:8080/
```

Run `npm run screenshots` without `VOLTZ_SCREENSHOTS` to refresh the five README images and the Costs example in the household guide. The [capture script](../scripts/screenshots.ts) uses one real response for all views and includes mains gas on Bills. Check the images and update the dated examples in both documents together.

For occasional maintenance, see the [station rebuild](stations.md#rebuild), [map and weather notes](context.md#weather-and-geography), [Ofgem and ONS verification](bills.md#checking-and-updating-the-figures), [Elexon notes](grid.md) and [NESO calculations](neso.md). Refresh third-party notices with `npm run notices` after changing dependencies.

### Existing deployment

[The project instructions](../AGENTS.md) apply on the owner’s Coretex host. The private deployment script combines the ordinary Compose file with [a Coretex override](../compose.coretex.yaml) for its image and environment files. A separate clone can use the default Compose file directly.
