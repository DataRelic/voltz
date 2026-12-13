#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""Extract Ofgem's electricity-only Direct Debit allowances from the published models."""
from hashlib import sha256
from pathlib import Path
from statistics import mean
from urllib.request import urlopen
import json

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://www.ofgem.gov.uk/sites/default/files/2026-11/'
MODELS = {
    'default-tariff-cap-level.xlsx': '77987f19d73edc98c3f78620e0780e38c1e7d63fe507cdc6b3a20ad450f037c7',
    'annex-9-levelisation-allowance-methodology-and-levelised-cap-levels.xlsx':
        '5eebd70f2a37d802277014f90accf17b6fd0c35f4c0cea80f7b0045fccc1d766',
}
AREAS = {
    'North West': '_G', 'Northern': '_F', 'Yorkshire': '_M',
    'Northern Scotland': '_P', 'Southern': '_H', 'Southern Scotland': '_N',
    'N Wales and Mersey': '_D', 'London': '_C', 'South East': '_J', 'Eastern': '_A',
    'East Midlands': '_B', 'Midlands': '_E', 'Southern Western': '_L', 'South Wales': '_K',
}


def model(name):
    target = ROOT / '.cache' / 'ofgem' / name
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.is_file():
        with urlopen(BASE + name, timeout=30) as response:
            target.write_bytes(response.read())
    if sha256(target.read_bytes()).hexdigest() != MODELS[name]:
        raise ValueError(f'Check the source before updating {target.name}')
    return load_workbook(target, read_only=True, data_only=True)


def amount(cell):
    if cell in ('-', None):
        return 0
    return float(cell)


def main():
    before, level = [model(name) for name in MODELS]
    rows = list(before['ElecSingle_Other_Benchmark'].values)
    adjusted = list(level['2a Historical_Other'].values)
    rates = list(level['2d Nil levelisation allowance'].values)
    assert rows[6][2] == '2,500 kWh'
    periods = ['October 2026 - December 2026', 'January 2027 - March 2027']
    result = {}
    for j, period in enumerate(periods, 40):
        assert rows[11][j] == period == adjusted[8][j + 1] == rates[8][j + 1]
        areas = {}
        for i in range(14):
            record = adjusted[54 + i]
            region = record[5]
            assert rates[11 + i][5] == region
            idx = next(k for k in range(14, 224, 15) if rows[k][3] == region)
            group = rows[idx:idx + 15]
            assert all(row[3] == region for row in group)
            assert [row[2] for row in group[:-1]] == [
                'DF', 'CM', 'AA', 'PC', 'NC', 'OC', 'SMNCC', 'IC',
                'PAAC', 'PAP', 'CO', 'DRC', 'E', 'H',
            ]
            raw = [amount(row[j]) for row in group]
            adjustment = amount(rates[11 + i][j + 1])
            final = float(record[j + 1])
            costs = [
                raw[0] + raw[1], raw[4], sum(raw[5:12]), raw[3],
                raw[2] + raw[12] + raw[13] + adjustment,
            ]
            assert abs(sum(costs) - final) < .01
            assert abs(raw[14] + adjustment - final) < .01
            areas[AREAS[region]] = costs
        assert len(areas) == 14
        areas['GB'] = [mean(values) for values in zip(*areas.values())]
        for code, values in areas.items():
            result.setdefault(code, []).append([round(v, 5) for v in values])
    destination = ROOT / 'shared' / 'allowances.json'
    destination.write_text(json.dumps(result, indent=2) + '\n')
    print(f'Checked {len(AREAS)} regions and {len(periods)} quarters. Wrote {destination.name}.')


if __name__ == '__main__':
    main()
