/**
 * Host half of the log browser: one same-origin HTTP route that serves the
 * JSONL audit log with keyword filtering and pagination.
 *
 * The route uses the host connection service for authentication because the
 * log may contain search keywords. Two streaming passes count matches and then
 * retain only the requested page, including records from rotated log files.
 *
 * @module dsh-web-search-insights/log-browser
 */
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { getErrorCode, getRouteRejection } from './quick-search.js'
import { listLogFiles } from './stats.js'

/** Exact route path used by the browser half. */
export const LOG_BROWSER_PATH = '/api/dsh-web-search-insights/logs'

/** Default page size. */
const DEFAULT_LIMIT = 50
/** Hard cap on records returned in one response. */
const MAX_LIMIT = 500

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
 * Stream one JSONL file; returning false from `visit` stops the read early.
 * @param {string} file
 * @param {(record: Record<string, any>) => boolean | void} visit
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
      if (visit(record) === false) break
    }
  } finally {
    stream.destroy()
  }
}

/**
 * Count matching records, then retain only the requested newest-first page.
 * The log is append-only, so ordinal ranges avoid buffering the full history.
 *
 * @param {string} file - absolute active JSONL path.
 * @param {string} needle - lower-cased keyword (empty = no filter).
 * @param {number} offset - records to skip from the newest end.
 * @param {number} limit - records to return.
 * @returns {Promise<{ records: any[], total: number }>}
 */
async function readLogPage(file, needle, offset, limit) {
  const files = await listLogFiles(file)
  const matches = (/** @type {Record<string, any>} */ record) =>
    needle === '' || recordMatches(record, needle)
  let total = 0
  for (const current of files) {
    await scanLogFile(current, (record) => {
      if (matches(record)) total += 1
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
      if (!matches(record)) return
      if (index >= start) records.push(record)
      index += 1
      return index < end
    })
  }
  records.reverse()
  return { records, total }
}

/**
 * Whether a record contains the keyword. Matches against the user-facing
 * fields: search queries, fetched URL, source titles, and error messages.
 *
 * @param {any} record - one parsed JSONL record.
 * @param {string} needle - lower-cased keyword.
 * @returns {boolean}
 */
function recordMatches(record, needle) {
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
 */
function sendJson(response, status, payload) {
  if (isClosed(response)) return
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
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
  const needle = paramOf(request, 'q').trim().toLowerCase()
  const offset = readCount(paramOf(request, 'offset'), 0, Number.MAX_SAFE_INTEGER)
  const limit = readCount(paramOf(request, 'limit'), DEFAULT_LIMIT, MAX_LIMIT)
  try {
    const file = getFile()
    const { records, total } = await readLogPage(file, needle, offset, limit)
    sendJson(response, 200, { ok: true, value: { records, total, offset, limit, hasMore: offset + limit < total } })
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
