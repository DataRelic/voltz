import { assessMonitoring, type CheckId, type MonitorCheck } from '../shared/monitor.ts'
import { MINUTE, type Snapshot } from '../shared/snapshot.ts'

function logTransition(entry: MonitorCheck, checkedAt: string, previous?: MonitorCheck) {
  const log =
    entry.status === 'critical'
      ? console.error
      : entry.status === 'warning'
        ? console.warn
        : console.info
  log(
    'Voltz monitoring',
    JSON.stringify({
      checkedAt,
      previous: previous?.status,
      ...entry,
    }),
  )
}

const signature = ({ issues }: MonitorCheck) =>
  issues
    .filter(({ severity }) => severity !== 'starting')
    .map(({ severity, code }) => `${severity}:${code}`)
    .join(',')

export function createMonitor(get: () => Snapshot, { now = Date.now, emit = logTransition } = {}) {
  const startedAt = now()
  let previous = new Map<CheckId, MonitorCheck>()
  const read = () => assessMonitoring(get(), { now: now(), startedAt })
  function sample() {
    const report = read()
    for (const entry of report.checks) {
      const prior = previous.get(entry.id)
      if (signature(entry) !== (prior ? signature(prior) : '')) emit(entry, report.checkedAt, prior)
    }
    previous = new Map(report.checks.map((entry) => [entry.id, entry]))
  }
  function start() {
    sample()
    const timer = setInterval(sample, MINUTE / 2)
    timer.unref()
    return () => clearInterval(timer)
  }
  return { read, sample, start }
}
