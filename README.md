<h1 align="center"><img src="public/voltz.svg" width="38" height="38" alt=""> Voltz</h1>

<p align="center"><strong>Where does Britain’s electricity come from, where does it go, and what reaches your bill?</strong></p>
<p align="center">
  <a href="#run-it-locally">Run it locally</a> ·
  <a href="#read-the-map">Read the map</a> ·
  <a href="#where-the-data-comes-from">Data sources</a> ·
  <a href="docs/bills.md">Household bills</a> ·
  <a href="docs/running.md">Self-hosting</a>
</p>

[![Voltz Generation view showing Great Britain’s power stations, grid output by fuel and the last 24 hours](docs/images/generation.png)](docs/images/generation.png)

## About

Voltz is a live electricity map for **England, Scotland and Wales**. Search 1,490 generating sites, follow ten cables to neighbouring grids, rewind a day of readings and see how a wholesale trading price compares with the price of electricity at home.

Put it on a wall display and let the **30-second tour** run, or select a view to pause and explore. The **?** beside a figure explains the units. **Why?** beside the logo walks through imports, grid limits, bill components and policy choices, with links to the evidence.

## Run it locally

The working branch is `dev`. Clone it with an account that has access to the repository.

```sh
git clone --branch dev https://github.com/DataRelic/voltz.git
cd voltz
```

Choose one of the following. Both use a single server and public data feeds. You need outbound HTTPS. No API keys, database, map token or private deployment tools are required.

### Docker Compose

```sh
docker compose up --build -d
```

