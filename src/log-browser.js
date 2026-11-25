/**
 * Host half of the log browser: one same-origin HTTP route that serves the
 * JSONL audit log with multi-dimensional filtering, pagination, and streaming
 * export.
 *
 * The route uses the host connection service for authentication because the
 * log may contain search keywords. Page reads make two streaming passes: one
 * counts matches, the other retains only the requested newest-first page.
 * Exports stream every match in chronological order so a large log never has
 * to fit in memory.
 *
 * @module dsh-web-search-insights/log-browser
 */
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { getErrorCode, getRouteRejection } from './quick-search.js'
import { dayFormatter, listLogFiles, resolveTimeZone } from './stats.js'
import { hostOfUrl } from './url-utils.js'

/** Exact route path used by the browser half. */
export const LOG_BROWSER_PATH = '/api/dsh-web-search-insights/logs'

/** Default page size. */
const DEFAULT_LIMIT = 50
/** Hard cap on records returned in one response. */
const MAX_LIMIT = 500

/** Tools accepted by the `tool` filter. */
const FILTER_TOOLS = new Set(['web_search', 'web_fetch'])
/** Outcomes accepted by the `status` filter. */
const FILTER_STATUSES = new Set(['ok', 'failed'])
/** Strict `YYYY-MM-DD` shape; calendar validity is checked separately. */
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * Read one query parameter, tolerating malformed percent encoding.
 * @param {import('node:http').IncomingMessage} request
 * @param {string} name
 * @returns {string}
 */
function paramOf(request, name) {
  try {
    const url = typeof request?.url === 'string' ? request.url : ''
    const index = url.indexOf('?')
    if (index < 0) return ''
    return new URLSearchParams(url.slice(index + 1)).get(name) ?? ''
  } catch {
    return ''
  }
}

/** @param {string} value @param {number} fallback @param {number} max @returns {number} */
function readCount(value, fallback, max) {
  if (value === '') return fallback
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed < 0) return fallback
  return Math.min(parsed, max)
}

/**
 * Validate one `YYYY-MM-DD` calendar day. Invalid values are ignored rather
 * than rejecting the whole request.
 *
 * @param {string} value
 * @returns {string}
 */
function readDay(value) {
  if (!DAY_PATTERN.test(value)) return ''
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return ''
  }
  return value
}

/**
 * Normalize a host filter. Accepts a bare host, a host with a port, or a full
 * URL the user pasted; `www.` is dropped to match the log's URL identity.
 *
 * @param {string} value
 * @returns {string}
 */
