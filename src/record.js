/**
 * Project one settled tool execution into a JSONL record.
 *
 * This is the extension point for future fields (turn/step, provider request
 * id, per-query attribution, …): keep `buildRecord` pure and side-effect free.
 *
 * @module dsh-web-search-insights/record
 */
import { normalizeSources, normalizeUrl } from './url-utils.js'

/**
 * Keep only the string queries the model actually sent.
 *
 * @param {unknown} queries - raw `exec.arguments.queries`.
 * @returns {string[]} non-blank queries, in call order.
 */
export function normalizeQueries(queries) {
  if (!Array.isArray(queries)) return []
  return queries.filter((query) => typeof query === 'string' && query.trim() !== '')
}

/**
 * @typedef {object} BuildTiming
 * @property {number} [durationMs]
 * @property {number} [queueMs]
 * @property {number} [executeMs]
 * @property {number} [turn]
 */

/**
 * Copy the session/model metadata shared by every observed tool record.
 * @param {any} exec
 * @param {Record<string, any>} record
 */
function applyAgent(exec, record) {
  const agent = exec.agent
  if (agent !== null && typeof agent === 'object') {
    if (typeof agent.id === 'string' && agent.id !== '') record.sessionId = agent.id
    const provider = agent.options?.provider
    const model = agent.options?.model
    if (typeof provider === 'string' && provider !== '') record.provider = provider
    if (typeof model === 'string' && model !== '') record.model = model
    const cwd = agent.session?.meta?.cwd
    if (typeof cwd === 'string' && cwd !== '') record.cwd = cwd
  }
}

/**
 * Copy optional timing fields measured by the host observer.
 * @param {Record<string, any>} record
 * @param {BuildTiming | undefined} timing
 * @returns {void}
 */
function applyTiming(record, timing) {
  if (timing === undefined || timing === null) return
  /** @type {Array<[string, number | undefined]>} */
  const fields = [
    ['durationMs', timing.durationMs],
    ['queueMs', timing.queueMs],
    ['executeMs', timing.executeMs],
  ]
  for (const [field, value] of fields) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      record[field] = Math.round(value)
    }
  }
  if (typeof timing.turn === 'number' && Number.isInteger(timing.turn) && timing.turn > 0) {
    record.turn = timing.turn
  }
}

/**
 * Copy the canonical failure payload onto a record when failed calls are
 * configured to be logged. Returns false when this call should be skipped.
 *
 * @param {Record<string, any>} record - record under construction.
 * @param {any} result - settled canonical result.
 * @param {import('./config.js').NormalizedConfig} options - normalized config.
 * @returns {boolean} whether the record should be appended.
 */
function applyError(record, result, options) {
  if (!options.recordErrors) return false
  record.ok = false
  record.error = {
    message: String(result.error?.message ?? 'unknown error'),
    ...(typeof result.error?.info?.name === 'string' ? { name: result.error.info.name } : {}),
    ...(typeof result.error?.info?.code === 'string' ? { code: result.error.info.code } : {}),
  }
  return true
}

/**
 * One settled `web_fetch` call: the requested URL plus HTTP outcome. The body
 * itself never enters the log — only its kind and length, when present.
 *
 * @param {any} exec - settled execution.
 * @param {any} result - settled canonical result.
 * @param {import('./config.js').NormalizedConfig} options - normalized config.
 * @param {BuildTiming | undefined} timing - optional duration and turn.
 * @returns {Record<string, any> | undefined} record to append.
 */
function buildFetchRecord(exec, result, options, timing) {
  const url = typeof exec.arguments?.url === 'string' ? normalizeUrl(exec.arguments.url) : ''
  if (url === '') return undefined

  /** @type {Record<string, any>} */
  const record = {
    v: 1,
    ts: new Date().toISOString(),
    tool: exec.name,
    callId: exec.callId,
    rootCallId: exec.rootCallId,
    url,
  }
  applyAgent(exec, record)
  applyTiming(record, timing)

  if (result?.isError) {
    return applyError(record, result, options) ? record : undefined
  }

  const value = result?.value
  record.ok = true
  if (typeof value?.statusCode === 'number') record.statusCode = value.statusCode
  record.truncated = value?.truncated === true
  if (typeof value?.body?.kind === 'string' && value.body.kind !== '') record.bodyKind = value.body.kind
  if (typeof value?.body?.content === 'string') record.contentLength = value.body.content.length
  const finalUrl = typeof value?.url === 'string' ? normalizeUrl(value.url) : ''
  if (finalUrl !== '' && finalUrl !== url) record.finalUrl = finalUrl
  return record
}

