#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl==3.1.5", "pyproj==3.8.0"]
# ///
"""Build the Voltz station catalog from pinned DESNZ releases and cited corrections."""

import argparse
from collections import Counter
import csv
from dataclasses import dataclass, replace
import hashlib
import json
import math
from pathlib import Path
import re
import tempfile
from urllib.request import urlretrieve

from openpyxl import load_workbook
from pyproj import Transformer


ROOT = Path(__file__).resolve().parents[1]
COUNTRIES = {"England", "Wales", "Scotland"}
INPUTS = {
    "repd": (
        "https://assets.publishing.service.gov.uk/media/6af42ff0a4004bdbe54e54a5/REPD_Publication_Q3_2026.csv",
        "48e76c49f33a1090e78108d1ea9bfe689b35963ea3be1bb4f6516d038a5ff862",
        "repd.csv",
    ),
    "dukes": (
        "https://assets.publishing.service.gov.uk/media/6a6a365b0ddb7e4831c629f3/DUKES_5.11.xlsx",
        "760286f4cb3168f04a5ee1b581dbfcb35e1d65a5ea0151bb2dd4dc12dca2c72a",
        "dukes.xlsx",
    ),
}

# British National Grid with the OSGB36 to WGS 84 Helmert operation (EPSG:1314).
# The explicit transform yields the same map points without optional PROJ grid files.
TO_WGS84 = Transformer.from_crs(
    "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 "
    "+ellps=airy +towgs84=446.448,-125.157,542.060,0.1502,0.2470,0.8421,-20.4894 "
    "+units=m +type=crs",
    "EPSG:4326",
    always_xy=True,
)