function normalizeHost(value) {
  const raw = value.trim().toLowerCase()
  if (raw === '') return ''
  const fromUrl = hostOfUrl(raw)
  if (fromUrl !== '') return fromUrl
  return raw
    .replace(/^https?:\/\//u, '')
    .replace(/^\.+/u, '')
    .replace(/^www\./u, '')
    .split('/')[0]
    .replace(/:\d+$/u, '')
}

/**
 * Build the normalized filter shared by page reads and exports.
 *
 * @param {import('node:http').IncomingMessage} request
 */
function buildFilter(request) {
  const q = paramOf(request, 'q').trim().toLowerCase()
  const rawTool = paramOf(request, 'tool').trim()
  const tool = FILTER_TOOLS.has(rawTool) ? rawTool : ''
  const rawStatus = paramOf(request, 'status').trim()
  const status = FILTER_STATUSES.has(rawStatus) ? rawStatus : ''
  let from = readDay(paramOf(request, 'from').trim())
  let to = readDay(paramOf(request, 'to').trim())
  // A reversed range is almost always a UI mistake; treating it as the same
  // closed range is friendlier than returning nothing.
  if (from !== '' && to !== '' && from > to) {
    const swap = from
    from = to
    to = swap
  }
  const host = normalizeHost(paramOf(request, 'host'))
  const timeZone = resolveTimeZone(paramOf(request, 'tz'))
  const dayOf = from !== '' || to !== '' ? dayFormatter(timeZone) : undefined
  return { q, tool, status, from, to, host, timeZone, dayOf }
}

/**
 * Public shape of the applied filters, echoed in page responses.
 * @param {ReturnType<typeof buildFilter>} filter
 */
function filterEcho(filter) {
  return {
    q: filter.q,
    tool: filter.tool,
    status: filter.status,
    from: filter.from,
    to: filter.to,
    host: filter.host,
    timeZone: filter.timeZone,
  }
}

/**
 * Stream one JSONL file; returning false from `visit` stops the read early.
 *
 * `visit` may return a promise; the next line is read only after it resolves
 * so an export can honour HTTP backpressure without buffering the log.
 *
 * @param {string} file
 * @param {(record: Record<string, any>) => boolean | void | Promise<boolean | void>} visit
 * @returns {Promise<boolean>} false when the visit stopped the read early.
 */
async function scanLogFile(file, visit) {
  const stream = createReadStream(file, { encoding: 'utf8' })
  try {
    const reader = createInterface({ input: stream, crlfDelay: Infinity })
    for await (const line of reader) {
      const trimmed = line.trim()
      if (trimmed === '') continue
      let record
      try {
        record = JSON.parse(trimmed)
      } catch {
        continue
      }
      if (record === null || typeof record !== 'object' || Array.isArray(record)) continue
      const outcome = visit(record)
      const result =
        outcome !== null && typeof outcome === 'object' && typeof outcome.then === 'function'
          ? await outcome
          : outcome
      if (result === false) return false
    }
    return true
  } finally {
    stream.destroy()
  }
}

/**
 * Count matching records, then retain only the requested newest-first page.
 * The log is append-only, so ordinal ranges avoid buffering the full history.
 *
 * @param {string} file - absolute active JSONL path.
 * @param {ReturnType<typeof buildFilter>} filter - normalized filters.
 * @param {number} offset - records to skip from the newest end.
 * @param {number} limit - records to return.
 * @returns {Promise<{ records: any[], total: number }>}
 */
async function readLogPage(file, filter, offset, limit) {
  const files = await listLogFiles(file)
  let total = 0
  for (const current of files) {
    await scanLogFile(current, (record) => {
      if (recordMatches(record, filter)) total += 1
    })
  }

  const end = Math.max(0, total - offset)
  const start = Math.max(0, end - limit)
  /** @type {Array<Record<string, any>>} */
  const records = []
  let index = 0
  for (const current of files) {
    if (index >= end) break
    await scanLogFile(current, (record) => {
      if (index >= end) return false
      if (!recordMatches(record, filter)) return
      if (index >= start) records.push(record)
      index += 1
      return index < end
    })
  }
  records.reverse()
  return { records, total }
}

/**
 * Whether a record passes every active filter.
 *
 * @param {any} record - one parsed JSONL record.
 * @param {ReturnType<typeof buildFilter>} filter - normalized filters.
 * @returns {boolean}
 */
function recordMatches(record, filter) {
  if (filter.tool !== '' && record.tool !== filter.tool) return false
  if (filter.status === 'ok' && record.ok === false) return false
  if (filter.status === 'failed' && record.ok !== false) return false
  if (filter.from !== '' || filter.to !== '') {
    if (filter.dayOf === undefined) return false
    const date = typeof record.ts === 'string' ? new Date(record.ts) : undefined
    if (date === undefined || Number.isNaN(date.getTime())) return false
    const day = filter.dayOf(date)
    if (filter.from !== '' && day < filter.from) return false
    if (filter.to !== '' && day > filter.to) return false
  }
  if (filter.host !== '' && !recordHostMatches(record, filter.host)) return false
  return filter.q === '' || recordMatchesKeyword(record, filter.q)
}

/**
 * Whether the record's fetched URL or any returned source belongs to the
 * requested host. A parent domain also matches its subdomains.
 *
 * @param {any} record
 * @param {string} filterHost - normalized host.
 * @returns {boolean}
 */
function recordHostMatches(record, filterHost) {
  /** @type {unknown[]} */
  const urls = []
  if (typeof record.url === 'string') urls.push(record.url)
  if (Array.isArray(record.sources)) {
    for (const source of record.sources) {
      if (source !== null && typeof source === 'object' && typeof source.url === 'string') {
        urls.push(source.url)
      }
    }
  }
  for (const url of urls) {
    const host = hostOfUrl(url)
    if (host === filterHost || host.endsWith(`.${filterHost}`)) return true
  }
  return false
}

/**
 * Whether a record contains the keyword. Matches against the user-facing
 * fields: search queries, fetched URL, source titles, and error messages.
 *
 * @param {any} record - one parsed JSONL record.
 * @param {string} needle - lower-cased keyword.
 * @returns {boolean}
 */
function recordMatchesKeyword(record, needle) {
  if (Array.isArray(record.queries)) {
    for (const query of record.queries) {
      if (typeof query === 'string' && query.toLowerCase().includes(needle)) return true
    }
  }
  if (typeof record.url === 'string' && record.url.toLowerCase().includes(needle)) return true
  if (typeof record.error?.message === 'string' && record.error.message.toLowerCase().includes(needle)) {
    return true
  }
  if (Array.isArray(record.sources)) {
    for (const source of record.sources) {
      if (source === null || typeof source !== 'object') continue
      if (typeof source.title === 'string' && source.title.toLowerCase().includes(needle)) return true
      if (typeof source.url === 'string' && source.url.toLowerCase().includes(needle)) return true
    }
  }
  return false
}

/** @param {import('node:http').ServerResponse | undefined} response @returns {boolean} */
function isClosed(response) {
  return response?.writableEnded === true || response?.destroyed === true
}

/**
 * @param {import('node:http').ServerResponse} response
 * @param {number} status
 * @param {unknown} payload
 * @param {Record<string, string>} [extraHeaders]
 */
function sendJson(response, status, payload, extraHeaders = {}) {
  if (isClosed(response)) return
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
    ...extraHeaders,
  })
  response.end(body)
}

