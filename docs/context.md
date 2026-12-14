# Interpretation and maintenance

Voltz covers England, Scotland and Wales. Northern Ireland appears as a connected system because it trades in the Single Electricity Market with Ireland. Country totals are net flows from the perspective of GB. The collector keeps signed individual cables so imports and exports on different links remain visible even when the country balance is zero.

## Update intervals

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

[GB cables and nameplate ratings](https://www.ofgem.gov.uk/sites/default/files/2026-01/State-of-the-Market-Energy-Infrastructure-Highlights-January-2026.pdf#page=25) use schematic paths. Rated capacity is a reference. Outages and operational limits can reduce availability. An arrow indicates the direction of metered power for the interval. Its animation is illustrative.

For each matched price and flow interval, MW divided by 12 gives MWh. We multiply each cable’s energy by the APX GB index in £/MWh. Gross import and export estimates are separate. A second calculation values observed national demand in MWh, calculated as MW times half an hour, at the same index. The latest demand half hour can lag the latest trading or power interval. These values overlap and exclude missing half hours. They describe electricity at a reference price. Actual contracted payments, profits, retail charges and government spending cannot be inferred from them.

The header uses 12 consecutive five-minute intervals with all ten cables present. Each interval must have a price for its exact UTC settlement half hour. Negative and zero prices remain valid. Delayed prices can move the whole window back by up to 60 minutes from the newest meter reading. A missing complete hour produces a dash. The window follows new publications even when the map is replaying history. The app marks the estimate as saved when offline, when the grid is delayed or when the end of the priced window is over 20 minutes old.

The explainer uses the nationwide thermal column from [NESO’s Constraint Breakdown](https://www.neso.energy/data-portal/constraint-breakdown) for the separately dated cost of managing transmission limits. It divides the signed daily cost by 23, 24 or 25 hours between successive midnights in Great Britain. The half-hour wind comparison uses its own [matched observations](neso.md). Neither series estimates a saving from replacing imports. That would require a feasible alternative dispatch, its price and evidence of available network capacity.

The [National Audit Office’s September 2026 findings](https://www.nao.org.uk/press-releases/delays-to-electricity-grid-upgrades-risk-higher-bills/) describe progress at the time of the audit. Review this evidence and the [national pricing delivery plan](https://www.gov.uk/government/publications/reformed-national-pricing-rnp-delivery-plan/reformed-national-pricing-rnp-delivery-plan-accessible-webpage) when updating the decisions section.

[Fraunhofer ISE Energy-Charts](https://api.energy-charts.info/) provides day-ahead prices in €/MWh from [Bundesnetzagentur | SMARD.de](https://www.smard.de/en/). Each response must have a matching bidding zone, valid market interval, currency and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) attribution. The collector filters times and uses the published zone values unchanged. It spaces calls and retries at least 36 seconds apart. The supported zones are FR, NL, BE, NO2 and DK1. The Irish price series carries separate redistribution terms, so Voltz links to [SEMOpx](https://www.semopx.com/market-data/market-results) directly.

[NESO Carbon Intensity](https://carbonintensity.org.uk/) models the fuel mix and emissions intensity of electricity consumed in each area. Each GB nation is its own model region. Distribution areas 1 through 14 use the codes in `shared/context.ts`. England, Wales and Scotland do not equal sums of individual site capacities. [Sheffield Solar PV_Live](https://www.solar.sheffield.ac.uk/api/) supplies separate national estimates. Both are used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Station plans

Elexon’s [Balancing Mechanism market view](https://bmrs.elexon.co.uk/balancing-mechanism-market-view) provides Final Physical Notifications. These are plans at gate closure. The later metered B1610 series is published several days after delivery. Balancing instructions, outages, pumping, on-site consumption and other events can change actual output.

`shared/units.ts` matches selected atlas site IDs to specific generation IDs in [Elexon’s BM unit register](https://data.elexon.co.uk/bmrs/api/v1/reference/bmunits/all). A common prefix can also cover batteries or demand units, so a prefix never automatically opts a unit into a plan. The initial allow-list has 57 stations. The server integrates each pair of MW levels by elapsed time and sums only full half-hour traces for every listed unit. Incomplete and overlapping plans are omitted. Negative plans are shown as draw. A plan history accumulates from deployment and expires after 26 hours.

When updating the atlas, recheck these assignments and the coordinates of the seven weather samples against the new source files. `npm test` checks that each mapping still has a station and that all unit IDs are unique.

## Weather and geography

[Open-Meteo](https://open-meteo.com/en/docs) provides hourly modelled wind at 120 m for seven farm reference points and a nine-by-seven regional grid under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The map interpolates east and north wind components to avoid reversals across the 0° and 360° boundary. Map arrows point downwind. Wind speed and direction at sites come from the separate point samples. The model captures weather conditions, while the power forecast comes independently from Elexon. The free public API is for non-commercial use. Check [service terms](https://open-meteo.com/en/terms) before changing the deployment model.

The basemap combines public-domain [Natural Earth](https://www.naturalearthdata.com/) coastlines and shaded relief with [NASA Earth Observatory Black Marble imagery from 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/). Lights are static. The atlas and vector overlays share an equal-area projection centred at 55° N and 0° E. Regional boundaries derive from the [2024 NESO DNO licence area dataset](https://www.neso.energy/data-portal/gis-boundaries-gb-dno-license-areas) and have been reprojected and simplified. The [NESO cost map](https://www.neso.energy/data-portal/thermal-constraint-costs) provides schematic boundary locations.

`node scripts/basemap.mjs` rebuilds the two geographic assets. The command needs `unzip`, outbound access and space for the high-resolution raster files. It caches the downloads under `.cache/geo`. Station catalogue regeneration is [documented separately](stations.md). `npm run notices` refreshes the bundled software and font credits when dependencies change.

## Household estimates

The calculator uses single-rate domestic electricity on a standard variable tariff paid by Direct Debit. The [Ofgem price cap tables](https://www.ofgem.gov.uk/energy-regulation/domestic-and-non-domestic/energy-pricing-rules/energy-price-cap/energy-price-cap-default-tariff-levels) label Direct Debit as “Other Payment Method”. Page four gives annual pounds before VAT at zero use and at a benchmark consumption. The daily charge is the first amount divided by 365. The unit price is the difference divided by that period’s benchmark kWh. We then apply [HMRC’s VAT rate](https://www.gov.uk/guidance/vat-on-fuel-and-power-notice-70119). The GB example uses Ofgem’s national prices including VAT directly.

| Ofgem regional table | Benchmark | VAT | GB p/kWh | GB p/day |
|---|---:|---:|---:|---:|
| [Oct–Dec 2025](https://www.ofgem.gov.uk/sites/default/files/2025-08/energy-price-cap-levels-1-october-31-december-2025.pdf#page=4) | 3,100 kWh | 5% | [26.35](https://www.ofgem.gov.uk/news/changes-energy-price-cap-between-1-october-and-31-december-2025) | 53.68 |
| [Jan–Mar 2026](https://www.ofgem.gov.uk/sites/default/files/2025-11/15b-cap-tables.pdf#page=4) | 2,700 kWh | 5% | [27.69](https://www.ofgem.gov.uk/news/changes-energy-price-cap-between-1-january-and-31-march-2026) | 54.75 |
| [Apr–Jun 2026](https://www.ofgem.gov.uk/sites/default/files/2026-02/16a-PDF-cap-tables.pdf#page=4) | 2,700 kWh | 5% | [24.67](https://www.ofgem.gov.uk/news/changes-energy-price-cap-between-1-april-and-30-june-2026) | 57.21 |
| [Jul–Sep 2026](https://www.ofgem.gov.uk/sites/default/files/2026-05/Energy-price-cap-levels-1-July-to-30-September-2026.pdf#page=4) | 2,500 kWh | 5% | [26.11](https://www.ofgem.gov.uk/news/changes-energy-price-cap-between-1-july-and-30-september-2026) | 57.19 |
| [Oct–Dec 2026](https://www.ofgem.gov.uk/sites/default/files/2026-08/17a-PDF-Cap-Tables.pdf#page=4) | 2,500 kWh | 0% | [26.32](https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-unit-rates-and-standing-charges) | 54.83 |
| [Jan–Mar 2027](https://www.ofgem.gov.uk/sites/default/files/2026-11/energy-price-cap-levels-1-January-to-31-March-2027.pdf#page=4) | 2,500 kWh | 0% | [32.69](https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-unit-rates-and-standing-charges) | 54.77 |

**Last 12 months** starts on the same calendar date a year ago and ends yesterday in Britain. A 29 February anniversary falls on 28 February in a shorter year. The standing charge applies once per day, including on days with 23 or 25 hours. We use the [DESNZ standard electricity profile on page 12](https://assets.publishing.service.gov.uk/media/69ca899fb111d64c49bb3d7c/domestic-energy-prices-methodology.pdf#page=12). The government example uses 1,020, 680, 680 and 1,020 kWh in successive quarters. We scale its 30%, 20%, 20%, 30% proportions to the chosen annual kWh and split a quarter shared between two years according to days covered. We apply each period’s prices to that period’s kWh and days, then round the total for display.

Entering whole kWh for each period replaces the seasonal split. Both estimates use the sum. The entries stay in memory in the tab and are never sent to the server. Changing annual use, refreshing the page or reaching a new UK day clears that split. The estimates exclude gas, account balances, discounts and any differences between a supplier’s tariff and the published rates.

**At today’s prices** holds the selected quarter’s rates constant for 365 days. Choosing another quarter changes this comparison alone. For a household using 2,500 kWh at GB average rates on 14 December 2026, 14 December 2025 through 13 December 2026 costs an estimated £863.21. A year at October–December 2026 prices costs £858.13.

The cost breakdown in **Your bill** holds annual consumption at the 2,500 kWh benchmark. Rebuild `shared/allowances.json` with `uv run scripts/allowances.py` followed by `npm run format`. The script downloads the November 2026 [Ofgem tariff cap and Annex 9 models](https://www.ofgem.gov.uk/energy-regulation/domestic-and-non-domestic/energy-pricing-rules/energy-price-cap/energy-price-cap-default-tariff-levels), verifies both SHA-256 digests and checks the adjusted total in each of 14 regions for each quarter. It groups direct fuel and capacity market costs as wholesale, network and policy allowances separately, operating and industry charges including debt together, and the remaining adjustments, supplier earnings and headroom together. The GB row averages the unrounded regional amounts. The national rate calculator uses Ofgem’s rounded rates, which differ by seven pence a year from this calculation for October–December. Regenerate and reconcile both quarters whenever the cap tables change.

Quarterly rates and the monthly [NESO benchmark report](https://www.neso.energy/document/391496/download#page=5) are manually versioned reference tables. Append each quarter to `shared/caps.ts` with its exact dates, zero-use and benchmark charges, benchmark kWh, VAT, national prices and official link. Keep a complete year of earlier rates. The last two periods supply the constant-price comparison and must match the two allowance models. Check the rates against the “2a Historical_Other” sheet of Annex 9 and run `npm test` after updating the fixtures. The historical estimate is unavailable if any days lack rates or overlap. The app only labels a price as today’s if the current UK date is in that quarter. Replace `shared/benchmark.ts` as a set because the monthly report reconciles earlier figures.

Supported by [National Energy SO Open Data](https://www.neso.energy/data-portal/neso-open-licence). Contains BMRS data © Elexon Limited copyright and database right 2026.
