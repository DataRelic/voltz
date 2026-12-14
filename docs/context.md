# Interpretation and maintenance

Voltz covers England, Scotland and Wales. Northern Ireland appears as a connected system because it trades in the Single Electricity Market with Ireland. Country totals are net flows from the perspective of GB. The collector keeps signed individual cables so imports and exports on different links remain visible even when the country balance is zero.

## Update intervals

[The scheduler](../server/feeds.ts) sets these intervals. [The runtime guide](running.md#check-the-service) explains the health check and cached snapshot. See the [Elexon](grid.md) and [NESO](neso.md) notes for individual endpoints.

| Feed | Server checks | Meaning |
| --- | --- | --- |
| Grid | 90 seconds | Elexon five-minute fuel and cable averages, with an overlapping refresh and regular full backfill |
| Market | 2 minutes | Elexon observed demand, frequency, APX market index and demand and wind forecasts |
| Plans | 10 minutes, skipping periods already available | Generator schedules by half hour, starting with the previous, current and next periods |
| PV_Live | 10 minutes | Separate national solar output estimate |
| Carbon Intensity | 12 minutes | Regional, national and GB consumption estimates |
| Open-Meteo | Hourly | 120 m wind speed and direction, including forecast hours |
| Demand update | 6 hours and after 08:36 UTC | Published transfers and half-hourly national demand |
| Wind reductions | 12 hours and after 08:40 UTC | Recorded wind reductions, excluding periods without a reduction |
| Wind bids | Check for a new half hour every 5 minutes, refresh the register and full window daily | Elexon provisional acceptances and bid cashflows for registered wind units |
| Balancing, transmission constraints and boundary costs | 12 hours | The three NESO series are generally published weekly |
| European day-ahead prices | 6 hours per zone | Prices for published market intervals, including the following day when available |

Data timestamps denote the **start** of intervals. Frequency uses measurement time. PV_Live timestamps denote interval ends at source and move back by half an hour in Voltz. Publication schedules can vary. The app preserves separate timestamps so a daily transfer cannot look like the latest five-minute power reading.

## Markets and consumption

[The context collector](../server/context.ts) fetches public JSON over HTTPS. The four source endpoints are listed below. The server validates timestamps, coverage and units before replacing the cached results.

| Snapshot key | Endpoint | What to check |
| --- | --- | --- |
| `solar` | `api.pvlive.uk/pvlive/api/v4/gsp/0` | National generation is an estimate. A solar interval can end later than its displayed start time. |
| `regions` | `api.carbonintensity.org.uk/regional/intensity` | The mix describes consumption, including electricity generated elsewhere. |
| `wind` | `api.open-meteo.com/v1/forecast` | The map interpolates modelled weather between points. |
| `FR`, `BE`, `NL`, `DK1`, `NO2` | `api.energy-charts.info/v2/price` | Compare currencies and delivery intervals before comparing prices. |

[GB cables and nameplate ratings](https://www.ofgem.gov.uk/sites/default/files/2026-01/State-of-the-Market-Energy-Infrastructure-Highlights-January-2026.pdf#page=25) use schematic paths. Rated capacity is a reference. Outages and operational limits can reduce availability. An arrow indicates the direction of metered power for the interval. Its animation is illustrative.

For each matched price and flow interval, MW divided by 12 gives MWh. We multiply each cable’s energy by the APX GB index in £/MWh. Gross import and export estimates are separate. A second calculation values observed national demand in MWh, calculated as MW times half an hour, at the same index. The latest demand half hour can lag the latest trading or power interval. These values overlap and exclude missing half hours. They describe electricity at a reference price. Actual contracted payments, profits, retail charges and government spending cannot be inferred from them.

The header uses 12 consecutive five-minute intervals with all ten cables present. Each interval must have a price for its exact UTC settlement half hour. Negative and zero prices remain valid. Delayed prices can move the whole window back by up to 60 minutes from the newest meter reading. A missing complete hour produces a dash. The window follows new publications even when the map is replaying history. The app marks the estimate as saved when offline, when the grid is delayed or when the end of the priced window is over 20 minutes old.

**Share this hour** freezes the matched data when you open the preview. In replay, the selected five-minute interval is the last of the 12. If it is incomplete, using another hour requires an explicit choice. The import explainer, forecast and reduction views use the latest complete priced hour. Each cable arrow represents its net energy over the hour. The totals count both directions independently before rounding. The [caption and source links](../src/share/hour.ts) and [PNG](../src/share/art.ts) use the same readings.

The links under **Figures, prices and sources** let you check the selected period against [Elexon’s API](https://bmrs.elexon.co.uk/api-documentation/endpoint). FUELINST filters on publication time. We link to a longer window to allow for delayed readings. Select the 12 five-minute interval starts shown in UTC and use the latest complete publication for each start. The MID link spans the whole of every matching half hour, including partial ones at the ends. Prices come from APXMIDP entries with trading volume. Our server never needs to know which hour you share. Opening a source link visits the provider directly.

The explainer uses the nationwide thermal column from [NESO’s Constraint Breakdown](https://www.neso.energy/data-portal/constraint-breakdown) for the separately dated cost of managing transmission limits. It divides the signed daily cost by 23, 24 or 25 hours between successive midnights in Great Britain. The half-hour wind comparison uses its own [matched observations](neso.md). Neither series estimates a saving from replacing imports. That would require a feasible alternative dispatch, its price and evidence of available network capacity.

The [National Audit Office’s September 2026 findings](https://www.nao.org.uk/press-releases/delays-to-electricity-grid-upgrades-risk-higher-bills/) describe progress at the time of the audit. Review this evidence and the [national pricing delivery plan](https://www.gov.uk/government/publications/reformed-national-pricing-rnp-delivery-plan/reformed-national-pricing-rnp-delivery-plan-accessible-webpage) when updating the decisions section.

[Fraunhofer ISE Energy-Charts](https://api.energy-charts.info/) provides day-ahead prices in €/MWh from [Bundesnetzagentur | SMARD.de](https://www.smard.de/en/). Each response must have a matching bidding zone, valid market interval, currency and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) attribution. The collector filters times and uses the published zone values unchanged. It spaces calls and retries at least 36 seconds apart. The supported zones are FR, NL, BE, NO2 and DK1. The Irish price series carries separate redistribution terms, so Voltz links to [SEMOpx](https://www.semopx.com/market-data/market-results) directly.

[NESO Carbon Intensity](https://carbonintensity.org.uk/) models the fuel mix and emissions intensity of electricity consumed in each area. Each GB nation is its own model region. Distribution areas 1 through 14 use the codes in `shared/context.ts`. England, Wales and Scotland do not equal sums of individual site capacities. [Sheffield Solar PV_Live](https://www.solar.sheffield.ac.uk/api/) supplies separate national estimates. Both are used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Station plans

[The plan collector](../server/plans.ts) reads the Elexon Insights endpoint `/balancing/physical/all`. Elexon’s [Balancing Mechanism market view](https://bmrs.elexon.co.uk/balancing-mechanism-market-view) provides Final Physical Notifications. These are plans at gate closure. The later metered B1610 series is published several days after delivery. Balancing instructions, outages, pumping, on-site consumption and other events can change actual output.

`shared/units.ts` matches selected atlas site IDs to specific generation IDs in [Elexon’s BM unit register](https://data.elexon.co.uk/bmrs/api/v1/reference/bmunits/all). A common prefix can also cover batteries or demand units, so a prefix never automatically opts a unit into a plan. The initial allow-list has 57 stations. The server integrates each pair of MW levels by elapsed time and sums only full half-hour traces for every listed unit. Incomplete and overlapping plans are omitted. Negative plans are shown as draw. A plan history accumulates from deployment and expires after 26 hours.

When updating the atlas, recheck these assignments and the coordinates of the seven weather samples against the new source files. `npm test` checks that each mapping still has a station and that all unit IDs are unique.

## Weather and geography

[Open-Meteo](https://open-meteo.com/en/docs) provides hourly modelled wind at 120 m for seven farm reference points and a nine-by-seven regional grid under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The map interpolates east and north wind components to avoid reversals across the 0° and 360° boundary. Map arrows point downwind. Wind speed and direction at sites come from the separate point samples. The model captures weather conditions, while the power forecast comes independently from Elexon.

The basemap combines public-domain [Natural Earth](https://www.naturalearthdata.com/) coastlines and shaded relief with [NASA Earth Observatory Black Marble imagery from 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/). Lights are static. The atlas and vector overlays share an equal-area projection centred at 55° N and 0° E. Regional boundaries derive from the [2024 NESO DNO licence area dataset](https://www.neso.energy/data-portal/gis-boundaries-gb-dno-license-areas) and have been reprojected and simplified. The [NESO cost map](https://www.neso.energy/data-portal/thermal-constraint-costs) provides schematic boundary locations.

`node scripts/basemap.mjs` rebuilds the two geographic assets. The command needs `unzip`, outbound access and space for the high-resolution raster files. It caches the downloads under `.cache/geo`. Station catalogue regeneration is [documented separately](stations.md). `npm run notices` refreshes the bundled software and font credits when dependencies change.

### Open-Meteo usage

The [free API terms](https://open-meteo.com/en/terms) cover non-commercial use, including ad-free, subscription-free personal projects. The [data licence](https://open-meteo.com/en/licence) requires credit and a description of changes. Keep the linked weather credit with the wind display and the interpolation notes in [Data sources](../src/components/Sources.tsx) and [Credits](../public/about.html#credits). The MIT licence covers the original Voltz code.

The [server](../server/context.ts) sends one forecast request each hour with 70 fixed coordinates, wind speed and direction, 26 hours of history and 32 forecast hours. Visitors share these results. Their IP addresses and locations are never sent with the forecast request. [Open-Meteo counts each coordinate](https://github.com/open-meteo/open-meteo/issues/1295), so this batch uses an estimated 70 calls.

- One server normally uses 70 × 24 = **1,680 calls a day**. Two servers together use about **3,360 a day**, or 104,160 in 31 days.
- After a failure each server waits at least 30 minutes and honours longer waits requested on HTTP 429. Even at two attempts an hour on each of two servers, that gives 140 calls in a simultaneous batch, 280 an hour, 6,720 a day and 208,320 in 31 days.
- The [free plan](https://open-meteo.com/en/pricing) lists limits of 600 per minute, 5,000 per hour, 10,000 per day and 300,000 per month. Leave room for other applications sharing the same IP address. Recheck the calculation if you change the coordinates, forecast length, variables, number of servers or schedule.

Keep the [server state directory](running.md#settings) writable and persistent. The scheduler records the earliest next attempt in `wind-next-attempt` before making a request so a restart during an outage still respects the wait. Deleting the volume or resetting the clock can defeat that protection.

## Household estimates

The [household bill guide](bills.md) documents the two fuels, all quarterly rates, the UK spending survey, regional calculations, VAT and how to verify the source workbooks. Rates and spending comparisons ship with the application. They have a separate release cycle from the live feeds.

The monthly [NESO benchmark report](https://www.neso.energy/document/391496/download#page=5) is also a manually versioned reference. Replace [the monthly series](../shared/benchmark.ts) as one set because NESO reconciles earlier figures.

The separate [History archive](history.md) groups generation, demand, individual cable flows and costs by British calendar month. [Rebuild the archive](history.md#how-to-update-the-archive) after NESO publishes updates. The chart calculates the home comparison from the same rate table as Bills.

Supported by [National Energy SO Open Data](https://www.neso.energy/data-portal/neso-open-licence). Contains BMRS data © Elexon Limited copyright and database right 2026.
