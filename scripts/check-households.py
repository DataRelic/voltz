#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""Compare the checked-in household figures with official source workbooks."""
from datetime import date
from hashlib import sha256
import json
import subprocess
from urllib.request import Request, urlopen

from openpyxl import load_workbook
from allowances import AREAS, MODELS, ROOT, model

# Year ending March. Pin each release so a revised workbook requires review.
ONS = {
    2024: '476a54e600c28cde22b778df48ce66d6b3906a5112b49bc4811ec46b47145f62',
    2025: 'af8d4a4464c0cc0a49195495a6e665667234379ac08293037a69e065d8931076',
}


def check_survey(survey):
    path = survey['source'].removeprefix('https://www.ons.gov.uk')
    for key in ('previous', 'latest'):
        data = survey[key]
        year = data['yearEnding']
        url = f'https://www.ons.gov.uk/file?uri={path}/fye{year}/workbook1detailedexpenditureandtrends.xlsx'
        target = ROOT / '.cache' / 'ons' / f'fye{year}.xlsx'
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.is_file():
            request = Request(url, headers={
                'User-Agent': 'Voltz/1.0 (household source verification, github.com/DataRelic/voltz)',
            })
            with urlopen(request, timeout=30) as response:
                target.write_bytes(response.read())
        if sha256(target.read_bytes()).hexdigest() != ONS[year]:
            raise ValueError(f'Check the source before updating {target.name}')
        book = load_workbook(target, read_only=True, data_only=True)
        rows = list(book['A1'].values)
        book.close()
        if rows[2][0] != f'UK, financial year ending {year}' or rows[5][6] != 'Average weekly':
            raise ValueError(f'Unexpected reporting period or measure in {target.name}')
        for code, fuel in [('4.4.1', 'electricity'), ('4.4.2', 'gas')]:
            values = [float(r[6]) for r in rows if r[1] == code and r[2] == fuel.title()]
            if values != [data[fuel]]:
                raise ValueError(f'Check {year} {fuel} in ONS table A1, column G')
        print(f'ONS {year} · {data["label"]} · both weekly means match')


def check_prices(caps):
    book = model(next(name for name in MODELS if name.startswith('annex-9')))
    rows = list(book['2a Historical_Other'].values)
    book.close()
    for cap in caps:
        start, end = [date.fromisoformat(cap[field]) for field in ('start', 'end')]
        period = f'{start:%B %Y} - {end:%B %Y}'
        column = rows[8].index(period)
        for fuel, first in [('electricity', 11), ('gas', 39)]:
            # Annual pounds before tax for a Direct Debit household using
            # zero units, then the benchmark in force in the relevant quarter.
            pairs = {}
            for row in range(first, first + 14):
                area = rows[row][5]
                if area != rows[row + 43][5]:
                    raise ValueError(f'Unexpected area order for {fuel} in Annex 9')
                pairs[AREAS[area]] = [round(rows[r][column], 2) for r in (row, row + 43)]
            if pairs != cap[fuel]['charges']:
                raise ValueError(f'Check {fuel} charges for {period} in Annex 9')
        print(f'Ofgem · {cap["label"]} · 14 regions, both fuels match')


if __name__ == '__main__':
    source = """
        import {priceCaps} from './shared/caps.ts'
        import {survey} from './shared/bills.ts'
        console.log(JSON.stringify({priceCaps,survey}))
    """
    tables = json.loads(subprocess.check_output(
        ['node', '--input-type=module', '--eval', source], cwd=ROOT, text=True,
    ))
    check_prices(tables['priceCaps'])
    check_survey(tables['survey'])
