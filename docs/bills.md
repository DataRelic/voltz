# From the electricity market to a home bill

[Back to Voltz](../README.md) · [Data collection](context.md) · [Calculator](../shared/bills.ts) · [Rates](../shared/caps.ts)

**What would my home pay?** On **Bills**, choose your region and enter the kWh your supplier says you used over a year. Turn on **Include mains gas** only if you have a gas supply. For gas, copy the kWh from a bill. A reading in cubic metres or cubic feet needs converting first.

**Using a shared screen?** Your entries stay in this tab as you switch views. On **Bills**, choose **Reset bill** to restore the example household. This clears your region, annual totals and every period you entered, even if you’ve since hidden the gas figures. Reloading also clears station searches.

**What did people actually spend?** Choose **UK survey average** for the Office for National Statistics survey. This covers a different period and a wider range of homes than the calculator.

**Why is my tariff higher than the wholesale price?** The APX figure on **Costs** is a trading index for a particular half hour. A supplier buys energy at many prices, often months ahead. Gas-fired power stations can set the wholesale electricity price when their output is needed. This is how gas prices can affect an all-electric home. A household only has a separate gas bill for gas supplied to the home. [Ofgem explains how wholesale prices reach bills](https://www.ofgem.gov.uk/blog/wholesale-energy-costs-and-your-bills).

[![The Costs screen shows a 14.58p wholesale price above the home price of 26.32p per kWh plus the daily charge](images/costs.png)](images/costs.png)

On 14 December 2026 the **11:30–12:00** wholesale index was **14.58p/kWh**. The blue **Home electricity** panel shows the rate that applies to the example household, **26.32p/kWh plus 54.83p a day**. Subtracting these unit prices would miss both the supplier’s advance purchases and the other costs included in a household tariff. Select the blue panel to use your own region and annual kWh. European prices in the example come from [Bundesnetzagentur | SMARD.de](https://www.smard.de/en/) via [Energy-Charts.info](https://api.energy-charts.info/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Contains BMRS data © Elexon Limited copyright and database right 2026.](https://www.elexon.co.uk/bsc/data/balancing-mechanism-reporting-agent/copyright-licence-bmrs-data/)

## A worked example

These figures use **14 December 2026** as the comparison date and GB average capped Direct Debit rates. The household uses [Ofgem’s typical annual quantities](https://www.ofgem.gov.uk/sites/default/files/2026-05/Review%20of%20typical%20domestic%20consumption%20values%20decision.pdf#page=7) of 2,500 kWh of electricity and, where connected, 9,500 kWh of gas. Keeping consumption the same isolates the effect of price changes.

| Period | Electricity | Mains gas | Both | Both per month |
| --- | ---: | ---: | ---: | ---: |
| 14 Dec 2024 – 13 Dec 2025 | £846.95 | £729.38 | £1,576.33 | £131.36 |
| 14 Dec 2025 – 13 Dec 2026 | £863.21 | £734.67 | £1,597.88 | £133.16 |
| One year at Oct–Dec 2026 rates | £858.13 | £865.48 | £1,723.61 | £143.63 |

Electricity alone would cost **£71.51 a month** in the last row. Using 2,500 kWh at 26.32p costs £658.00. Adding 365 daily standing charges of 54.83p adds £200.13. A home using 3,800 kWh would pay about £100.02 a month at the same rates. Each monthly amount is a yearly estimate divided by 12. A Direct Debit can also reflect an account balance, revised forecast or payment plan.

[Ofgem’s cap](https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-and-standing-charges-explained) limits rates on default tariffs. It does not impose a maximum yearly spend. Unit prices and standing charges together already include allowances for buying energy, running the network, government schemes, supplier costs and profit, and applicable VAT. Adding wholesale prices, levies, or the costs on the balancing screens separately would double count.

## What the UK survey measures

[ONS Family spending, workbook 1](https://www.ons.gov.uk/peoplepopulationandcommunity/personalandhouseholdfinances/expenditure/datasets/familyspendingworkbook1detailedexpenditureandtrends) reports mean weekly spending in table A1, column G, categories 4.4.1 and 4.4.2. The survey covers **all UK households**, including Northern Ireland and homes that don’t use mains gas. This is a household mean, so it cannot tell you what most homes pay or what a gas-connected home alone spends on gas.

| Survey year | Electricity per week | Gas per week | Electricity per month | Gas per month | Combined per month |
| --- | ---: | ---: | ---: | ---: | ---: |
| Apr 2024 – Mar 2025 | £20.00 | £14.10 | £86.67 | £61.10 | £147.77 |
| Apr 2023 – Mar 2024 | £21.50 | £17.00 | £93.17 | £73.67 | £166.83 |

The app multiplies the weekly means by 52 and divides by 12. It adds the two figures before rounding, so displayed components can differ from the total by a penny. The latest survey in this revision was released on 11 June 2026.

You may also see **£1,077.40** for UK standard electricity in 2025/26. The [DESNZ annual domestic bills workbook](https://www.gov.uk/government/statistical-data-sets/annual-domestic-energy-price-statistics), table 2.2.1 (Financial Year), compares tariffs at a fixed **3,400 kWh**. That is a different question from the ONS survey and the 2,500 kWh Ofgem example. The [DESNZ consumption review](https://assets.publishing.service.gov.uk/media/67e3eae39c9de963bc39b482/consumption-level-review-march-2025-methodology.pdf) explains its choice of usage.

## How Voltz calculates a bill

1. **Pick the period.** The last 12 complete months end yesterday in Britain. The year before ends the day before that window starts. A 29 February anniversary falls on 28 February in a shorter year. The constant-price comparison holds the selected quarter’s rates steady for 365 days. It makes no prediction about future price changes.
2. **Allocate the kWh.** The [DESNZ seasonal profile, page 12](https://assets.publishing.service.gov.uk/media/69ca899fb111d64c49bb3d7c/domestic-energy-prices-methodology.pdf#page=12) assigns 30%, 20%, 20% and 30% of electricity use to successive quarters from January. Gas uses 40%, 20%, 10% and 30%. When a season spans two years, Voltz splits it by days covered.
3. **Use your figures if provided.** Under **Rates & usage**, entering whole kWh per period replaces the seasonal estimate for that fuel. The same usage pattern applies to the preceding comparison year. The tab holds the figures in memory. Changing that fuel’s annual kWh, refreshing or starting a new UK day clears the custom split. The server never receives these figures.
4. **Price each period.** Multiply kWh by the unit rate and calendar days by the daily standing charge. Add the results and divide pence by 100. A day with 23 or 25 hours still incurs one daily charge. A connected meter using zero kWh still has a standing charge. Switching off mains gas removes both gas charges.
5. **Sum before rounding.** The map applies the same usage to each of the 14 regions. Regional boundaries are approximate. Fixed, time-of-use, Economy 7 and prepayment tariffs, discounts and supplier-specific adjustments can produce different bills.

The [regional cap tables](https://www.ofgem.gov.uk/energy-regulation/domestic-and-non-domestic/energy-pricing-rules/energy-price-cap/energy-price-cap-default-tariff-levels) call Direct Debit “Other Payment Method”. Page 1 gives gas and page 4 gives single-rate electricity. For a region, take the annual amount at zero use divided by 365 for the daily charge. Subtract the zero-use amount from the annual amount at the published benchmark, then divide by that benchmark’s kWh for the unit price. Apply VAT once. The historical benchmark varies by edition and fuel.

### GB rates in this revision

The GB row uses [Ofgem’s published average rates](https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-unit-rates-and-standing-charges) in pence including applicable VAT. [HMRC’s temporary zero rate](https://www.gov.uk/guidance/vat-on-fuel-and-power-notice-70119) applies to domestic electricity in GB from October 2026 through June 2027. Gas includes 5% throughout these periods.

| Quarterly source | Electricity p/kWh | Electricity p/day | Gas p/kWh | Gas p/day |
| --- | ---: | ---: | ---: | ---: |
| [Oct–Dec 2024](https://www.ofgem.gov.uk/sites/default/files/2024-08/Benchmark_Maximum_Charges_for_the_Charge_Restriction_Period_13a.pdf) | 24.50 | 60.99 | 6.24 | 31.66 |
| [Jan–Mar 2025](https://www.ofgem.gov.uk/sites/default/files/2024-11/Benchmark_Maximum_Charges_for_the_Charge_Restriction_Period_13b.pdf) | 24.86 | 60.97 | 6.34 | 31.65 |
| [Apr–Jun 2025](https://www.ofgem.gov.uk/sites/default/files/2025-02/Benchmark-Maximum-Charges-for-the-Charge-Restriction-Period-14a.pdf) | 27.03 | 53.80 | 6.99 | 32.67 |
| [Jul–Sep 2025](https://www.ofgem.gov.uk/sites/default/files/2025-05/Energy%20price%20cap%20levels%201%20July%20to%2030%20September%202025_0.pdf) | 25.73 | 51.37 | 6.33 | 29.82 |
| [Oct–Dec 2025](https://www.ofgem.gov.uk/sites/default/files/2025-08/energy-price-cap-levels-1-october-31-december-2025.pdf) | 26.35 | 53.68 | 6.29 | 34.03 |
| [Jan–Mar 2026](https://www.ofgem.gov.uk/sites/default/files/2025-11/15b-cap-tables.pdf) | 27.69 | 54.75 | 5.93 | 35.09 |
| [Apr–Jun 2026](https://www.ofgem.gov.uk/sites/default/files/2026-02/16a-PDF-cap-tables.pdf) | 24.67 | 57.21 | 5.74 | 29.09 |
| [Jul–Sep 2026](https://www.ofgem.gov.uk/sites/default/files/2026-05/Energy-price-cap-levels-1-July-to-30-September-2026.pdf) | 26.11 | 57.19 | 7.33 | 29.04 |
| [Oct–Dec 2026](https://www.ofgem.gov.uk/sites/default/files/2026-08/17a-PDF-Cap-Tables.pdf) | 26.32 | 54.83 | 7.97 | 29.68 |
| [Jan–Mar 2027](https://www.ofgem.gov.uk/sites/default/files/2026-11/energy-price-cap-levels-1-January-to-31-March-2027.pdf) | 32.69 | 54.77 | 10.96 | 29.65 |

## Checking and updating the figures

Run the offline calculator tests with `node --test tests/bills.test.ts`. For an independent check, run `uv run scripts/check-households.py` from the project root. With [uv](https://docs.astral.sh/uv/) installed, the script downloads Ofgem Annex 9 and the two ONS workbooks into `.cache/`, verifies the file hashes and compares both sets of reference figures to the code. A hash mismatch needs a check of the publisher’s revision before changing the pinned digest.

- **Each quarter** append the new [rates](../shared/caps.ts) for both fuels with the exact dates, links, benchmark usage and VAT. Keep at least two years of history before the active quarter. The latest two quarters drive the selector. A missing or overlapping day disables the affected historical comparison. Voltz stops calling a rate current when its period expires.
- **Each ONS release** check the reporting year, definitions and column headings. Update [the two weekly means](../shared/bills.ts), the [verification script](../scripts/check-households.py), tests and examples together.
- **Each time the tariff model changes** review the allowance labels and periods in [the bill explainer](../src/components/Explanation.tsx) and [the extraction script](../scripts/allowances.py).

The cost breakdown in **Your bill** holds annual consumption at the 2,500 kWh benchmark. Rebuild [the allowance table](../shared/allowances.json) with `uv run scripts/allowances.py` followed by `npx prettier --write shared/allowances.json`. The script downloads the November 2026 [Ofgem tariff cap and Annex 9 models](https://www.ofgem.gov.uk/energy-regulation/domestic-and-non-domestic/energy-pricing-rules/energy-price-cap/energy-price-cap-default-tariff-levels), verifies both SHA-256 digests and checks the adjusted total in each of 14 regions for each quarter. It groups direct fuel and capacity market costs as wholesale, network and policy allowances separately, operating and industry charges including debt together, and the remaining adjustments, supplier earnings and headroom together. The GB row averages the unrounded regional amounts. The national rate calculator uses Ofgem’s rounded rates, which differ by seven pence a year from this calculation for October–December. Regenerate and reconcile both quarters whenever the cap tables change.
