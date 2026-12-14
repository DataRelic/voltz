# Monthly electricity history

[Return to Voltz](../README.md) · [Data sources and schedules](context.md) · [Household estimates](bills.md)

Choose **History** in the footer or open `#history`. Pick a measure, then select a bar, move with the arrow keys or use the month list. The chart compares your selection with the same month a year earlier, including when you limit the view to the last 24 months.

The [monthly archive](../public/data/history.json) runs from January 2020 through November 2026. Each measure opens on its latest complete month. Grey stripes mark missing observations. A missing figure stays blank even when the other measures for that month are complete.

## What each measure covers

- **Electricity made in GB** uses [NESO’s historic generation mix](https://www.neso.energy/data-portal/historic-generation-mix). We subtract its own imports column from its published generation total. The total includes estimates for smaller sites and storage output. NESO cleans the series, rounds observations and sets negative net values to zero. This measure has a different scope from the five-minute Elexon total on Generation.
- **Wind, gas and solar** come from the same series. Wind combines the wind and embedded wind columns. Solar uses NESO’s solar category. Some transmission-connected solar is included in other generation.
- **Grid demand** uses the national demand column from [Historic Demand Data](https://www.neso.energy/data-portal/historic-demand-data). It excludes power used to pump water into storage, power used at generating stations and electricity exported to neighbouring grids.
- **Imports and exports** use the ten signed interconnector columns in that demand archive. For every half hour, we add positive cable readings to imports and the magnitude of negative readings to exports. Two cables carrying power in opposite directions both count. An annual or monthly net figure would hide that. We skip forecast rows. NESO publishes this series about three weeks in arrears.
- **Cost of grid limits** adds the signed daily thermal cost in [NESO’s Constraint Breakdown](https://www.neso.energy/data-portal/constraint-breakdown) in pounds. It covers the network as a whole. A missing day invalidates that month. The December 2026 build lacks 8 April 2025 and 8 November 2026. A zero supplied by NESO counts as a reading.
- **Home electricity** uses [Ofgem’s quarterly rates](bills.md#checking-and-updating-the-figures) from October 2024 onwards. It prices the same 2,500 kWh and 365 standing charges at that month’s GB average capped Direct Debit rates. This isolates tariff changes. For an estimate across tariffs that actually applied, use **Bills → Last 12 months**.

A half hour at an average of 1 MW contributes 0.5 MWh. The archive stores energy in MWh and costs in pounds. The chart displays trillions of watt-hours (TWh), with 1 TWh equal to a billion kWh. We calculate changes before rounding for display. A lower total in a short month can partly reflect fewer days.

## How to update the archive

Use Python 3.11 or newer with the system time zone database. Run this from the repository root each month after the reports arrive.

```sh
python3 scripts/history.py
node --test tests/history.test.ts
```

The [builder](../scripts/history.py) uses the standard library. It looks up CSV resources through the NESO catalogue, verifies the licence and expected columns, and removes temporary downloads when finished. No provider key is needed. The generation file alone is roughly 60 MB. The web server only serves the small monthly result.

The default end is the last finished British calendar month. To reproduce this release’s date range, use `python3 scripts/history.py --through 2026-11`. Use `--output` to compare a trial build with the checked-in JSON. NESO can revise earlier data. Review the differences and any incomplete periods before committing a refresh.

Generation timestamps are UTC. Demand data uses British settlement dates and periods. Both are grouped by British calendar month, so clock-change days have 46 or 50 half hours. The builder checks unique timestamps and settlement periods independently of row order, validates the expected counts and keeps each series separate.

[Supported by National Energy SO Open Data](https://www.neso.energy/data-portal/neso-open-licence). Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
