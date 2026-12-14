# NESO data in Voltz

The [NESO collector](../server/neso.ts) downloads CSV files from `api.neso.energy`, verifies each header and validates the dates and numeric fields. The [scheduler](../server/feeds.ts) refreshes the five feeds independently. A new check can return the same published day.

| Snapshot key | What it contains | Server checks |
| --- | --- | --- |
| `transfers` | Scottish border flow and national demand, MW | Every 6 hours and at 08:36 UTC |
| `curtailment` | Recorded wind reductions, MW | Every 12 hours and at 08:40 UTC |
| `balancing` | Six published GB balancing cost categories, £ | Every 12 hours |
| `network` | Nationwide constraint breakdown including thermal limits, £ | Every 12 hours |
| `constraints` | Thermal costs at six named boundaries, £ | Every 12 hours |

The cost reports generally update weekly. Each download has a 30-second timeout, including reading the body. The annual feeds check NESO CKAN metadata with an 8-second timeout and fall back to pinned 2026/27 and 2025/26 downloads. The previous year's data is included when the requested window crosses the 1 April financial-year boundary.

## Transfers and demand

The three-day window ends on the latest published settlement date with complete actuals and may include a partial day. It uses only rows marked `FORECAST_ACTUAL_INDICATOR=A`. `demand` is GB National Demand (ND) and `englandWalesDemand` is the same measure for England and Wales. Embedded wind and solar remain NESO model estimates even on rows marked actual. Positive `scottishTransfer` is flow from Scotland to England and Wales. [Demand Data Update](https://www.neso.energy/data-portal/daily-demand-update/demand_data_update) · [NESO sign convention](https://www.neso.energy/data-portal/historic-demand-data/historic_demand_data_2024)

Settlement periods advance in half-hours from local London midnight. This gives 46 intervals on the March clock-change day and 50 on the October clock-change day. Returned timestamps are interval starts in UTC. Display the source interval alongside current readings because the series updates daily.

## Wind reductions

The three-day window ends on the latest settlement date in the Wind BOA file. Negative `BOA_Volume` entries represent reductions in MW. The absolute values contribute to the interval total and the ten highest site totals. Multiply an interval's MW by 0.5 hours to obtain MWh for that period. As a cross-check, the October 2026 negatives integrate to approximately 1.99 TWh, consistent with NESO's published 2.0 TWh for the month. [Wind BOA resource and units](https://www.neso.energy/data-portal/wind-bmu-boa-volumes/wind_boa_volumes_202627) · [October 2026 Monthly Balancing Cost Report](https://www.neso.energy/document/391496/download)

Coverage is wind balancing mechanism units used in NESO's incentive forecasts. The grouping uses BM unit code prefixes and published unit names to identify farms, so some extensions can appear under a shared site code. Periods with no reported reductions are absent. An empty result represents an absence of recorded reductions in the returned window.

## Costs

- `balancing` is the sum of six GBP columns from NESO's half-hourly Daily Balancing Costs resource, aggregated over complete GB settlement days. The columns are Energy Imbalance, Frequency Control, Positive Reserve, Constraints, Negative Reserve and Other. Energy imbalance and other items can contribute signed values. The reported subtotal for October 2026 is about £678.0m, while NESO's reconciled monthly report gives £745.1m. Use the subtotal label and keep monthly report figures distinct. The data measures balancing cost components in pounds, distinct from BSUoS tariff rates and charge recovery. [Daily Balancing Costs data dictionary](https://www.neso.energy/data-portal/daily-balancing-costs-balancing-services-use-system/daily_balancing_costs_2026-2027) · [October monthly report](https://www.neso.energy/document/391496/download#page=14) · [October BSUoS outturn](https://www.neso.energy/document/390226/download#page=2)
- `constraints` contains NESO's daily outturn in pounds at six selected boundaries, currently ESTEX, SSHARN, SCOTEX, SSE-SP, SEIMP and SWALEX. It covers a subset of GB thermal constraint costs and reflects constraint management spend at each boundary. No direct wind compensation series is present. NESO publishes separate nationwide constraint breakdown data. [Thermal Constraint Costs](https://www.neso.energy/data-portal/thermal-constraint-costs) · [Constraint Breakdown Costs and Volume](https://www.neso.energy/data-portal/constraint-breakdown)

Each cost feed returns a 30-settlement-date window ending at its latest published date. Missing days or boundaries stay absent and published zeroes are retained. The latest published dates may differ from one another and from the dates on the power feeds.

## Comparing constraint costs

The nationwide [Constraint Breakdown](https://www.neso.energy/data-portal/constraint-breakdown) publishes daily figures for thermal limits, voltage, inertia and limiting the largest loss. Voltz totals the four signed cost columns in pounds and discards incomplete dates. This data can differ from the constraints category in the Daily Balancing Costs download. NESO can reclassify actions and update separate publications on different schedules. Voltz displays the series independently.

The balancing component breakdown preserves all six signed amounts. For example, on 6 December 2026 the energy imbalance entry was negative. The six-category subtotal was therefore smaller than the costs of managing network constraints on that date.

Map paths use [NESO’s schematic reference map](https://api.neso.energy/dataset/f0055054-c55c-4068-a01c-61da4334e58f/resource/29d824c5-9ea9-4520-943d-3e61913cd8ff/download/map.png). A boundary represents a group of limits across part of the network. The six reported boundaries are a subset, and the map deliberately shows no individual circuits. See [NESO’s boundary descriptions](https://www.neso.energy/document/382271/download#page=12) for additional context.

## Matching cuts with imports

The Reductions view joins the wind BOA and [Demand Data Update](https://www.neso.energy/data-portal/daily-demand-update/demand_data_update) releases at the same UTC settlement start. It uses only actual observations. Each of the ten signed interconnector columns maps to its Elexon cable identifier. The units are half-hour average MW. Until all ten values are available from NESO, Voltz can calculate half-hour cable averages from Elexon. This requires all six matching five-minute readings for all ten cables. Any gap suppresses that comparison. Only NESO provides the Scottish transfer. The app never carries it forward to another time.

The [Elexon bid feed](grid.md#wind-bid-payments) extends the series after the last daily NESO observation. The footer identifies the wind source and the cable detail identifies the source of the flows. For overlapping periods the published NESO wind values take priority. Matching bid payments are displayed only if both the total and each listed farm agree within 0.1 MW, allowing for rounding in the per-unit data.

The count of matched periods includes half hours with at least one reported negative wind action and all ten interconnector values. Positive GB net imports mean that imports exceeded exports across these cables during the half hour. A gap on the timeline means no recorded reduction is available. The map shows sites matched to the published codes through the unit register, station catalogue and selected additional matches in `shared/reductions.ts`. Unlocated sites still appear in the ranking. The total includes all recorded reductions, including sites outside the top ten.

These figures show when reductions and imports coincided. Assessing avoidable expenditure requires the cost of a feasible alternative dispatch, including transmission limits, location, availability and contracted terms. A simple overlap cannot identify it.
