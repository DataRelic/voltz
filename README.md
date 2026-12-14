<h1 align="center"><img src="public/voltz.svg" width="38" height="38" alt=""> Voltz</h1>

<p align="center"><strong>Where does Britain’s electricity come from, where does it go, and what reaches your bill?</strong></p>
<p align="center">
  <a href="https://voltz.datarelic.dev/">Open Voltz</a> ·
  <a href="#run-it-locally">Run it locally</a> ·
  <a href="#read-the-map">Read the map</a> ·
  <a href="#share-this-hour">Share this hour</a> ·
  <a href="#where-the-data-comes-from">Data sources</a> ·
  <a href="docs/bills.md">Household bills</a> ·
  <a href="docs/running.md">Self-hosting</a> ·
  <a href="#credits-and-reuse">Licences</a>
</p>

[![Voltz Generation view showing Great Britain’s power stations, grid output by fuel and the last 24 hours](docs/images/generation.png)](docs/images/generation.png)

## About

Voltz is a live electricity map for **England, Scotland and Wales**. Search 1,490 generating sites, follow ten cables to neighbouring grids, rewind a day of readings and see how a wholesale trading price compares with the price of electricity at home.

Put it on a wall display and let the **30-second tour** run, or select a view to pause and explore. The **?** beside a figure explains the units. **Why?** beside the logo walks through imports, grid limits, bill components and policy choices, with links to the evidence.

## Run it locally

