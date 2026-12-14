# Great Britain generating stations

[The station catalog](../public/data/stations.json) contains 1,490 mapped records. It uses the October 2026 REPD release and the May 2026 DUKES survey, with selected operator and regulator corrections checked on 13 December 2026.

| Fuel | England | Wales | Scotland | Total |
| --- | ---: | ---: | ---: | ---: |
| Onshore wind | 171 | 45 | 250 | 466 |
| Offshore wind | 33 | 3 | 11 | 47 |
| Solar | 742 | 78 | 11 | 831 |
| Hydro | 1 | 5 | 46 | 52 |
| Pumped hydro storage | 0 | 2 | 2 | 4 |
| Biomass | 34 | 3 | 11 | 48 |
| Natural gas | 32 | 4 | 1 | 37 |
| Nuclear | 4 | 0 | 1 | 5 |
| **Total** | **1,017** | **140** | **333** | **1,490** |

## Coverage and provenance

- The threshold is **5 MW** installed for renewables and **100 MW** for natural gas. The catalog includes all four operational pumped hydro plants and all five generating nuclear stations in the May 2026 survey. Storage means pumped hydro. Coverage excludes batteries, municipal waste incineration, separate biogas and landfill gas categories, small or unmapped sites, and Northern Ireland. The offshore country follows the source project designation.
- [DESNZ REPD, October 2026](https://www.gov.uk/government/publications/renewable-energy-planning-database-quarterly-extract) supplies most renewable records. The build uses installed electrical capacity and operational project rows, with specific evidence required for overrides. Confirmed permanent closures and replaced assets are omitted. Commissioning projects such as Dogger Bank A and B or Inch Cape are omitted until full operations are confirmed.
- [DESNZ DUKES 5.11, May 2026](https://www.gov.uk/government/statistics/electricity-chapter-5-digest-of-united-kingdom-energy-statistics-dukes) supplies gas, nuclear, most traditional hydro, and selected renewable additions or corrections. The build uses the workbook's `5.11 Full list` sheet. This covers major producers, so the data has gaps for private and embedded generation.
- `capacity` is the published installed electrical capacity in MW. Some solar sources publish panel DC nameplate while others use AC capacity. Sources also differ in how they report net, gross and export capacity for thermal plants. Site availability and output fluctuate independently of these values.
- Coordinates are representative map points. The build converts British National Grid eastings and northings to WGS 84 with PROJ using the OSGB36 Helmert transformation (EPSG operation 1314). It prefers a published alphanumeric grid reference for many hydro powerhouses where the numeric columns point to a different part of a scheme. Large sites can occupy several kilometres, and distinct nearby assets can share a published point.
- [The offshore location table](../scripts/stations.offshore.csv) links REPD IDs to seabed lease feature IDs. It stores points derived on 13 December 2026 from the [Crown Estate Wind Site Agreements](https://www.arcgis.com/home/item.html?id=22a1be6fb0c5416e9369f97743f387b1) and [Crown Estate Scotland offshore wind leases](https://crown-estate-scotland-spatial-hub-coregis.hub.arcgis.com/datasets/coregis::offshore-wind-crown-estate-scotland/about). Each point comes from a centroid within the selected lease polygon, or an interior point if the centroid falls outside. The build keeps the primary generation source key on the station record.
- REPD IDs and DUKES site codes are retained in the record IDs. The rebuild script lists explicit phase groupings and duplicate removals. Separate phases with distinct mapped sites can have individual records.
- `bmUnitPrefix` is optional and uses the `nationalGridBmUnit` prefix from the [Elexon BM unit reference](https://data.elexon.co.uk/bmrs/api/v1/reference/bmunits/all), checked for selected wind farms. An Elexon ID can differ from its National Grid ID. For example, Gwynt y Môr has National Grid IDs starting `GYMRO-` and Elexon IDs starting `T_GYMR-`.

### Selected corrections

| Site | Evidence used |
| --- | --- |
| Hirwaun | [Drax commissioning report](https://www.drax.com/uk/news/commissioning-of-first-ocgt-plant/) confirms 299 MW in commercial operation. The representative grid point follows the [Drax works plan](https://www.drax.com/uk/wp-content/uploads/sites/8/2019/11/HPL23revisedworksplansrevr.pdf#page=3). |
| Drax and Tees Renewable Energy Plant | [Drax](https://www.drax.com/uk/what-we-do/drax-power-station/) identifies four 645 MW biomass units, counted as one station. [AIP](https://aipmanagement.dk/investments/tees-renewable-energy-plant/) confirms that Tees entered commercial operation in 2024 at 299 MW installed despite a stale planning record. |
| Dinorwig and Scottish pumped hydro | [ENGIE](https://www.engie.co.uk/dinorwig-power-station-en/) gives 1,728 MW at Dinorwig. [Drax](https://www.drax.com/uk/what-we-do/cruachan-power-station/) and [Ofgem](https://www.ofgem.gov.uk/sites/default/files/2023-07/July%202023%20SSE%20Foyers%20TCLC%20-%20Final%20penalty%20notice.pdf#page=5) confirm Cruachan and Foyers. The Foyers point uses DUKES. |
| Heysham 1 and 2, Sizewell B, Torness and Hartlepool | [EDF's fleet update](https://www.edfenergy.com/media-centre/2025-fleet-update) confirms the generating stations. [EDF's site report](https://www.lancashire.gov.uk/media/918334/heysham-consequence-report.pdf#page=4) provides distinct OS references for Heysham 1 and 2. Capacities use DUKES. |
| Cwm Rheidol and Dinas | [Statkraft](https://www.statkraft.co.uk/about-statkraft-uk/where-we-operate/Locations/rheidol-hydropower-plant/) identifies the two 20.5 MW units at Cwm Rheidol and the separate Dinas station. [Coflein](https://coflein.gov.uk/en/sites/91572) locates the Cwm Rheidol visitor centre beside the generating site. |
| Tummel Bridge and Errochty | [SSE Renewables](https://www.sserenewables.com/hydro/tummel-valley) confirms the Tummel Bridge 40 MW repowering. The [Scottish Archaeological Research Framework](https://scarf.scot/regional/pkarf/post-medieval-and-modern/8-4-economy-and-industry/8-4-10-public-utilities/) cross-checks grid references for several Highlands hydro stations. |
| Cumberhead West, North Kyle and Kennoxhead | [Iberdrola](https://www.cnmv.es/webservices/verdocumento/ver?t=%7B8b0f228b-82f4-441d-b0f9-a92fc6535454%7D#page=25), [Brockwell Energy](https://www.brockwellenergy.com/news/north-kyle-wind-farm-now-fully-operational/) and [Perigus Energy](https://www.perigusenergy.co.uk/about-us/) confirm operation at 113, 220.5 and 62 MW respectively. |
| Crystal Rig IV and Hagshaw Hill | [Fred. Olsen Renewables](https://press.fredolsenrenewables.com/pressreleases/crystal-rig-iv-wind-farm-officially-opened-by-energy-minister-as-new-report-highlights-5-pounds-million-local-economic-impact-3464948) confirms Crystal Rig IV. [ScottishPower](https://www.scottishpower.com/w/scotland_s_first_commercial_windfarm_has_been_supercharged_to_deliver_more_clean_energy) confirms the Hagshaw Hill replacement. Its 79.8 MW value is from DUKES. The separate Hagshaw Hill extension remains operational. |
| Coal Clough and Wilsom Farm | DUKES lists the replacement Coal Clough station at 16 MW. [East Hampshire District Council](https://easthants.moderngov.co.uk/documents/s4841/EHDC%20Part%201%20Section%201%20Item%201%20Land%20North%20of%20Cakers%20Lane%20East%20Worldham.pdf#page=3) identifies a single Wilsom development under the planning reference shared by both REPD records. |
| North Tenement and Hillhead of Auquhirie | The [Welsh Government survey](https://www.gov.wales/sites/default/files/publications/2023-08/impact-solar-photovoltaic-sites-agricultural-soils-land-spep21-22-03-work-package-2b.pdf#page=10) identifies the built North Tenement park as Popehill Farm. The [DESNZ planning database (CSV)](https://assets.publishing.service.gov.uk/media/6af42ff0a4004bdbe54e54a5/REPD_Publication_Q3_2026.csv) records Hillhead of Auquhirie (3701, 6.9 MW) and St. Johns Hill (4031, 7.65 MW) as separate operating wind farms. |
| Hornsea 2 and Race Bank | [Ørsted](https://orsted.co.uk/insights/expert-take/what-does-it-take-to-build-the-worlds-largest-wind-farm) confirms 1,320 MW at Hornsea 2. Its [operating fleet list](https://orsted.co.uk/energy-solutions/offshore-wind/our-wind-farms) gives 573 MW for the consolidated Race Bank project. |
| Burwell, Porth Wen and Tye Lane | [EDF's Burwell site](https://www.edf-powersolutions.uk/our-sites/burwell/?category_name=plans) and [solar portfolio](https://www.edf-powersolutions.uk/our-sites/?project_types=solar&view=list) identify operational sites. Porth Wen's operational listing and panel nameplate use DUKES. |
| Markinch and Kent Renewable Energy Plant | [RWE](https://uk.rwe.com/locations/markinch-chp-biomass-plant/) gives 61 MW installed at Markinch. [Estover Energy](https://www.estoverenergy.co.uk/biomass-chp-plants-page) identifies the 27 MW electrical plant at Discovery Park. |
| Beatrice Demonstrator, Court Farm and Tansterne | The [Scottish Government](https://www.gov.scot/publications/draft-updated-sectoral-marine-plan-offshore-wind-energy-2025/pages/12/) identifies the Beatrice demonstrator as decommissioned. [Court Farm](https://courtfarmdorset.co.uk/water-wheel/) reports up to 11 kW electrical where REPD lists 10 MW. The [administrator's filing](https://find-and-update.company-information.service.gov.uk/company/10582155/filing-history/MzUzNTUyMDc4OGFkaXF6a2N4/document#page=8) records Tansterne as non-operational. |

## Attribution

Contains public sector information from DESNZ and Crown Estate Scotland licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

Contains data provided by The Crown Estate that is protected by copyright and database rights. Derived lease points for England and Wales are subject to the [Crown Estate Open Data Licence (GIS) v1.1](https://www.arcgis.com/home/item.html?id=22a1be6fb0c5416e9369f97743f387b1), including its restrictions on direct commercial gain from providing the data and on use in services similar to the Crown Estate open data portal.

Contains BMRS data © Elexon Limited copyright and database right 2026. See the [BMRS Open Data Licence](https://www.elexon.co.uk/bsc/data/balancing-mechanism-reporting-agent/copyright-licence-bmrs-data/). The [shared source registry](../shared/stations.ts) contains the text for in-app attribution.

## Rebuild

From the repository root, run:

```sh
uv run --no-project scripts/stations.py
node --test tests/stations.test.ts
```

The script uses Python with `openpyxl` and `pyproj` pinned in its inline metadata. It downloads the two pinned DESNZ releases into a temporary directory, verifies their SHA-256 digests and removes the downloads after use. Pass existing copies with `--repd /path/to/repd.csv --dukes /path/to/dukes.xlsx`. Use `--output /path/to/stations.json` for a separate result.

To refresh the offshore table, query each lease layer as GeoJSON in EPSG:4326. The endpoints are [Crown Estate](https://services2.arcgis.com/PZklK9Q45mfMFuZs/arcgis/rest/services/WindSite_EngWalNI_TheCrownEstate/FeatureServer/0) and [Crown Estate Scotland](https://services3.arcgis.com/nGV4jiurzcahJ9LV/arcgis/rest/services/Offshore_Wind_Crown_Estate_Scotland/FeatureServer/0). The object ID columns are `OBJECTID` and `OBJECTID_1` respectively. Match by lease name and status, union the named geometries for multiphase sites, take the centroid or interior representative point, and convert to EPSG:27700 rounded to whole metres. The checked-in points keep normal rebuilds independent of changing lease boundaries.
