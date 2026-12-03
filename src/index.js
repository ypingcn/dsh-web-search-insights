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
import { buildRecord } from './record.js'
import { JsonlWriter } from './writer.js'

export { Config }
export { webSearchInsightsDefinition } from './projection.js'
export { buildRecord, normalizeQueries } from './record.js'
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

  // Feed the client-side statistics panel. `ctx.inject` keeps the JSONL log
  // working in profiles that do not compose the projection service, and the
  // fiber is disposed/recreated when the settings page toggles `enabled`.
  const syncProjection = () => {
    if (options.enabled && projection === undefined && typeof ctx.inject === 'function') {
      projection = ctx.inject(['sessionProjections'], (/** @type {any} */ scope) => {
        scope.sessionProjections.register(webSearchInsightsDefinition)
      })
      return
    }
    if (!options.enabled && projection !== undefined) {
      const previous = projection
      projection = undefined
      void previous.dispose()
    }
  }
  syncProjection()

  /** Start times for observed calls, measured at pre-execute. @type {Map<string, number>} */
  const startedAt = new Map()
  /** Turn numbers learned from committed session events. @type {Map<string, number>} */
  const turnByCall = new Map()
  /** Latest turn per session, for tool calls whose event omits it. @type {Map<string, number>} */
  const currentTurn = new Map()

  ctx.on('tools/pre-execute', (/** @type {any} */ exec, /** @type {any} */ next) => {
    try {
      if (options.enabled && exec !== null && typeof exec === 'object' && typeof exec.callId === 'string') {
        if (OBSERVED_TOOLS.has(exec.name)) {
          startedAt.set(exec.callId, Date.now())
          if (startedAt.size > 1000) {
            const oldest = startedAt.keys().next().value
            if (oldest !== undefined) startedAt.delete(oldest)
          }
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
      if (event.type === 'tool/call' && typeof event.data.callId === 'string') {
        const turn =
          typeof event.data.turn === 'number'
            ? event.data.turn
            : sessionId !== ''
              ? currentTurn.get(sessionId)
              : undefined
        if (typeof turn === 'number') {
          turnByCall.set(event.data.callId, turn)
          if (turnByCall.size > 1000) {
            const oldest = turnByCall.keys().next().value
            if (oldest !== undefined) turnByCall.delete(oldest)
          }
        }
      }
    } catch {
      /* session metadata is an enhancement, never a logging dependency */
    }
  })

  installQuickSearchRoute(ctx, {}, () => options.enabled)
  installLogBrowserRoute(ctx, () => options.file, () => options.enabled)
  installStatsRoute(ctx, () => options.file, () => options.enabled)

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

  ctx.on('tools/result', (/** @type {any} */ exec, /** @type {any} */ result) => {
    if (!options.enabled) return
    try {
      if (exec === null || typeof exec !== 'object') return
      if (!OBSERVED_TOOLS.has(exec.name)) return
      const callId = typeof exec.callId === 'string' ? exec.callId : ''
      const started = callId === '' ? undefined : startedAt.get(callId)
      const turn = callId === '' ? undefined : turnByCall.get(callId)
      if (callId !== '') {
        startedAt.delete(callId)
        turnByCall.delete(callId)
      }
      const timing = {
        ...(typeof started === 'number' ? { durationMs: Math.max(0, Date.now() - started) } : {}),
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
    if (projection !== undefined) {
      const previous = projection
      projection = undefined
      await previous.dispose()
    }
    await Promise.all([...retired.map((item) => item.flush()), writer.flush()])
  }
}
