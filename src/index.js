/**
 * dsh-web-search-insights — plugin entry.
 *
 * Three outputs from one package:
 *
 * 1. JSONL audit log: every settled `web_search` call becomes one line with
 *    the search keywords plus the returned URLs and titles; every successful
 *    `web_fetch` call logs its URL and HTTP outcome (body content excluded).
 * 2. Session statistics: the `webSearchInsights` projection folds durable
 *    session events into per-turn citation/source counters for the client.
 * 3. UI: the answer-tail citation entry, the right-sidebar search panel, and
 *    the plugin page's configuration card (browser half in `lib/client.js`).
 *
 * Hook: the tool registry's `tools/result` emit, which receives the settled
 * execution and its canonical value:
 *
 *   web_search: { sources: [{ url, title?, snippet?, publishedAt? }], truncated }
 *   web_fetch:  { url, statusCode, body: { kind, content }, truncated }
 *
 * Logging is fail-safe: I/O and projection errors are logged through
 * `ctx.logger` and can never change the result the model sees.
 *
 * @module dsh-web-search-insights
 */
import { Config, snapshotConfig } from './config.js'
import { installLogBrowserRoute } from './log-browser.js'
import { installQuickSearchRoute } from './quick-search.js'
import { installStatsRoute } from './stats.js'
import { webSearchInsightsDefinition } from './projection.js'
import { buildRecord, buildTurnSummary } from './record.js'
import { JsonlWriter } from './writer.js'

export { Config }
export { webSearchInsightsDefinition } from './projection.js'
export { buildRecord, buildTurnSummary, normalizeQueries } from './record.js'
export { JsonlWriter } from './writer.js'
export { installLogBrowserRoute, LOG_BROWSER_PATH } from './log-browser.js'
export { installQuickSearchRoute, QUICK_SEARCH_PATH } from './quick-search.js'
export { installStatsRoute, STATS_PATH, aggregateLogs, listLogFiles } from './stats.js'

/** Cordis plugin name; also the default loader row id. */
export const name = 'web-search-insights'

/**
 * The tools whose result shape this plugin knows how to log. Kept fixed: a
 * configurable allowlist would silently accept tools that never produce a
 * record.
 */
const OBSERVED_TOOLS = new Set(['web_search', 'web_fetch'])

/** Timing and turn maps prune entries older than this, even without a result. */
const TIMING_TTL_MS = 10 * 60 * 1000

/** Hard cap on each in-memory timing/turn map. */
const TIMING_MAX_ENTRIES = 2_000

/** Delay between turn-summary attempts while the projection handle starts. */
const SUMMARY_RETRY_MS = 50

/** Maximum retries for a turn summary waiting on the projection handle. */
const SUMMARY_MAX_RETRIES = 5

/**
 * Drop expired timing entries and enforce the hard cap.
 * @param {Map<string, number>} map - call id to timestamp/turn.
 * @param {number} now - current epoch milliseconds.
 * @returns {void}
 */
function pruneTimingMap(map, now) {
  for (const [key, at] of map) {
    if (now - at > TIMING_TTL_MS) map.delete(key)
  }
  while (map.size > TIMING_MAX_ENTRIES) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}

/**
 * Install the `tools/result` observer.
 *
 * @param {any} ctx - Cordis plugin context.
 * @param {unknown} [config] - loaded plugin config.
 * @returns {() => Promise<void>} async disposer that drains pending appends.
 */
