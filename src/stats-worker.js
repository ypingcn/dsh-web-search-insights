/**
 * Cold-scan worker for the statistics route.
 *
 * The worker imports the same pure scanner as the host and returns the
 * unfiltered aggregate. Maps and Sets survive structured clone; the `dayOf`
 * function is reconstructed by the caller.
 *
 * @module dsh-web-search-insights/stats-worker
 */
import { parentPort, workerData } from 'node:worker_threads'
import { aggregateStatsCore, scanDeltaStatsCore } from './stats.js'

try {
  if (workerData?.mode === 'delta') {
    const results = []
    for (const job of workerData.jobs) {
      const scanned = await scanDeltaStatsCore(job.file, job.offset, workerData.options)
      if (scanned === undefined) throw new Error('delta scan failed')
      Reflect.deleteProperty(scanned.core, 'dayOf')
      results.push(scanned)
    }
    parentPort?.postMessage({ ok: true, results })
  } else {
    const { files, options } = workerData
    const core = await aggregateStatsCore(files, options)
    Reflect.deleteProperty(core, 'dayOf')
    parentPort?.postMessage({ ok: true, core })
  }
} catch (error) {
  parentPort?.postMessage({
    ok: false,
    error: error instanceof Error ? error.message : String(error),
  })
}