/**
 * Answer one log-browser request.
 *
 * @param {() => string} getFile - returns the current active log path.
 * @param {any} connection - the host's connection service.
 * @param {() => boolean} isEnabled - live master-switch getter.
 * @param {any} request - incoming request.
 * @param {any} response - outgoing response.
 */
async function handleLogBrowser(getFile, connection, isEnabled, request, response) {
  if (isClosed(response)) return
  if (!isEnabled()) {
    sendJson(response, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'route is disabled' } })
    return
  }
  if (request.method !== 'GET') {
    response.writeHead(405, { allow: 'GET' })
    response.end()
    return
  }
  const rejection = getRouteRejection(connection, request)
  if (rejection !== undefined) {
    sendJson(response, rejection, {
      ok: false,
      error: {
        code: rejection === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
        message: rejection === 401 ? 'authentication is required' : 'request is forbidden',
      },
    })
    return
  }
  const filter = buildFilter(request)
  const offset = readCount(paramOf(request, 'offset'), 0, Number.MAX_SAFE_INTEGER)
  const limit = readCount(paramOf(request, 'limit'), DEFAULT_LIMIT, MAX_LIMIT)
  try {
    const file = getFile()
    const { records, total } = await readLogPage(file, filter, offset, limit)
    sendJson(response, 200, {
      ok: true,
      value: {
        records,
        total,
        offset,
        limit,
        hasMore: offset + limit < total,
        filters: filterEcho(filter),
      },
    })
  } catch (error) {
    sendJson(response, 200, {
      ok: false,
      error: {
        code: getErrorCode(error) ?? 'LOG_READ_ERROR',
        message: error instanceof Error ? error.message : String(error),
      },
    })
  }
}

/**
 * Install the log-browser route when this composition owns a web server.
 *
 * @param {any} ctx - host plugin context.
 * @param {() => string} getFile - returns the current active log path.
 * @param {() => boolean} [isEnabled] - live master-switch getter.
 */
export function installLogBrowserRoute(ctx, getFile, isEnabled = () => true) {
  if (typeof ctx?.inject !== 'function') return
  const getter = typeof getFile === 'function' ? getFile : () => ''
  ctx.inject(['webServer', 'connection'], (/** @type {any} */ scope) => {
    scope.effect(
      () =>
        scope.webServer.register({
          kind: 'exact',
          path: LOG_BROWSER_PATH,
          handler: (
            /** @type {import('node:http').IncomingMessage} */ request,
            /** @type {import('node:http').ServerResponse} */ response,
          ) => handleLogBrowser(getter, scope.connection, isEnabled, request, response),
        }),
      'web-search-insights: log browser route',
    )
  })
}
