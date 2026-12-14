<img src="assets/icon.svg" width="56" height="56" alt="">

# Voltz

Voltz is a live electricity monitor for Great Britain. It follows power moving between England, Scotland, Wales and neighbouring electricity systems, then connects those readings with demand, balancing costs and the regional price of electricity.

[Open the private dev app](https://voltz-dev.datarelic.dev/) on Tailscale.

## Using the display

The app opens on Generation. The default tour moves on every 30 seconds. Interacting with the display pauses the tour. Use the Tour control to resume, or open a view directly using `#generation`, `#flows`, `#demand`, `#wind`, `#costs` or `#bills`. Reduced motion starts with the tour and animation off.

Select **?** beside any headline to see what the figure includes, which period it covers and how to read its units.

Select **[Why?](https://voltz-dev.datarelic.dev/#why)** beside the Voltz logo on any screen. The £ figure estimates the value of all electricity coming into Britain at GB wholesale prices, before subtracting exports. It covers the latest complete hour with both prices and power readings. The explainer shows the calculation by cable and compares exports over the same hour. It links to [reported grid costs](https://voltz-dev.datarelic.dev/#why-grid), [the household bill breakdown](https://voltz-dev.datarelic.dev/#why-bills) and [policy decisions and possible remedies](https://voltz-dev.datarelic.dev/#why-policy). Meter readings alone cannot establish what traders actually paid or how much spending was avoidable.

- **Generation** shows power from GB stations on the main grid, with solar estimates shown separately. Search 1,490 sites and select one for its maximum output, source and any available half-hour plan. Actual output can differ. The atlas covers selected technologies and size thresholds.
- **Flows** shows how much more Britain imported than exported, or vice versa. It combines ten cables into seven labels. Each label spells out the overall direction. Mint arrows point into GB and orange arrows point out. Choose a neighbour for individual cable readings and energy totals. Scrub or replay the last 24 hours.
- **Demand** shows the power Britain draws from the grid, expected peak demand and a separate reading for the Scottish border. The map shows estimated CO₂ emissions per unit of electricity used. Select an area to see the sources of that electricity.
- **Wind** uses hourly winds at 120 metres and metered output from GB wind farms. Follow the dashed forecast into tomorrow or inspect the latest reported wind reductions.
- **[Reductions](https://voltz-dev.datarelic.dev/#reductions)** matches each half hour of reported wind cuts to its ten interconnectors and, when available, the Scottish transfer. Select a bar, then switch from **MW** to **£** for each farm’s indicative net bid payment. Select the net amount beneath the headline to inspect both payment directions. The comparison shows what coincided without assuming one event caused the other.
- **Costs** shows GB wholesale prices in pence per kWh, with the original pounds per 1,000 kWh alongside. The headline can show the latest available half hour while a newer price is pending. The 24-hour estimates include only periods with matching prices. Balancing and Network show what the grid operator spent to balance supply and demand and manage grid limits. These costs overlap.
- **[Bills](https://voltz-dev.datarelic.dev/#bills)** compares one household’s estimated electricity cost for the last 12 complete months with the same usage at one quarter’s prices for a year. Select either total to update the map, the 14 regional prices and the breakdown. Change the annual kWh, or choose **See past rates and enter your kWh** to use the electricity consumed during each price period. The default 2,500 kWh example uses Ofgem’s GB average single-rate Direct Debit prices and assumes more use in winter. Your tariff and usage can change what you pay.

The displayed clock and interval labels use UK time. Data sources lists both the methods and each feed’s last successful check. A live grid typically runs several minutes behind the clock. Weeks, quarters and report months are labelled separately.

## Run locally

Use Node.js 24.12 or newer with npm. Live readings need outbound HTTPS. The application uses public data without API keys.

```sh
npm ci
npm run dev
```

Open [the local app](http://127.0.0.1:5173/). One Node process serves both Vite and the data API. For a production build on loopback use `npm run build` then `npm start`. The production port defaults to 8080. `HOST` and `PORT` override the listener.

The first complete Elexon reading unlocks the map. The other feeds can arrive independently. Europe’s five markets are staggered to observe the source’s per-IP quota. On a cold start the last zone normally arrives in about two and a half minutes.

The local cache directory defaults to `$XDG_STATE_HOME/voltz/local` or `~/.local/state/voltz/local`. Set `VOLTZ_DATA_DIR` to change it. Use a separate directory for each running instance.

## Verify

```sh
npm test
npm run build
npm run test:ui
npm run test:a11y
```

Unit and service tests use fixtures. Browser checks use Playwright Core with Chromium and expect the app running with live data available. If Chromium is missing, install it with `npx playwright-core install chromium`. To test another deployment, append `-- https://your-host/` to either browser command. Set `VOLTZ_SCREENSHOTS=.cache/screens` to capture the interface checks. The browser tests simulate a network failure in one isolated page. They leave the server and stored data alone.

## Runtime

- `server/index.ts` serves a compiled React frontend and starts independent data collectors. The production runtime only needs Node and `csv-parse`.
- `GET /api/snapshot` serves the latest successful feed values, fetch times and any retrying sources. The client revalidates every 25 seconds while visible. ETags and gzip keep unchanged reads small.
- `GET /healthz` reports process health, grid freshness, interval start, source count and failed feeds. The service stays available during upstream outages. The grid status changes to `delayed` after 20 minutes.
- The server writes each feed atomically to persistent storage. A failed refresh retains its last successful reading and timestamp. Feed queries run on a schedule so adding displays does not increase traffic to data providers.
- The geographic image, projection, station catalogue and fonts are local. No third-party tiles or analytics are fetched by the browser.

## Deployment

Follow [the project instructions](AGENTS.md). On Coretex, read `coretex-agent-deploy --guide` and run `./deploy dev` on the dev branch. The script takes the environment lock, builds and tests a uniquely tagged image, starts the Compose service, exposes it through Coretex and checks HTTPS. A named volume keeps readings across updates. The app binds only to the assigned host loopback port and uses `unless-stopped` for restarts. The owner controls promotion and publication.

## Data and maintenance

- [GB power and market readings](docs/grid.md)
- [NESO transfers, curtailment and balancing costs](docs/neso.md)
- [Wind, consumption, prices, household rates, cartography and refresh notes](docs/context.md)
- [Station catalogue, thresholds, corrections and rebuild](docs/stations.md)
- [Bundled software and font licences](public/LICENSES.txt)

Contains BMRS data © Elexon Limited copyright and database right 2026. [Supported by National Energy SO Open Data](https://www.neso.energy/data-portal/neso-open-licence). Further attributions and licence links are in the app’s Data sources dialog.
