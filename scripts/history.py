#!/usr/bin/env python3
"""Build a monthly GB history from NESO. No downloads happen when the app boots."""
import argparse
import csv
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from functools import lru_cache
import json
from math import isfinite
from pathlib import Path
import tempfile
from urllib.parse import urlparse
from urllib.request import urlopen, urlretrieve
from zoneinfo import ZoneInfo

GB = ZoneInfo("Europe/London")
UTC = timezone.utc
FIRST = date(2020, 1, 1)
CABLES = {"IFA", "IFA2", "BRITNED", "MOYLE", "EAST_WEST", "NEMO", "NSL", "ELECLINK", "VIKING", "GREENLINK"}


def next_month(day):
    return (day.replace(day=28) + timedelta(days=4)).replace(day=1)


@lru_cache(maxsize=4000)
def start(day):
    return datetime.combine(day, time(), tzinfo=GB).astimezone(UTC)


def periods(first, end):
    return (start(end) - start(first)) // timedelta(minutes=30)


@lru_cache(maxsize=4000)
def settlement_day(text):
    for fmt in ("%Y-%m-%d", "%d-%b-%Y", "%d-%b-%y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Unknown settlement date {text}")


def number(value):
    x = float(value)
    if not isfinite(x):
        raise ValueError(f"Invalid value {value}")
    return x


def store(bucket, month, key, values):
    if key in bucket[month]:
        raise ValueError(f"Duplicate observation {key}")
    bucket[month][key] = values


def energy(rows, end):
    values = defaultdict(dict)
    for row in rows:
        at = datetime.fromisoformat(row["DATETIME"])
        if at.tzinfo is None:
            at = at.replace(tzinfo=UTC)
        local = at.astimezone(GB).date()
        if not FIRST <= local < end:
            continue
        if at.minute not in (0, 30) or at.second or at.microsecond:
            raise ValueError(f"Off-grid timestamp {at}")
        # NESO's total includes its import component. Use its own rounded total
        # and remove that component once. Wind includes smaller embedded farms.
        mw = (
            number(row["GENERATION"]) - number(row["IMPORTS"]),
            number(row["WIND"]) + number(row["WIND_EMB"]),
            number(row["GAS"]),
            number(row["SOLAR"]),
        )
        store(values, local.replace(day=1), at.astimezone(UTC), mw)
    return values


def flows(rows, end):
    values = defaultdict(dict)
    fields = {name + "_FLOW" for name in CABLES}
    for row in rows:
        if row.get("FORECAST_ACTUAL_INDICATOR", "A") != "A":
            continue
        day = settlement_day(row["SETTLEMENT_DATE"])
        if not FIRST <= day < end:
            continue
        if {key for key in row if key.endswith("_FLOW")} != fields:
            raise ValueError("Check NESO's interconnector columns before updating")
        index = int(row["SETTLEMENT_PERIOD"])
        if not 1 <= index <= periods(day, day + timedelta(days=1)):
            raise ValueError(f"Invalid settlement period {day} {index}")
        links = [number(row[key]) for key in sorted(fields)]
        mw = (number(row["ND"]), sum(max(n, 0) for n in links), sum(max(-n, 0) for n in links))
        store(values, day.replace(day=1), (day, index), mw)
    return values


def limits(rows, end):
    values = defaultdict(dict)
    for row in rows:
        day = date.fromisoformat(row["Date"])
        if FIRST <= day < end:
            store(values, day.replace(day=1), day, number(row["Thermal constraints cost"]))
    return values


def sum_mwh(group, expected, keys):
    if len(group) != expected:
        return dict.fromkeys(keys)
    return {key: sum(row[i] for row in group.values()) / 2 for i, key in enumerate(keys)}


def months(generation, demand, costs, end):
    month = FIRST
    while month < end:
        following = next_month(month)
        count = periods(month, following)
        days = (following - month).days
        daily = costs[month]
        # An absent row means the monthly total is unknown. A published zero counts.
        yield {
            "month": month.isoformat()[:7],
            "periods": count,
            "mixPeriods": len(generation[month]),
            "demandPeriods": len(demand[month]),
            "costDays": len(daily),
            **sum_mwh(generation[month], count, ["generation", "wind", "gas", "solar"]),
            **sum_mwh(demand[month], count, ["demand", "imports", "exports"]),
            "thermal": sum(daily.values()) if len(daily) == days else None,
        }
        month = following


def build(folder, end, offline):
    def source(slug, names):
        if offline:
            package = json.loads((folder / (slug + ".json")).read_text())
        else:
            url = "https://api.neso.energy/api/3/action/package_show?id=" + slug
            with urlopen(url, timeout=30) as reply:
                package = json.load(reply)["result"]
        if package["license_title"] != "NESO Open Data Licence":
            raise ValueError("Check the licence for " + slug)
        for name in names:
            matches = [r for r in package["resources"] if r["format"] == "CSV" and r["name"] == name]
            if len(matches) != 1:
                raise ValueError("Check NESO resource " + name)
            url = matches[0]["url"]
            parsed = urlparse(url)
            if parsed.scheme != "https" or parsed.hostname != "api.neso.energy":
                raise ValueError("Check the download host for " + name)
            path = folder / Path(parsed.path).name
            if not offline:
                print("Reading", name)
                urlretrieve(url, path)
            with path.open(encoding="utf-8-sig", newline="") as stream:
                yield from csv.DictReader(stream)

    last = end - timedelta(days=1)
    years = range(FIRST.year, last.year + 1)
    financial = range(FIRST.year - 1, last.year + (last.month >= 4))
    generation = energy(source("historic-generation-mix", ["Historic GB Generation Mix"]), end)
    demand = flows(source("historic-demand-data", [f"Historic Demand Data {y}" for y in years]), end)
    costs = limits(source("constraint-breakdown", [f"Constraint Breakdown {y}-{y+1}" for y in financial]), end)
    return list(months(generation, demand, costs, end))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--through", help="Last completed month to include (YYYY-MM)")
    parser.add_argument("--source-dir", type=Path, help="Reuse local catalogue results and CSVs offline")
    parser.add_argument("--output", type=Path, default=Path("public/data/history.json"))
    args = parser.parse_args()
    current = datetime.now(GB).date().replace(day=1)
    end = next_month(date.fromisoformat(args.through + "-01")) if args.through else current
    if not FIRST < end <= current:
        parser.error("Choose a completed month from January 2020 onwards")
    with tempfile.TemporaryDirectory() as tmp:
        rows = build(args.source_dir or Path(tmp), end, args.source_dir is not None)
    for row in rows:
        missing = [k for k in ("generation", "demand", "thermal") if row[k] is None]
        if missing:
            print(row["month"], "incomplete", ", ".join(missing))
    if not all(any(row[key] is not None for row in rows[-3:]) for key in ("generation","demand","thermal")):
        raise ValueError("A source has no recent complete month. Check the publication before replacing the archive.")
    args.output.write_text("[\n" + ",\n".join("  " + json.dumps(row) for row in rows) + "\n]\n")
    print(f"Wrote {len(rows)} months through {rows[-1]['month']} to {args.output}")


if __name__ == "__main__":
    main()
