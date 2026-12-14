export type StationFuel =
  'wind' | 'offshore' | 'solar' | 'hydro' | 'storage' | 'biomass' | 'gas' | 'nuclear'

export const stationSources = {
  repd: {
    name: 'DESNZ REPD · October 2026',
    url: 'https://www.gov.uk/government/publications/renewable-energy-planning-database-quarterly-extract',
    downloadUrl:
      'https://assets.publishing.service.gov.uk/media/6af42ff0a4004bdbe54e54a5/REPD_Publication_Q3_2026.csv',
  },
  dukes: {
    name: 'DESNZ DUKES 5.11 · May 2026',
    url: 'https://www.gov.uk/government/statistics/electricity-chapter-5-digest-of-united-kingdom-energy-statistics-dukes',
    downloadUrl:
      'https://assets.publishing.service.gov.uk/media/6a6a365b0ddb7e4831c629f3/DUKES_5.11.xlsx',
  },
  drax: {
    name: 'Drax Power Station',
    url: 'https://www.drax.com/uk/what-we-do/drax-power-station/',
  },
  hirwaun: {
    name: 'Drax · Hirwaun commissioning',
    url: 'https://www.drax.com/uk/news/commissioning-of-first-ocgt-plant/',
  },
  teesrep: {
    name: 'AIP · Tees Renewable Energy Plant',
    url: 'https://aipmanagement.dk/investments/tees-renewable-energy-plant/',
  },
  cumberhead: {
    name: 'Iberdrola · Q3 2026 operational report',
    url: 'https://www.cnmv.es/webservices/verdocumento/ver?t=%7B8b0f228b-82f4-441d-b0f9-a92fc6535454%7D#page=25',
  },
  northkyle: {
    name: 'Brockwell Energy · North Kyle',
    url: 'https://www.brockwellenergy.com/news/north-kyle-wind-farm-now-fully-operational/',
  },
  kennoxhead: {
    name: 'Perigus Energy · Kennoxhead',
    url: 'https://www.perigusenergy.co.uk/about-us/',
  },
  crystalrig: {
    name: 'Fred. Olsen Renewables · Crystal Rig IV',
    url: 'https://press.fredolsenrenewables.com/pressreleases/crystal-rig-iv-wind-farm-officially-opened-by-energy-minister-as-new-report-highlights-5-pounds-million-local-economic-impact-3464948',
  },
  hagshaw: {
    name: 'ScottishPower · Hagshaw Hill repowering',
    url: 'https://www.scottishpower.com/w/scotland_s_first_commercial_windfarm_has_been_supercharged_to_deliver_more_clean_energy',
  },
  'edf-solar': {
    name: 'EDF power solutions · Solar portfolio',
    url: 'https://www.edf-powersolutions.uk/our-sites/?project_types=solar&view=list',
  },
  markinch: {
    name: 'RWE · Markinch Biomass CHP',
    url: 'https://uk.rwe.com/locations/markinch-chp-biomass-plant/',
  },
  kentrep: {
    name: 'Estover Energy · Biomass CHP plants',
    url: 'https://www.estoverenergy.co.uk/biomass-chp-plants-page',
  },
  dinorwig: {
    name: 'ENGIE · Dinorwig',
    url: 'https://www.engie.co.uk/dinorwig-power-station-en/',
  },
  heysham: {
    name: 'EDF · Heysham site references',
    url: 'https://www.lancashire.gov.uk/media/918334/heysham-consequence-report.pdf#page=4',
  },
  rheidol: {
    name: 'Statkraft · Rheidol hydropower',
    url: 'https://www.statkraft.co.uk/about-statkraft-uk/where-we-operate/Locations/rheidol-hydropower-plant/',
  },
} as const

export { stationSources as sources }

export const bmrsLicence =
  'https://www.elexon.co.uk/bsc/data/balancing-mechanism-reporting-agent/copyright-licence-bmrs-data/'
export const bmrsCredit = (year: number | string) =>
  'Contains BMRS data © Elexon Limited copyright and database right ' + year + '.'

export const stationAttributions = [
  {
    text: 'Contains public sector information from DESNZ and Crown Estate Scotland licensed under the Open Government Licence v3.0.',
    url: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
  },
  {
    text: 'Contains data provided by The Crown Estate that is protected by copyright and database rights.',
    url: 'https://www.arcgis.com/home/item.html?id=22a1be6fb0c5416e9369f97743f387b1',
  },
  {
    text: bmrsCredit(2026),
    url: bmrsLicence,
  },
] as const

export type Station = {
  id: string
  name: string
  fuel: StationFuel
  country: 'England' | 'Wales' | 'Scotland'
  lat: number
  lon: number
  /** Installed electrical generation capacity in MW. */
  capacity: number
  source: keyof typeof stationSources
  /** Prefix of the National Grid BM unit ID, including its trailing hyphen. */
  bmUnitPrefix?: string
}