Open [localhost on port 8080](http://127.0.0.1:8080/). Use a recent Docker Compose plugin with Docker Engine 25 or newer. The service listens on the host’s loopback interface and keeps its readings in a named volume. Use `docker compose logs -f web` to follow the first downloads and `docker compose down` to stop it while keeping the readings.

### Node.js

Use **Node.js 24.12 or newer** with npm.

```sh
npm ci
npm run dev
```

Open [localhost on port 5173](http://127.0.0.1:5173/). For a production build, stop the dev server, run `npm run build` and then `npm start`. This serves the app and data API together on port 8080.

**First boot** takes a little longer. The map opens once Elexon returns a complete grid reading. The five European price zones load one at a time over roughly 2½ minutes. Select **Data sources** to see what’s ready, pending or retrying. [Setup, configuration and troubleshooting](docs/running.md)

## Read the map

| [![Mint cables importing power and orange cables exporting it](docs/images/flows.png)](docs/images/flows.png) | [![Wind trails over Britain with seven wind sites and tomorrow’s forecast](docs/images/wind.png)](docs/images/wind.png) |
| --- | --- |
| **Flows** · Mint points into GB. Orange points out. Select a neighbour to inspect each cable. | **Wind** · Compare weather at turbine height with measured output, forecasts and reported reductions. |
| [![Demand view with regional carbon intensity and Scottish border transfer](docs/images/demand.png)](docs/images/demand.png) | [![Bills comparing a year of electricity and mains gas costs in 14 regions](docs/images/bills.png)](docs/images/bills.png) |
| **Demand** · See the next peak, the Scottish border transfer and the estimated sources of electricity used locally. | **Bills** · Enter your annual kWh, add mains gas if connected, and compare the same home in 14 regions. |

The screenshots come from one live snapshot on **14 December 2026**. Select any image for the full-size view.

### Three things to try

1. **Can Britain import and export at once?** Look at the Flows screenshot. Britain was importing 370 MW and exporting 3.90 GW. The difference was 3.53 GW flowing out. The £ estimate by the logo values **gross imports** over the latest complete priced hour, even when the country is a net exporter. It cannot tell us what traders paid or how much spending was avoidable.
2. **Why might a wind farm turn down while Britain buys power?** On **Wind → Reductions**, pick a half hour and compare the affected farms with cable flows. Switch to **£** for provisional bid payments where available. On **Costs → Network**, see what the operator spent managing limits. The figures can overlap. A line with no spare capacity can prevent additional wind power from reaching homes elsewhere.
3. **Which price do I pay?** On **Costs → Markets**, compare the half-hour trading price with **Home electricity**. Select the home figure to open **Bills**. Compare the last 12 complete months with a year at one quarter’s rates. The **UK survey average** shows what households reported spending in an earlier year. [See the calculations and worked examples](docs/bills.md)

To keep a display on one view, append a route such as `#generation`, `#flows`, `#demand`, `#wind`, `#reductions`, `#costs`, `#balancing`, `#network` or `#bills` to its URL. The app respects reduced-motion preferences. All displayed times use the UK clock.

## Where the data comes from

One [Node service](server/feeds.ts) checks **17 feeds** independently, validates the responses and saves each successful result. All displays share [one JSON snapshot](shared/snapshot.ts). The browser checks for changes every 25 seconds while visible. Opening more tabs does not increase traffic to data providers.

| Provider | What Voltz reads | How often the server checks |
| --- | --- | --- |
| [Elexon Insights](docs/grid.md) | Five-minute generation and cable flows, demand, APX wholesale prices, frequency, forecasts, [station plans](server/plans.ts) and [wind payments](server/bids.ts) | Grid every 90 seconds, market every 2 minutes, bids every 5 minutes, plans every 10 minutes |
| [National Energy System Operator](docs/neso.md) | Demand and Scottish transfers, wind reductions, balancing costs and the costs of keeping within network limits | Every 6–12 hours, with extra morning checks. Some reports update weekly |
| [Sheffield Solar](https://www.solar.sheffield.ac.uk/api/) and [Carbon Intensity](https://carbonintensity.org.uk/) | National solar estimate, regional fuel mix and emissions per kWh used | Every 10 and 12 minutes respectively |
| [Open-Meteo](https://open-meteo.com/en/docs) | Modelled winds 120 m above the surface at seven wind farms and 63 map points | Hourly |
| [Energy-Charts](https://api.energy-charts.info/) via SMARD | Day-ahead prices in €/MWh for France, Belgium, the Netherlands, southern Norway and western Denmark | Every 6 hours per zone, staggered to respect the provider’s quota |

**Check the timestamp before comparing figures.** The server can check a feed many times between publications. When a source fails, Voltz keeps its last successful reading, marks the failing source and retries. A live GB grid reading can sit beside yesterday’s border report. Northern Ireland appears as a connected system because it shares an electricity market with Ireland.

**Some data ships with the app.** The [station catalogue](docs/stations.md), [map layers](docs/context.md#weather-and-geography), [Ofgem rates and ONS survey](docs/bills.md) and [monthly balancing benchmark](shared/benchmark.ts) are versioned files. The included price caps run through **31 March 2027**. See [data maintenance](docs/context.md) for update schedules and rebuild instructions.

## Develop and verify

```sh
npm test
npm run build
```

The tests use local fixtures. The build also type-checks the code. With the app running in another terminal and the feeds ready, run the browser checks.

```sh
npx playwright-core install chromium
npm run test:ui
npm run test:a11y
```

[The contributor guide](docs/running.md#working-on-voltz) covers project structure, the health and snapshot APIs, screenshot capture, optional source checks and how to keep the deployment separate from your local setup.

## Credits and reuse

Contains BMRS data © Elexon Limited copyright and database right 2026. [Supported by National Energy SO Open Data](https://www.neso.energy/data-portal/neso-open-licence). The map uses Natural Earth and NASA Black Marble imagery. See [station data credits](docs/stations.md#attribution), [map and feed terms](docs/context.md) and [third-party software and font licences](public/LICENSES.txt).

Review provider terms before redistribution or commercial use. In particular, Open-Meteo’s [free public service](https://open-meteo.com/en/terms) is for non-commercial use. This repository does not currently grant a separate open-source licence for the application code.