The [hosted map](https://voltz.datarelic.dev/) currently requires access to the project’s private network. You can run your own copy with Docker or Node.js. Both options use one server with outbound HTTPS. The default non-commercial setup needs no API keys, database, map token or private deployment tools.

```sh
git clone https://github.com/DataRelic/voltz.git
cd voltz
```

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
| **Flows** · Mint points into GB. Orange points out. Select a neighbour to inspect each cable. | **Wind** · Compare [Open-Meteo](https://open-meteo.com/) winds at turbine height with measured output, forecasts and reported reductions. |
| [![Demand view with regional carbon intensity and Scottish border transfer](docs/images/demand.png)](docs/images/demand.png) | [![Bills comparing a year of electricity and mains gas costs in 14 regions](docs/images/bills.png)](docs/images/bills.png) |
| **Demand** · See the next peak, the Scottish border transfer and the estimated sources of electricity used locally. | **Bills** · Enter your annual kWh, add mains gas if connected, and compare the same home in 14 regions. |
| [![Wholesale prices, a household rate and the estimated value of electricity imports](docs/images/costs.png)](docs/images/costs.png) | [![Monthly chart comparing GB generation with the same month a year earlier](docs/images/history.png)](docs/images/history.png) |
| **Costs** · Follow electricity from the trading market to a home tariff. Check what it costs to keep the grid balanced. | **History** · Pick a month and compare it with a year earlier. Striped gaps mark incomplete data. |

The screenshots show live readings from **14 December 2026**. The Bills view was captured later that day, so the hourly import estimate has moved on. Select any image for the full-size view.

### Three things to try

1. **Can Britain import and export at once?** Look at the Flows screenshot. At 11:55 GMT, 263 MW was coming into Britain while 3,851 MW was going out. That left a net 3,588 MW flowing out. The £ estimate by the logo values **gross imports** over the latest complete priced hour, even when the country is a net exporter. It cannot tell us what traders paid or how much spending was avoidable.
2. **Why might a wind farm turn down while Britain buys power?** On **Wind → Reductions**, pick a half hour and compare the affected farms with cable flows. Switch to **£** for provisional bid payments where available. On **Costs → Network**, see what the operator spent managing limits. The figures can overlap. A line with no spare capacity can prevent additional wind power from reaching homes elsewhere.
3. **Which price do I pay?** On **Costs → Markets**, compare the half-hour trading price with **Home electricity**. Select the home figure to open **Bills**. Compare the last 12 complete months with a year at one quarter’s rates. The **UK survey average** shows what households reported spending in an earlier year. [See the calculations and worked examples](docs/bills.md)

To keep a display on one view, append a route such as `#generation`, `#flows`, `#demand`, `#wind`, `#reductions`, `#costs`, `#balancing`, `#network` or `#bills` to its URL. Use `#history` for monthly comparisons and `#why` for the explainer. The app respects reduced-motion preferences. All displayed times use the UK clock.

## Share this hour

Select **Share this hour** in the footer. The preview holds the readings and prices still while the live map updates. Download the 1600 × 1000 PNG, copy the text with links to the original readings, or use your device’s sharing and image-copying options where supported.

[![Voltz share card for 11:00–12:00 GMT on 14 December 2026 showing the direction of each cable and estimated import and export values](docs/images/hour.png)](docs/images/hour.png)

In this hour Britain exported more electricity than it imported. The electricity coming in was worth an estimated **£45,267 at GB wholesale prices**. Actual payments depend on contracts. The estimate alone cannot establish waste or government spending.

Rewind the map to share the hour ending with a particular five-minute reading. If prices or readings are missing, Voltz offers the latest complete hour separately. The **Why?** panel always follows the latest priced hour. Open **Figures, prices and sources** in the preview for direct links to that hour’s Elexon data. [How the estimate works](docs/context.md#markets-and-consumption)

## Where the data comes from

One [Node service](server/feeds.ts) checks **17 feeds** independently, validates the responses and saves each successful result. All displays share [one JSON snapshot](shared/snapshot.ts). The browser checks for changes every 25 seconds while visible. Opening more tabs does not increase traffic to data providers.

| Provider | What Voltz reads | How often the server checks |
| --- | --- | --- |
| [Elexon Insights](docs/grid.md) | Five-minute generation and cable flows, demand, APX wholesale prices, frequency, forecasts, [station plans](server/plans.ts) and [wind payments](server/bids.ts) | Grid every 90 seconds, market every 2 minutes, bids every 5 minutes, plans every 10 minutes |
| [National Energy System Operator](docs/neso.md) | Demand and Scottish transfers, wind reductions, balancing costs and the costs of keeping within network limits | Every 6–12 hours, with extra morning checks. Some reports update weekly |
| [Sheffield Solar](https://www.solar.sheffield.ac.uk/api/) and [Carbon Intensity](https://carbonintensity.org.uk/) | National solar estimate, regional fuel mix and emissions per kWh used | Every 10 and 12 minutes respectively |
| [Open-Meteo](https://open-meteo.com/en/docs) | Modelled winds 120 m above the surface at seven wind farms and 63 map points | Hourly |
| [Energy-Charts](https://api.energy-charts.info/) via SMARD | Day-ahead prices in €/MWh for France, Belgium, the Netherlands, southern Norway and western Denmark | Every 6 hours per zone, staggered to respect the provider’s quota |

**Weather quota.** Each hourly request covers 70 fixed points. That works out at about **1,680 Open-Meteo calls per server per day**, however many people view the map. The free service is for non-commercial use. [How to count calls and allow for retries](docs/context.md#open-meteo-usage)

**Check the timestamp before comparing figures.** The server can check a feed many times between publications. When a source fails, Voltz keeps its last successful reading, marks the failing source and retries. A live GB grid reading can sit beside yesterday’s border report. Northern Ireland appears as a connected system because it shares an electricity market with Ireland.

**Some data ships with the app.** The [station catalogue](docs/stations.md), [map layers](docs/context.md#weather-and-geography), [Ofgem rates and ONS survey](docs/bills.md), [monthly balancing benchmark](shared/benchmark.ts) and [monthly history](docs/history.md) are versioned files. The archive covers January 2020 to November 2026. Its home electricity comparison starts in October 2024 and holds usage constant so you can see how prices changed. The included price caps run through **31 March 2027**. See [data maintenance](docs/context.md) for update schedules and rebuild instructions.

### Monitoring

Use `/healthz` to check the process and `/readyz` to check the data. A missing grid or critical issue returns HTTP 503 on `/readyz`. The app shows warnings in **Data sources** and logs changes and recovery on the server. The Ofgem check warns when 30 days of rates remain. The [operator guide](docs/monitoring.md) explains the thresholds, delays and actions.

## Privacy and estimates

**Your bill stays in the tab.** Use **Bills → Reset bill** to clear both fuels, period breakdowns and your region. Reloading also clears searches and display preferences. Share cards use public grid readings only.

Voltz sets no cookies, saves no visitor profiles or preferences, and has no accounts, analytics or request logs. The server stores shared readings and a weather retry time. Hosting and network operators may log connection details such as IP addresses separately. See [privacy when self-hosting](docs/running.md#sharing-and-privacy).

Voltz is provided **as is**. Figures can be late or revised. A household estimate depends on your tariff, dates and consumption. Use your supplier’s statement to check what you owe. Read the [privacy, estimates and credits page](https://voltz.datarelic.dev/about.html) or open `/about.html` on your own installation. [Page source](public/about.html)

## Develop and verify

Use `main` for the latest promoted version. For contributions, switch to `dev` and install the locked dependencies. The release checks verify local links and images, licence notices, fixture tests, types and the production build.

```sh
git switch dev
npm ci
npm run check
npx playwright-core install chromium
npm run test:share
npm run test:privacy
```

The sharing and privacy tests use the built app and local fixtures. With the app running in another terminal and feeds populated, run `npm run test:ui` and `npm run test:a11y`. The [contributor guide](docs/running.md#working-on-voltz) covers project structure, the health and snapshot APIs, screenshot capture, optional source checks and self-hosting.

[Report a figure](https://github.com/DataRelic/voltz/issues/new?template=data.yml) with the view, units and UK time, or [report a bug](https://github.com/DataRelic/voltz/issues/new?template=bug.yml) with steps to reproduce it. Please leave out personal details, bill images, private addresses and credentials.

## Credits and reuse

The original code and documentation are available under the [MIT licence](LICENSE). Keep the copyright and permission notice when redistributing them. [Third-party software and fonts](public/LICENSES.txt) carry their own notices. Data, maps, screenshots and exports remain subject to the relevant provider terms.

- [Contains BMRS data © Elexon Limited copyright and database right 2026.](https://www.elexon.co.uk/bsc/data/balancing-mechanism-reporting-agent/copyright-licence-bmrs-data/) [Supported by National Energy SO Open Data](https://www.neso.energy/data-portal/neso-open-licence).
- Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) from Ofgem, ONS, DESNZ and Crown Estate Scotland.
- Contains data provided by The Crown Estate that is protected by copyright and database rights. Check the [station data terms and commercial restrictions](docs/stations.md#attribution) before reusing offshore locations.
- [Open-Meteo](https://open-meteo.com/), [Sheffield Solar PV_Live](https://www.solar.sheffield.ac.uk/pvlive/), [NESO Carbon Intensity](https://carbonintensity.org.uk/) and [Bundesnetzagentur SMARD.de](https://www.smard.de/en/) via [Fraunhofer ISE Energy-Charts.info](https://api.energy-charts.info/) supply data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Open-Meteo’s [free public service](https://open-meteo.com/en/terms) is for non-commercial use.
- The map combines [Natural Earth](https://www.naturalearthdata.com/) relief and coastlines with [NASA Earth Observatory’s 2016 Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/). See the [map and feed notes](docs/context.md) for how Voltz transforms the sources.