REPD_FUELS = {
    "Wind Onshore": "wind",
    "Wind Offshore": "offshore",
    "Solar Photovoltaics": "solar",
    "Large Hydro": "hydro",
    "Small Hydro": "hydro",
    "Pumped Storage Hydroelectricity": "storage",
    "Biomass (dedicated)": "biomass",
}
# DUKES covers legacy hydro in much greater detail. Add only REPD hydro sites
# without a corresponding DUKES record, rather than double-counting whole schemes.
REPD_HYDRO_SUPPLEMENTS = {"391", "6601"}
REPD_EXCLUDE = {
    "132",  # SAICA electrical CHP uses natural gas and biogas.
    "175", "192", "6659",  # Counted in the Drax station total.
    "4986",  # Duplicate planning record for Wilsom Farm.
    "2485",  # Beatrice Demonstrator, decommissioned according to Scottish Government.
    "3079",  # Original Coal Clough turbines, replaced by project 4321.
    "3301", "3593",  # Original Hagshaw Hill turbines, replaced by project 7456.
    "3645",  # Earlier Melton application linked from the built project 4995.
    "4730",  # St Andrews Eden Campus is a heat-only biomass installation.
    "5523",  # North Tenement is also recorded as Popehill Farm (6108).
    "6087",  # Tansterne was non-operational in the administrators' 2026 report.
    "6501",  # Race Bank phase 2, merged into 2515.
}
REPD_PHASES = {
    # Distinct operational phases sharing a published site point.
    "1537": ("Scottow Moor Solar Farm", ("5199",)),
    "2369": ("Fiskerton Airfield Solar Farm", ("5118",)),
    "2565": ("Carno Wind Farm", ("3277",)),
    "2723": ("Millennium Wind Farm", ("4682",)),
    "3116": ("Black Law Wind Farm", ("4253", "4580")),
    "3117": ("Ardrossan Wind Farm", ("4668",)),
    "3132": ("Glass Moor Wind Farm", ("3765",)),
    "3534": ("Rothes Wind Farm", ("3951",)),
    "3787": ("Beinneun Wind Farm", ("3619",)),
    "4015": ("Ewe Hill Wind Farm", ("3627",)),
    "3810": ("Blantyre Muir Wind Farm", ("4240",)),
    "4667": ("Mid Hill Wind Farm", ("4627",)),
    "5259": ("Grove Solar Park", ("6163",)),
}
# These corrections preserve the original REPD IDs and use its grid points
# except where a mapped point is explicitly overridden.
REPD_EDITS = {
    "24": {"name": "Beckton Sewage Works Biodiesel Plant"},
    "35": {"name": "Wilton 10 Biomass", "capacity": 35, "easting": 457061, "northing": 521936, "source": "dukes"},
    "143": {"name": "Beckton Waste-Fat CHP"},
    "155": {"name": "Markinch Biomass CHP", "capacity": 61, "source": "markinch"},
    "166": {"capacity": 34, "source": "dukes"},
    "173": {"name": "Kent Renewable Energy Plant", "capacity": 27, "source": "kentrep"},
    "196": {"name": "Steven’s Croft", "capacity": 46, "source": "dukes"},
    "2479": {"name": "Hywind Scotland"},
    "2488": {"name": "Gunfleet Sands Demonstrator"},
    "2489": {"name": "Gunfleet Sands 2"},
    "2490": {"name": "Gunfleet Sands 1"},
    "2496": {"name": "Robin Rigg East"},
    "2497": {"name": "Robin Rigg West"},
    "2500": {"name": "Walney 1"},
    "2502": {"name": "Hornsea 2", "bm_unit_prefix": "HOWBO-"},
    "2504": {"name": "Kentish Flats Extension"},
    "2505": {"name": "Aberdeen Offshore Wind Farm"},
    "2506": {"name": "Walney 2"},
    "2513": {"name": "Lincs"},
    "2514": {"name": "Teesside Offshore Wind Farm"},
    "2515": {"name": "Race Bank", "capacity": 573},
    "2523": {"name": "Blyth Offshore Wind Farm"},
    "2524": {"name": "East Anglia One"},
    "2525": {"name": "Hornsea 1", "bm_unit_prefix": "HOWAO-"},
    "2528": {"name": "Levenmouth Demonstration Turbine"},
    "2533": {"name": "Walney Extension"},
    "2534": {"bm_unit_prefix": "MOWEO-"},
    "2538": {"name": "Dudgeon"},
    "2539": {"name": "Burbo Bank Extension"},
    "2540": {"bm_unit_prefix": "SGRWO-"},
    "2543": {"name": "Gwynt y Môr", "bm_unit_prefix": "GYMRO-"},
    "2544": {"name": "Humber Gateway"},
    "2545": {"name": "Westermost Rough"},
    "2867": {"name": "Hillhead of Auquhirie"},
    "3220": {"easting": 278965, "northing": 630750},
    "3292": {"name": "Beinn an Tuirc 1"},
    "3297": {"name": "Novar 1", "easting": 255500, "northing": 871000},
    "4013": {"name": "Novar 2"},
    "4031": {"name": "St John’s Hill"},
    "4157": {"easting": 265931, "northing": 613982},
    "4281": {"easting": 301624, "northing": 651749},
    "4321": {"name": "Coal Clough Wind Farm"},
    "4525": {"name": "Beinn an Tuirc 2"},
    "4643": {"easting": 268129, "northing": 640258},
    "6108": {"name": "North Tenement Solar Farm"},
    "6158": {"name": "Moray West", "bm_unit_prefix": "MOWWO-"},
    "6828": {"bm_unit_prefix": "VKNGW-"},
    "6839": {"source": "dinorwig"},
    "6842": {"easting": 250350, "northing": 821750},
    "7456": {"name": "Hagshaw Hill Wind Farm", "capacity": 79.8, "source": "hagshaw"},
}
# These wind and biomass projects have confirmation of commercial operation
# independent of their lagging REPD planning status.
REPD_OPERATION_CONFIRMED = {
    "153": {"source": "teesrep"},
    "3328": {"source": "cumberhead", "capacity": 113},
    "3387": {"source": "dukes", "name": "Beinn an Tuirc 3", "capacity": 49.95,
             "easting": 178669, "northing": 638956},
    "4385": {"source": "kennoxhead", "bm_unit_prefix": "KENNW-"},
    "4631": {"source": "crystalrig", "name": "Crystal Rig 4", "capacity": 49,
             "easting": 368562, "northing": 672486},
    "6071": {"source": "dukes", "capacity": 69.1, "easting": 239947, "northing": 393525},
    "6327": {"source": "dukes", "name": "Longhill Burn Wind Farm", "capacity": 50},
    "6590": {"source": "dukes", "name": "Twentyshilling Hill Wind Farm"},
    "6607": {"source": "northkyle", "name": "North Kyle Wind Farm", "capacity": 220.5,
             "bm_unit_prefix": "NOKYW-"},
    "6701": {"source": "dukes", "name": "Gorse Lane Solar Farm", "capacity": 49.996},
    "7630": {"source": "edf-solar", "capacity": 49.8},
    "8053": {"source": "dukes", "capacity": 49.987},
    "8257": {"source": "dukes", "capacity": 20.884},
    "8406": {"source": "dukes", "name": "St Clere’s Solar Farm", "capacity": 23.1},
    "8517": {"source": "dukes", "name": "Vicarage Drove Solar Farm", "capacity": 66.053},
    "9610": {"source": "edf-solar", "name": "Tye Lane Solar Farm", "capacity": 49.9},
}
DUKES_EXCLUDE = {
    "GAS-001280",  # Counted in the Spalding site total.
    "HNF-000228",  # Counted in the Dolgarrog station total.
    "HNF-000284",  # Counted in the Fasnakyle station total.
    "HNF-000092",  # Counted in the Cwm Rheidol station total.
}
DUKES_BIOMASS = {"BIO-000137", "BIO-000501", "BIO-000632"}
DUKES_SOLAR = {"SOL-001648", "SOL-001662"}
DUKES_EDITS = {
    "BIO-000137": {"name": "Glanford Biomass Power Station"},
    "BIO-000501": {"name": "Drax", "source": "drax"},
    "GAS-000136": {"name": "Killingholme"},
    "GAS-000162": {"name": "Connah’s Quay"},
    "GAS-000169": {"name": "South Humber Bank"},
    "GAS-000170": {"name": "King’s Lynn"},
    "GAS-000178": {"name": "Rocksavage"},
    "GAS-000185": {"name": "Sutton Bridge"},
    "GAS-000197": {"name": "Seabank"},
    "GAS-000222": {"name": "Coryton"},
    "GAS-000249": {"name": "VPI Immingham"},
    "GAS-000250": {"name": "Spalding", "capacity": 1249},
    "GAS-000376": {"name": "Langage"},
    "GAS-000377": {"name": "Severn Power"},
    "GAS-000502": {"name": "West Burton B"},
    "HNF-000005": {"name": "Tummel Bridge", "easting": 276354, "northing": 759013},
    "HNF-000023": {"capacity": 76.701},
    "HNF-000033": {"easting": 246410, "northing": 756860},
    "HNF-000045": {"easting": 277270, "northing": 759290},
    "HNF-000085": {"name": "Cwm Rheidol", "capacity": 41, "easting": 269780, "northing": 279590, "source": "rheidol"},
    "HNF-000090": {"name": "Dinas (Rheidol)", "easting": 274692, "northing": 283466, "source": "rheidol"},
    "HNF-000105": {"easting": 249845, "northing": 820010},
    "HNF-000225": {"name": "Dolgarrog", "capacity": 31.98},
    "NUC-000127": {"easting": 340011, "northing": 459710, "source": "heysham"},
    "NUC-000131": {"easting": 340141, "northing": 459466, "source": "heysham"},
    "SOL-001648": {"name": "Alfreton Solar Farm"},
    "SOL-001662": {"name": "Driffield Solar Farm"},
}


