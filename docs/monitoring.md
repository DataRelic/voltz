# Operational monitoring

Use `GET /healthz` for process liveness, including the Docker health check. Use `GET /readyz` to monitor data availability. Both work against the existing Voltz server and support `HEAD`. Readiness evaluates the current snapshot and clock without refreshing feeds. The response is JSON with `Cache-Control: no-store`.

```sh
curl -sS -i http://127.0.0.1:8080/readyz
```

Read `ready` or the HTTP status for a binary probe. Read `status` and `checks[].issues` to detect degraded data while Voltz is still ready.

| HTTP | Condition |
| --- | --- |
| `200` | A usable grid observation exists and every check is below critical severity. The report can still show `starting` or `warning`. |
| `503` | The grid has no usable observation, or at least one check is critical. |

`status` is the strongest check status in the order `critical`, `warning`, `starting`, `ok`. Each check has a stable `id` and each issue has `code`, `severity`, `message` and `action`. `updatedAt` shows when Voltz last accepted a collector response. `dataAt` is the latest usable observation, forecast target, or settlement date. Forecast checks include `coverageUntil`, the end of the last available interval. Weekly costs use British settlement dates. The Ofgem check reports `ratesThrough` as an inclusive British date and `ratesExpireAt` as UTC.

## When a check changes

A reported refresh failure is a warning immediately, including a failure of just one market series when other series refresh successfully. Cached data remains available and ages separately. An overdue collector response raises a separate issue even when its observations or forecast still look usable. Thresholds for refresh age allow for polling and retry time. The warning and critical limits are 5 and 15 minutes for grid, 7 and 20 minutes for the market, 20 and 60 minutes for wind bids, 25 and 60 minutes for station plans, 30 and 90 minutes for PV_Live and regional intensity, 2 and 6 hours for Open-Meteo, 9 and 18 hours for transfers and each European zone, and 18 and 36 hours for the 12-hour NESO collectors.

On startup, a missing feed starts in `starting` for one minute for grid, five minutes for European zones sharing a rate-limited queue, and three minutes elsewhere. After grace, a missing grid is critical. Other missing feeds become warnings and then critical at their respective refresh-age critical limit from process start. Explicit failures and timestamps on cached data are evaluated from startup.

Open-Meteo retries are at least 30 minutes apart. A provider rate limit can extend the wait. If a weather refresh is due but the [saved retry time](context.md#open-meteo-usage) is still ahead, **Data sources** continues to show **Retrying** after a restart. The server keeps the last successful forecast available.

| Data check | Warning | Critical |
| --- | --- | --- |
| Grid interval start | 20 min old | 45 min old |
| Frequency measurement | 5 min old | 15 min old |
| GB observed demand and short-term price | 2 h old | 4 h old |
| Station plans, using periods that have started | 45 min old | 90 min old |
| PV_Live interval start and Elexon wind bids | 90 min old | 3 h old |
| European day-ahead prices, using delivery intervals that have started | 2 h old | 6 h old |
| Daily NESO transfers | 36 h old | 60 h old |
| Weekly NESO balancing, national constraints and boundary costs | 10 settlement dates old | 17 settlement dates old |
| Market forecasts, regional intensity and Open-Meteo | Final available interval ends within 2 h | Final available interval has ended |
| Bundled Ofgem rates | 30 covered British calendar days left including today | No rates cover today in Britain |

Station plans and European prices can include future targets. Those targets do not extend observation freshness. A successful empty wind curtailment result is valid. Its event times cannot identify the latest published day, so the monitor uses its last accepted refresh and failure flag. See the [collector schedules](context.md#update-intervals) and [NESO publication notes](neso.md).

Voltz evaluates the same checks every 30 seconds in the running process and logs changes in issue severity, new issues, and recovery as `Voltz monitoring` records. Look up the check ID in `docker compose logs --tail=100 web` or the Node process output. Persistent issues are logged once per transition. For Ofgem issues, verify and bundle the published next quarter using the [quarterly maintenance guide](bills.md#checking-and-updating-the-figures). The monitoring code reads the snapshot and bundled rates without making upstream requests.