/**
 * Read a non-negative integer from projection state.
 * @param {unknown} value
 * @returns {number}
 */
function countOf(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0
}

/**
 * Build one cross-session citation summary for a completed turn.
 *
 * The audit log deliberately never stores the answer text, so the projection
 * is the only place that knows how many URLs the final answer cited. This
 * summary records that outcome without duplicating the answer.
 *
 * @param {string} sessionId
 * @param {number} turn
 * @param {any} turnState - projection turn state.
 * @param {any} sessionTotals - projection session totals.
 * @returns {Record<string, any> | undefined} summary record or undefined when the turn had no web activity.
 */
export function buildTurnSummary(sessionId, turn, turnState, sessionTotals) {
  if (typeof sessionId !== 'string' || sessionId === '') return undefined
  if (!Number.isInteger(turn) || turn <= 0) return undefined
  if (turnState === null || typeof turnState !== 'object') return undefined
  const searches = countOf(turnState.searchCalls)
  const returned = countOf(turnState.returned)
  const cited = countOf(turnState.cited)
  const local = countOf(turnState.local)
  const fetches =
    typeof turnState.fetchCount === 'number'
      ? countOf(turnState.fetchCount)
      : Array.isArray(turnState.fetches)
        ? turnState.fetches.length
        : 0
  const fetchFailed = countOf(turnState.failedFetchCount)
  if (searches === 0 && returned === 0 && cited === 0 && fetches === 0 && fetchFailed === 0) {
    return undefined
  }
  /** @type {Record<string, any>} */
  const record = {
    v: 1,
    ts: new Date().toISOString(),
    tool: 'turn',
    kind: 'turn',
    sessionId,
    turn,
    searches,
    returned,
    cited,
    local,
    fetches,
    fetchFailed,
  }
  if (Array.isArray(turnState.sources)) {
    /** @type {string[]} */
    const sourceKeys = []
    /** @type {string[]} */
    const citedKeys = []
    for (const source of turnState.sources) {
      if (source === null || typeof source !== 'object' || typeof source.key !== 'string') continue
      if (source.key === '') continue
      if (sourceKeys.length < 200 && !sourceKeys.includes(source.key)) sourceKeys.push(source.key)
      if (source.cited === true && citedKeys.length < 200 && !citedKeys.includes(source.key)) {
        citedKeys.push(source.key)
      }
    }
    if (sourceKeys.length > 0) record.sourceKeys = sourceKeys
    if (citedKeys.length > 0) record.citedKeys = citedKeys
  }
  if (sessionTotals !== null && typeof sessionTotals === 'object') {
    if (typeof sessionTotals.cited === 'number') record.sessionCited = countOf(sessionTotals.cited)
    if (typeof sessionTotals.returned === 'number') record.sessionReturned = countOf(sessionTotals.returned)
  }
  return record
}

/**
 * @param {any} exec - settled execution: `name`, `callId`, `rootCallId`, `arguments`, `agent`.
 * @param {any} result - settled canonical result (`{ isError, value }`).
 * @param {import('./config.js').NormalizedConfig} options - normalized config.
 * @param {BuildTiming} [timing] - optional duration and turn measured by the host.
 * @returns {Record<string, any> | undefined} record to append, or `undefined` to skip.
 */
export function buildRecord(exec, result, options, timing) {
  if (exec?.name === 'web_fetch') return buildFetchRecord(exec, result, options, timing)
  if (exec?.name !== 'web_search') return undefined

  const queries = normalizeQueries(exec?.arguments?.queries)
  if (queries.length === 0) return undefined

  /** @type {Record<string, any>} */
  const record = {
    v: 1,
    ts: new Date().toISOString(),
    tool: exec.name,
    callId: exec.callId,
    rootCallId: exec.rootCallId,
    queries,
  }
  applyAgent(exec, record)
  applyTiming(record, timing)
  if (
    typeof exec.arguments?.maxResults === 'number' &&
    Number.isInteger(exec.arguments.maxResults) &&
    exec.arguments.maxResults > 0
  ) {
    record.maxResults = exec.arguments.maxResults
  }

  if (result?.isError) {
    return applyError(record, result, options) ? record : undefined
  }

  const value = result?.value
  // Same normalization as the projection, so a URL matches between the log
  // and the statistics panel; the log keeps only the compact field subset.
  const sources = normalizeSources(value?.sources).map((source) => ({
    url: source.url,
    ...(source.title !== '' ? { title: source.title } : {}),
    ...(source.publishedAt !== undefined ? { publishedAt: source.publishedAt } : {}),
  }))

  record.ok = true
  record.sourceCount = sources.length
  record.truncated = value?.truncated === true
  record.sources = sources
  return record
}