@dataclass(frozen=True)
class Site:
    id: str
    name: str
    fuel: str
    country: str
    easting: float
    northing: float
    capacity: float
    source: str
    bm_unit_prefix: str | None = None

    def map_record(self):
        lon, lat = TO_WGS84.transform(self.easting, self.northing)
        record = {
            "id": self.id,
            "name": self.name,
            "fuel": self.fuel,
            "country": self.country,
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "capacity": round(self.capacity, 3),
            "source": self.source,
        }
        if self.bm_unit_prefix:
            record["bmUnitPrefix"] = self.bm_unit_prefix
        return record


def clean(text):
    return " ".join((text or "").split())


def number(value):
    try:
        return float(str(value).replace(",", ""))
    except ValueError:
        return math.nan


def os_grid_reference(value):
    compact = re.sub(r"\s", "", value or "")
    match = re.fullmatch(r"([A-HJ-Z])([A-HJ-Z])((?:[0-9]{2}){1,5})", compact)
    if not match:
        return None
    square_a, square_b = (ord(letter) - ord("A") - (letter > "I") for letter in match.group(1, 2))
    digits = match[3]
    half = len(digits) // 2
    easting = ((square_a - 2) % 5 * 5 + square_b % 5) * 100_000
    northing = (19 - square_a // 5 * 5 - square_b // 5) * 100_000
    return easting + int(digits[:half].ljust(5, "0")), northing + int(digits[half:].ljust(5, "0"))


def read_repd(path):
    with (ROOT / "scripts/stations.offshore.csv").open(newline="", encoding="utf-8") as file:
        offshore_grid = {
            row["repd_id"]: (int(row["easting"]), int(row["northing"]))
            for row in csv.DictReader(file)
        }
    with path.open(encoding="cp1252", newline="") as file:
        rows = list(csv.DictReader(file))
    phase_ids = {ref for _, members in REPD_PHASES.values() for ref in members}
    phase_capacity = {
        row["Ref ID"]: number(row["Installed Capacity (MWelec)"])
        for row in rows
        if row["Ref ID"] in phase_ids and row["Development Status"] == "Operational"
    }
    if set(phase_capacity) != phase_ids:
        raise ValueError("An aggregated REPD phase is missing or lacks operational status")
    for row in rows:
        ref = row["Ref ID"]
        country = clean(row["Country"])
        fuel = REPD_FUELS.get(row["Technology Type"])
        confirmed = REPD_OPERATION_CONFIRMED.get(ref, {})
        if (
            ref in REPD_EXCLUDE
            or ref in phase_ids
            or country not in COUNTRIES
            or fuel is None
            or (fuel == "hydro" and ref not in REPD_HYDRO_SUPPLEMENTS)
            or (row["Development Status"] != "Operational" and not confirmed)
        ):
            continue
        xy = offshore_grid.get(ref, (number(row["X-coordinate"]), number(row["Y-coordinate"])))
        site = Site(
            f"repd-{ref}",
            clean(row["Site Name"]),
            fuel,
            country,
            *xy,
            number(row["Installed Capacity (MWelec)"]),
            "repd",
        )
        if ref in REPD_PHASES:
            name, members = REPD_PHASES[ref]
            capacity = site.capacity + sum(phase_capacity[member] for member in members)
            site = replace(site, name=name, capacity=capacity)
        yield replace(site, **REPD_EDITS.get(ref, {}), **confirmed)


def read_dukes(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        rows = workbook["5.11 Full list"].iter_rows(min_row=6, values_only=True)
        headers = next(rows)
        for values in rows:
            row = dict(zip(headers, values))
            country = clean(row["Country"])
            code = row["DESNZ site code"]
            if country not in COUNTRIES or code in DUKES_EXCLUDE:
                continue
            fuel = {"Natural Gas": "gas", "Nuclear": "nuclear", "Hydro": "hydro"}.get(row["Primary Fuel"])
            if code in DUKES_BIOMASS:
                fuel = "biomass"
            if code in DUKES_SOLAR:
                fuel = "solar"
            if fuel is None:
                continue
            if not code:
                raise ValueError(f"Missing DUKES site code for {row['Site Name']}")
            name = clean(row["Site Name"])
            if fuel == "hydro":
                name = re.sub(r"\s+Power Station(?:\s*[-–].*)?$", "", name)
            xy = number(row["X-Coordinate"]), number(row["Y-Coordinate"])
            # The alphanumeric references identify the powerhouse for many
            # hydro plants whose numeric columns point to a different asset.
            if fuel == "hydro":
                xy = os_grid_reference(row["OS Reference"]) or xy
            site = Site(
                f"dukes-{code.lower()}",
                name,
                fuel,
                country,
                *xy,
                number(row["InstalledCapacity (MW)"]),
                "dukes",
            )
            yield replace(site, **DUKES_EDITS.get(code, {}))
    finally:
        workbook.close()


def build(repd, dukes):
    sites = [
        *read_repd(repd),
        *read_dukes(dukes),
        # Drax confirmed commercial operation after the DUKES survey cutoff.
        # The grid point is within the generating compound on Drax's works plan.
        Site("hirwaun", "Hirwaun", "gas", "Wales", 293480, 206300, 299, "hirwaun"),
    ]
    limits = {
        "wind": 700,
        "offshore": 2000,
        "solar": 1200,
        "hydro": 250,
        "storage": 1900,
        "biomass": 2700,
        "gas": 2500,
        "nuclear": 1600,
    }
    records = []
    rejected = Counter()
    seen_ids = set()
    seen_sites = set()
    for site in sites:
        minimum = 100 if site.fuel == "gas" else 5
        if not minimum <= site.capacity <= limits[site.fuel]:
            rejected["capacity"] += 1
            continue
        if not (
            site.name and 0 < site.easting < 850_000 and 0 < site.northing < 1_300_000
        ):
            rejected["missing or invalid grid reference"] += 1
            continue
        record = site.map_record()
        upper_lon = 4 if site.fuel == "offshore" else 2
        if not (49.8 <= record["lat"] <= 61 and -8.7 <= record["lon"] <= upper_lon):
            rejected["coordinates outside GB map"] += 1
            continue
        if site.id in seen_ids:
            raise ValueError(f"Duplicate station ID {site.id}")
        station_key = (site.name.casefold(), site.fuel, site.country, record["lat"], record["lon"])
        if station_key in seen_sites:
            rejected["identical site"] += 1
            continue
        records.append(record)
        seen_ids.add(site.id)
        seen_sites.add(station_key)
    return sorted(records, key=lambda r: r["id"]), rejected


def checked_input(key, supplied, temporary):
    url, expected_digest, filename = INPUTS[key]
    path = supplied or Path(temporary, filename)
    if supplied is None:
        urlretrieve(url, path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected_digest:
        raise ValueError(f"{key} does not match the pinned DESNZ release: {path}")
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repd", type=Path, help="Local copy of the pinned REPD CSV")
    parser.add_argument("--dukes", type=Path, help="Local copy of the pinned DUKES XLSX")
    parser.add_argument("--output", type=Path, default=ROOT / "public/data/stations.json")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="voltz-stations-") as directory:
        records, rejected = build(
            checked_input("repd", args.repd, directory),
            checked_input("dukes", args.dukes, directory),
        )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    # Keep one station per line and replace the completed file atomically.
    lines = [json.dumps(record, ensure_ascii=False, separators=(",", ":")) for record in records]
    with tempfile.TemporaryDirectory(prefix=".stations-", dir=args.output.parent) as directory:
        staged = Path(directory, args.output.name)
        staged.write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8", newline="\n")
        staged.replace(args.output)
    print(f"{len(records)} stations: {dict(sorted(Counter(r['fuel'] for r in records).items()))}")
    print(f"Excluded after source and status filters: {dict(rejected)}")


if __name__ == "__main__":
    main()