export function apply(ctx, config) {
  if (ctx === undefined || ctx === null || typeof ctx.on !== 'function') {
    throw new TypeError('web-search-insights: requires a Cordis context')
  }
  // Everything the plugin owns is re-read from this snapshot; settings writes
  // replace volatile config values in place and emit `loader/volatile-update`.
  let options = snapshotConfig(config)
  let writer = new JsonlWriter(options.file, ctx.logger, options)
  /** @type {any} */
  let projection
  /** Retained projection handle, used to read per-turn citations for summaries. */
  /** @type {any} */
  let projectionHandle

  // Feed the client-side statistics panel. `ctx.inject` keeps the JSONL log
  // working in profiles that do not compose the projection service, and the
  // fiber is disposed/recreated when the settings page toggles `enabled`.
  const syncProjection = () => {
    if (options.enabled && projection === undefined && typeof ctx.inject === 'function') {
      projection = ctx.inject(['sessionProjections'], (/** @type {any} */ scope) => {
        const registration = scope.sessionProjections.register(webSearchInsightsDefinition)
        Promise.resolve(registration)
          .then((/** @type {any} */ handle) => {
            if (options.enabled) {
              projectionHandle = handle
              flushSummaryQueue()
            }
          })
          .catch((/** @type {any} */ error) => {
            ctx.logger?.warn?.(
              `[web-search-insights] projection handle failed: ${error instanceof Error ? error.message : String(error)}`,
            )
          })
      })
      return
    }
    if (!options.enabled && projection !== undefined) {
      const previous = projection
      projection = undefined
      projectionHandle = undefined
      void previous.dispose()
    }
  }
  syncProjection()

  /** Start times for observed calls, measured at pre-execute. @type {Map<string, number>} */
  const startedAt = new Map()
  /** Dispatch start times for observed calls, measured at execute. @type {Map<string, number>} */
  const executingAt = new Map()
  /** Turn numbers learned from committed session events. @type {Map<string, number>} */
  const turnByCall = new Map()
  /** Insertion timestamps for turnByCall, used only for TTL cleanup. @type {Map<string, number>} */
  const turnByCallAt = new Map()
  /** Latest turn per session, for tool calls whose event omits it. @type {Map<string, number>} */
  const currentTurn = new Map()
  /** Turn summaries already queued, to keep duplicate turn/end events idempotent. */
  const summaryKeys = new Set()
  /** Summaries that failed their retry window and will be retried when the handle is ready. */
  /** @type {Array<{ session: any, sessionId: string, turn: number }>} */
  const summaryQueue = []
  /** Pending retry timers for turn summaries, cleared by the disposer. */
  const summaryTimers = new Set()
  /** Set by the disposer so queued retries stop scheduling work. */
  let disposed = false

  ctx.on('tools/pre-execute', (/** @type {any} */ exec, /** @type {any} */ next) => {
    try {
      if (options.enabled && exec !== null && typeof exec === 'object' && typeof exec.callId === 'string') {
        if (OBSERVED_TOOLS.has(exec.name)) {
          const now = Date.now()
          startedAt.set(exec.callId, now)
          pruneTimingMap(startedAt, now)
        }
      }
    } catch {
      /* timing must never affect dispatch */
    }
    return typeof next === 'function' ? next() : undefined
  })

  ctx.on('tools/execute', (/** @type {any} */ exec, /** @type {any} */ next) => {
    try {
      if (options.enabled && exec !== null && typeof exec === 'object' && typeof exec.callId === 'string') {
        if (OBSERVED_TOOLS.has(exec.name)) {
          const now = Date.now()
          executingAt.set(exec.callId, now)
          pruneTimingMap(executingAt, now)
        }
      }
    } catch {
      /* timing must never affect dispatch */
    }
    return typeof next === 'function' ? next() : undefined
  })

  // Session events give the log a turn number without changing the durable
  // projection: tool/call is committed before the tool executes, so the map is
  // ready by the time tools/result runs.
  ctx.on('session/event', (/** @type {any} */ session, /** @type {any} */ event) => {
    try {
      if (event === null || typeof event !== 'object' || event.data === null || typeof event.data !== 'object') {
        return
      }
      const sessionId = typeof session?.id === 'string' ? session.id : ''
      if (event.type === 'turn/start' && typeof event.data.turn === 'number') {
        if (sessionId !== '') {
          currentTurn.set(sessionId, event.data.turn)
          if (currentTurn.size > 1000) {
            const oldest = currentTurn.keys().next().value
            if (oldest !== undefined) currentTurn.delete(oldest)
          }
        }
        return
      }
      if (event.type === 'turn/end' && typeof event.data.turn === 'number') {
        if (sessionId !== '') scheduleTurnSummary(session, sessionId, event.data.turn)
        if (sessionId !== '') currentTurn.delete(sessionId)
        flushSummaryQueue()
        const now = Date.now()
        pruneTimingMap(startedAt, now)
        pruneTimingMap(executingAt, now)
        return
      }
      if (event.type === 'tool/call' && typeof event.data.callId === 'string') {
        const turn =
          typeof event.data.turn === 'number'
            ? event.data.turn
            : sessionId !== ''
              ? currentTurn.get(sessionId)
              : undefined
        if (typeof turn === 'number') {
          const now = Date.now()
          turnByCall.set(event.data.callId, turn)
          turnByCallAt.set(event.data.callId, now)
          for (const [callId, at] of turnByCallAt) {
            if (now - at > TIMING_TTL_MS) {
              turnByCallAt.delete(callId)
              turnByCall.delete(callId)
            }
          }
          while (turnByCall.size > TIMING_MAX_ENTRIES) {
            const oldest = turnByCall.keys().next().value
            if (oldest === undefined) break
            turnByCall.delete(oldest)
            turnByCallAt.delete(oldest)
          }
        }
      }
    } catch {
      /* session metadata is an enhancement, never a logging dependency */
    }
  })

  // The view switch is enforced server-side: turning the quick-search view off
  // makes the route answer 404 instead of relying on the browser half to hide it.
  installQuickSearchRoute(ctx, {}, () => options.enabled && options.quickSearchView)
  installLogBrowserRoute(ctx, () => options.file, () => options.enabled)
  installStatsRoute(ctx, () => options.file, () => options.enabled, () => writer.stats())

  // The configuration page lives in the plugin manager. Suppress any future
  // auto-generated settings page for this entry so it never appears twice.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['settings'], (/** @type {any} */ settingsScope) => {
      settingsScope.effect(() => settingsScope.settings.configure({ auto: false }, ctx.fiber))
    })
  }

  ctx.on('loader/volatile-update', () => {
    options = snapshotConfig(config)
    writer.configure(options)
    syncProjection()
  })

  /** Point appends at the current `file`, draining the previous writer. */
  /** @type {JsonlWriter[]} */
  const retired = []
  /** @param {string} file @returns {JsonlWriter} */
  const writerFor = (file) => {
    if (writer.file === file) {
      writer.configure(options)
      return writer
    }
    const previous = writer
    writer = new JsonlWriter(file, ctx.logger, options)
    retired.push(previous)
    return writer
  }

  /**
   * Write a summary if the projection handle and turn state are ready.
   * @param {any} session
   * @param {string} sessionId
   * @param {number} turn
   * @returns {boolean} true when the summary was written or the turn has no web activity.
   */
  function writeSummaryIfReady(session, sessionId, turn) {
    if (!options.enabled || projectionHandle === undefined) return false
    try {
      const state = projectionHandle.stateOf(session)
      const turnState = state?.turns?.[String(turn)]
      if (turnState === undefined) return false
      const record = buildTurnSummary(sessionId, turn, turnState, state?.session)
      if (record !== undefined) writerFor(options.file).append(record)
      return true
    } catch {
      return false
    }
  }

  /** Retry summaries that exhausted their short retry window. */
  function flushSummaryQueue() {
    if (projectionHandle === undefined) return
    for (let index = summaryQueue.length - 1; index >= 0; index -= 1) {
      const item = summaryQueue[index]
      if (writeSummaryIfReady(item.session, item.sessionId, item.turn)) {
        summaryQueue.splice(index, 1)
      }
    }
  }

  /**
   * Queue one turn summary after the committed turn/end has been folded.
   *
   * @param {any} session
   * @param {string} sessionId
   * @param {number} turn
   * Reading the projection handle keeps the audit log and the panel on one
   * citation definition instead of duplicating the fold.
   */
  function scheduleTurnSummary(session, sessionId, turn) {
    if (!options.enabled) return
    const key = sessionId + ':' + turn
    if (summaryKeys.has(key)) return
    summaryKeys.add(key)
    if (summaryKeys.size > 5000) {
      const oldest = summaryKeys.values().next().value
      if (oldest !== undefined) summaryKeys.delete(oldest)
    }
    const enqueue = () => {
      if (disposed) return
      if (summaryQueue.some((item) => item.sessionId === sessionId && item.turn === turn)) return
      summaryQueue.push({ session, sessionId, turn })
      if (summaryQueue.length > 20) summaryQueue.shift()
    }
    /** @param {number} remaining */
    const attempt = (remaining) => {
      if (!options.enabled || disposed) return
      if (writeSummaryIfReady(session, sessionId, turn)) {
        flushSummaryQueue()
        return
      }
      if (remaining > 0) {
        const timer = setTimeout(() => {
          summaryTimers.delete(timer)
          attempt(remaining - 1)
        }, SUMMARY_RETRY_MS)
        summaryTimers.add(timer)
        return
      }
      enqueue()
      try {
        ctx.logger?.warn?.(`[web-search-insights] turn summary queued: ${sessionId}:${turn}`)
      } catch {
        /* logger is best-effort */
      }
    }
    queueMicrotask(() => attempt(SUMMARY_MAX_RETRIES))
  }

  ctx.on('tools/result', (/** @type {any} */ exec, /** @type {any} */ result) => {
    if (!options.enabled) return
    try {
      if (exec === null || typeof exec !== 'object') return
      if (!OBSERVED_TOOLS.has(exec.name)) return
      const callId = typeof exec.callId === 'string' ? exec.callId : ''
      const started = callId === '' ? undefined : startedAt.get(callId)
      const executeStarted = callId === '' ? undefined : executingAt.get(callId)
      const turn = callId === '' ? undefined : turnByCall.get(callId)
      const ended = Date.now()
      if (callId !== '') {
        startedAt.delete(callId)
        executingAt.delete(callId)
        turnByCall.delete(callId)
        turnByCallAt.delete(callId)
      }
      const timing = {
        ...(typeof started === 'number' ? { durationMs: Math.max(0, ended - started) } : {}),
        ...(typeof executeStarted === 'number'
          ? { executeMs: Math.max(0, ended - executeStarted) }
          : {}),
        ...(typeof started === 'number' && typeof executeStarted === 'number'
          ? { queueMs: Math.max(0, executeStarted - started) }
          : {}),
        ...(typeof turn === 'number' ? { turn } : {}),
      }
      const record = buildRecord(exec, result, options, timing)
      if (record === undefined) return
      writerFor(options.file).append(record)
    } catch (error) {
      try {
        ctx.logger?.warn?.(
          `[web-search-insights] observer failed: ${error instanceof Error ? error.message : String(error)}`,
        )
      } catch {
        /* logger is best-effort */
      }
    }
  })

  return async () => {
    disposed = true
    for (const timer of summaryTimers) clearTimeout(timer)
    summaryTimers.clear()
    summaryQueue.length = 0
    if (projection !== undefined) {
      const previous = projection
      projection = undefined
      projectionHandle = undefined
      await previous.dispose()
    }
    // The live writer is synced so the last lines survive a clean shutdown;
    // retired writers have no active file of their own any more, a flush is enough.
    await Promise.all([...retired.map((item) => item.flush()), writer.drain()])
  }
}
