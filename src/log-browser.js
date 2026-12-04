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
import { open, readFile, stat } from 'node:fs/promises'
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

/** Bytes read per backward chunk when tailing the newest page. */
const TAIL_CHUNK_BYTES = 64 * 1024

/** Total-count cache lifetime for an unchanged file signature. */
const TOTAL_CACHE_TTL_MS = 30_000

/** Total-count cache entries kept before evicting the oldest. */
const TOTAL_CACHE_MAX_ENTRIES = 16

/** Match-index cache lifetime for an unchanged file signature. */
const INDEX_CACHE_TTL_MS = 60_000

/** Match-index entries kept before evicting the oldest. */
const INDEX_CACHE_MAX_ENTRIES = 8

/** Estimated byte budget for retained match indexes. */
const INDEX_MAX_BYTES = 16 * 1024 * 1024

/** Newest-first total counts keyed by filters and file signature. */
/** @type {Map<string, { at: number, total: number }>} */
const totalCache = new Map()

/**
 * Byte offsets of matching records, one flat triple per match. A compact
 * index makes every page a small read instead of a full log scan.
 * @typedef {object} LogIndex
 * @property {number} at
 * @property {number} bytes
 * @property {string[]} files
 * @property {number[]} fileIndexes
 * @property {number[]} starts
 * @property {number[]} lengths
 */

/** Match indexes keyed by filters and file signature. */
/** @type {Map<string, LogIndex>} */
const indexCache = new Map()

/** Estimated bytes retained by the match-index cache. */
let indexCacheBytes = 0

/** Tools accepted by the `tool` filter. */
const FILTER_TOOLS = new Set(['web_search', 'web_fetch'])
/** Outcomes accepted by the `status` filter. */
const FILTER_STATUSES = new Set(['ok', 'failed'])
/** Export formats accepted by the `format` parameter. */
const EXPORT_FORMATS = new Set(['csv', 'json'])
/** Strict `YYYY-MM-DD` shape; calendar validity is checked separately. */
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** Stable column order for CSV exports. */
const CSV_COLUMNS = [
  'timestamp',
  'tool',
  'ok',
  'session_id',
  'provider',
  'model',
  'call_id',
  'root_call_id',
  'queries',
  'url',
  'hosts',
  'status_code',
  'source_count',
  'truncated',
  'error_code',
  'error_name',
  'error_message',
  'body_kind',
  'content_length',
  'duration_ms',
  'queue_ms',
  'execute_ms',
  'turn',
  'final_url',
]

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
 * Stable identity for the filter fields that affect matching.
 * @param {ReturnType<typeof buildFilter>} filter
 * @returns {string}
 */
function filterKey(filter) {
  return [
    filter.q,
    filter.tool,
    filter.status,
    filter.from,
    filter.to,
    filter.host,
    filter.timeZone,
  ].join('\u0000')
}

/**
 * Signature of the current file set, used to validate the total-count cache.
 * @param {string[]} files
 * @returns {Promise<string>}
 */
async function fileSignature(files) {
  /** @type {string[]} */
  const parts = [String(files.length)]
  for (const file of files) {
    try {
      const info = await stat(file)
      parts.push(file + ':' + info.size + ':' + info.mtimeMs + ':' + (info.ino ?? 0))
    } catch {
      parts.push(file + ':missing')
    }
  }
  return parts.join('|')
}

/**
 * Parse one JSONL line into a record, ignoring malformed lines.
 * @param {string} line
 * @returns {Record<string, any> | undefined}
 */
function parseRecord(line) {
  const trimmed = line.trim()
  if (trimmed === '') return undefined
  try {
    const record = JSON.parse(trimmed)
    return record !== null && typeof record === 'object' && !Array.isArray(record) ? record : undefined
  } catch {
    return undefined
  }
}

/**
 * Read one file backwards, newest line first.
 *
 * Chunks are split on raw newline bytes so a multi-byte UTF-8 character split
 * across a chunk boundary is never decoded in isolation. A prefix that starts
 * mid-line is carried to the next (earlier) chunk.
 *
 * @param {string} file
 * @param {(record: Record<string, any>) => boolean | void} visit
 * @returns {Promise<boolean>} false when `visit` stopped the read.
 */
async function scanTailFile(file, visit) {
  let info
  try {
    info = await stat(file)
  } catch {
    return true
  }
  if (!info.isFile() || info.size === 0) return true

  let position = info.size
  let carry = Buffer.alloc(0)
  const handle = await open(file, 'r')
  try {
    while (position > 0) {
      const start = Math.max(0, position - TAIL_CHUNK_BYTES)
      const length = position - start
      const buffer = Buffer.allocUnsafe(length)
      let read = 0
      while (read < length) {
        const { bytesRead } = await handle.read(buffer, read, length - read, start + read)
        if (bytesRead === 0) break
        read += bytesRead
      }
      const combined =
        carry.length === 0
          ? buffer.subarray(0, read)
          : Buffer.concat([buffer.subarray(0, read), carry])
      const firstNewline = combined.indexOf(0x0a)
      let nextCarry
      let body
      if (firstNewline === -1) {
        nextCarry = combined
        body = Buffer.alloc(0)
      } else {
        nextCarry = combined.subarray(0, firstNewline)
        body = combined.subarray(firstNewline + 1)
      }
      // `body` ends with the line completed by the later chunk's carry.
      const lines = body.length === 0 ? [] : body.toString('utf8').split('\n')
      for (let index = lines.length - 1; index >= 0; index -= 1) {
        const record = parseRecord(lines[index])
        if (record !== undefined && visit(record) === false) return false
      }
      carry = nextCarry
      position = start
    }
    if (carry.length > 0) {
      const record = parseRecord(carry.toString('utf8'))
      if (record !== undefined) visit(record)
    }
    return true
  } finally {
    await handle.close()
  }
}

/**
 * Read the newest page by tailing files from the newest one.
 * Only used when a fresh total count is cached for the same signature.
 *
 * @param {string[]} files
 * @param {ReturnType<typeof buildFilter>} filter
 * @param {number} limit
 * @returns {Promise<Array<Record<string, any>>>}
 */
async function readNewestPage(files, filter, limit) {
  if (limit <= 0) return []
  /** @type {Array<Record<string, any>>} */
  const records = []
  for (let index = files.length - 1; index >= 0; index -= 1) {
    const completed = await scanTailFile(files[index], (record) => {
      if (!recordMatches(record, filter)) return true
      records.push(record)
      return records.length < limit
    })
    if (!completed) break
  }
  return records
}

/**
 * Build a byte-offset index for one filter and file signature.
 * Each file is read once; later pages seek directly to the matching lines.
 *
 * @param {string[]} files
 * @param {ReturnType<typeof buildFilter>} filter
 * @returns {Promise<LogIndex>}
 */
async function buildLogIndex(files, filter) {
  /** @type {number[]} */
  const fileIndexes = []
  /** @type {number[]} */
  const starts = []
  /** @type {number[]} */
  const lengths = []
  for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
    let buffer
    try {
      buffer = await readFile(files[fileIndex])
    } catch {
      continue
    }
    let start = 0
    while (start < buffer.length) {
      let end = buffer.indexOf(0x0a, start)
      if (end === -1) end = buffer.length
      if (end > start) {
        const record = parseRecord(buffer.subarray(start, end).toString('utf8'))
        if (record !== undefined && recordMatches(record, filter)) {
          fileIndexes.push(fileIndex)
          starts.push(start)
          lengths.push(end - start)
        }
      }
      start = end + 1
    }
  }
  return {
    at: Date.now(),
    bytes: 1024 + files.length * 512 + fileIndexes.length * 24,
    files: [...files],
    fileIndexes,
    starts,
    lengths,
  }
}

/** Remember an index and evict the oldest entry. @param {string} key @param {LogIndex} index */
function rememberIndex(key, index) {
  const previous = indexCache.get(key)
  if (previous !== undefined) indexCacheBytes -= previous.bytes
  indexCache.set(key, index)
  indexCacheBytes += index.bytes
  while (indexCache.size > INDEX_CACHE_MAX_ENTRIES || indexCacheBytes > INDEX_MAX_BYTES) {
    const oldest = indexCache.keys().next().value
    if (oldest === undefined) break
    const entry = indexCache.get(oldest)
    if (entry !== undefined) indexCacheBytes -= entry.bytes
    indexCache.delete(oldest)
  }
}

/**
 * Return a fresh match index or build one.
 * @param {string} key
 * @param {string[]} files
 * @param {ReturnType<typeof buildFilter>} filter
 * @returns {Promise<LogIndex>}
 */
async function getLogIndex(key, files, filter) {
  const cached = indexCache.get(key)
  if (cached !== undefined && Date.now() - cached.at < INDEX_CACHE_TTL_MS) return cached
  const index = await buildLogIndex(files, filter)
  rememberIndex(key, index)
  return index
}

/**
 * Read one newest-first page from the index. Only the files touched by this
 * page are read, and each is read once.
 *
 * @param {LogIndex} index
 * @param {number} offset
 * @param {number} limit
 * @returns {Promise<{ records: any[], total: number }>}
 */
async function readIndexPage(index, offset, limit) {
  const total = index.starts.length
  const end = Math.max(0, total - offset)
  const start = Math.max(0, end - limit)
  /** @type {Array<Record<string, any>>} */
  const records = []
  /** @type {Map<number, import('node:fs/promises').FileHandle>} */
  const handles = new Map()
  try {
    for (let position = end - 1; position >= start; position -= 1) {
      const fileIndex = index.fileIndexes[position]
      let handle = handles.get(fileIndex)
      if (handle === undefined) {
        try {
          handle = await open(index.files[fileIndex], 'r')
        } catch {
          continue
        }
        handles.set(fileIndex, handle)
      }
      const length = index.lengths[position]
      const buffer = Buffer.allocUnsafe(length)
      let read = 0
      while (read < length) {
        const { bytesRead } = await handle.read(
          buffer,
          read,
          length - read,
          index.starts[position] + read,
        )
        if (bytesRead === 0) break
        read += bytesRead
      }
      if (read !== length) continue
      const record = parseRecord(buffer.subarray(0, read).toString('utf8'))
      if (record !== undefined) records.push(record)
    }
  } finally {
    for (const handle of handles.values()) {
      try {
        await handle.close()
      } catch {
        /* a vanished file is not a page failure */
      }
    }
  }
  return { records, total }
}

/**
 * Remember a total count for an unchanged file signature.
 * @param {string} key
 * @param {number} total
 * @returns {void}
 */
function rememberTotal(key, total) {
  totalCache.set(key, { at: Date.now(), total })
  while (totalCache.size > TOTAL_CACHE_MAX_ENTRIES) {
    const oldest = totalCache.keys().next().value
    if (oldest !== undefined) totalCache.delete(oldest)
  }
}

/**
 * Read one newest-first page.
 *
 * The first request for a file signature does one forward pass. When that
 * count is still cached, page one is served by tailing the newest files
 * instead of reading the whole history again.
 *
 * @param {string} file - absolute active JSONL path.
 * @param {ReturnType<typeof buildFilter>} filter - normalized filters.
 * @param {number} offset - records to skip from the newest end.
 * @param {number} limit - records to return.
 * @returns {Promise<{ records: any[], total: number }>}
 */
async function readLogPage(file, filter, offset, limit) {
  const files = await listLogFiles(file)
  const signature = await fileSignature(files)
  const key = filterKey(filter) + '|' + signature
  const cached = totalCache.get(key)
  const fresh = cached !== undefined && Date.now() - cached.at < TOTAL_CACHE_TTL_MS

  if (offset === 0 && fresh) {
    try {
      const records = await readNewestPage(files, filter, limit)
      return { records, total: cached.total }
    } catch {
      // A rotation between the signature check and the tail read falls back
      // to the forward pass below.
    }
  }

  const index = await getLogIndex(key, files, filter)
  const result = await readIndexPage(index, offset, limit)
  rememberTotal(key, result.total)
  return result
}

/**
 * Whether a record passes every active filter.
 *
 * @param {any} record - one parsed JSONL record.
 * @param {ReturnType<typeof buildFilter>} filter - normalized filters.
 * @returns {boolean}
 */
function recordMatches(record, filter) {
  // Turn summaries are internal statistics rows, not audit-log entries.
  if (record.tool === 'turn') return false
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
  if (typeof record.finalUrl === 'string') urls.push(record.finalUrl)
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
  if (typeof record.finalUrl === 'string' && record.finalUrl.toLowerCase().includes(needle)) return true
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

/** @returns {string} filename-safe UTC stamp. */
function exportStamp() {
  return new Date().toISOString().replace(/[:.]/gu, '-')
}

/**
 * Start a streaming attachment. No `content-length` is sent because the record
 * count is discovered while scanning.
 *
 * @param {import('node:http').ServerResponse} response
 * @param {'csv' | 'json'} format
 */
function beginExport(response, format) {
  if (isClosed(response)) return
  response.writeHead(200, {
    'content-type':
      format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
    'content-disposition': `attachment; filename="web-search-logs-${exportStamp()}.${format}"`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
}

/**
 * Write one chunk and wait for `drain` when the socket applies backpressure.
 * Returns false when the client has gone away.
 *
 * @param {import('node:http').ServerResponse} response
 * @param {string} text
 * @returns {Promise<boolean>}
 */
async function writeChunk(response, text) {
  if (isClosed(response)) return false
  if (response.write(text) !== false) return true
  await new Promise((resolve) => {
    const done = () => {
      response.off?.('drain', done)
      response.off?.('close', done)
      resolve(undefined)
    }
    if (typeof response.once !== 'function') {
      resolve(undefined)
      return
    }
    response.once('drain', done)
    response.once('close', done)
  })
  return !isClosed(response)
}

/**
 * Quote one CSV cell and defuse spreadsheet formula injection.
 * @param {unknown} value
 * @returns {string}
 */
function csvCell(value) {
  if (value === undefined || value === null) return ''
  let text = String(value)
  if (/^[=+\-@\t\r]/u.test(text)) text = `'${text}`
  if (/[",\r\n]/u.test(text)) text = `"${text.replace(/"/gu, '""')}"`
  return text
}

/**
 * Flatten one record into the stable CSV column set. Nested source URLs are
 * reduced to unique hosts; use the JSON export for full fidelity.
 *
 * @param {Record<string, any>} record
 * @returns {string}
 */
function csvRow(record) {
  /** @type {Set<string>} */
  const hosts = new Set()
  if (typeof record.url === 'string') {
    const host = hostOfUrl(record.url)
    if (host !== '') hosts.add(host)
  }
  if (Array.isArray(record.sources)) {
    for (const source of record.sources) {
      if (source === null || typeof source !== 'object' || typeof source.url !== 'string') continue
      const host = hostOfUrl(source.url)
      if (host !== '') hosts.add(host)
    }
  }
  const queries = Array.isArray(record.queries)
    ? record.queries.filter((query) => typeof query === 'string').join(' | ')
    : ''
  const values = [
    record.ts,
    record.tool,
    record.ok === undefined ? '' : record.ok === false ? 'false' : 'true',
    record.sessionId,
    record.provider,
    record.model,
    record.callId,
    record.rootCallId,
    queries,
    record.url,
    [...hosts].join(' | '),
    Number.isFinite(record.statusCode) ? record.statusCode : '',
    Number.isFinite(record.sourceCount) ? record.sourceCount : '',
    record.truncated === true ? 'true' : record.truncated === false ? 'false' : '',
    record.error?.code,
    record.error?.name,
    record.error?.message,
    record.bodyKind,
    Number.isFinite(record.contentLength) ? record.contentLength : '',
    Number.isFinite(record.durationMs) ? record.durationMs : '',
    Number.isFinite(record.queueMs) ? record.queueMs : '',
    Number.isFinite(record.executeMs) ? record.executeMs : '',
    Number.isInteger(record.turn) ? record.turn : '',
    record.finalUrl,
  ]
  return values.map(csvCell).join(',')
}

/**
 * Stream all matching records oldest-first in the requested format.
 *
 * @param {import('node:http').ServerResponse} response
 * @param {string[]} files - log paths, oldest first.
 * @param {ReturnType<typeof buildFilter>} filter
 * @param {'csv' | 'json'} format
 * @returns {Promise<void>}
 */
async function streamExport(response, files, filter, format) {
  beginExport(response, format)
  if (format === 'csv') {
    // The BOM keeps Excel from decoding UTF-8 CJK text as the local codepage.
    if (!(await writeChunk(response, `\uFEFF${CSV_COLUMNS.join(',')}\r\n`))) return
  } else if (!(await writeChunk(response, '['))) {
    return
  }

  let first = true
  for (const file of files) {
    const completed = await scanLogFile(file, async (record) => {
      if (!recordMatches(record, filter)) return true
      const line =
        format === 'csv' ? `${csvRow(record)}\r\n` : `${first ? '' : ','}${JSON.stringify(record)}`
      if (format === 'json') first = false
      return writeChunk(response, line)
    })
    if (!completed) return
  }

  if (format === 'json') await writeChunk(response, ']\n')
  if (!isClosed(response)) response.end()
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
  const format = paramOf(request, 'format').trim()
  try {
    const file = getFile()
    if (format !== '') {
      if (!EXPORT_FORMATS.has(format)) {
        sendJson(response, 400, {
          ok: false,
          error: { code: 'INVALID_FORMAT', message: 'format must be csv or json' },
        })
        return
      }
      const files = await listLogFiles(file)
      await streamExport(response, files, filter, /** @type {'csv' | 'json'} */ (format))
      return
    }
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
    if (format !== '') {
      // Headers may already be on the wire; ending the response is the only
      // safe signal left, so the partial export stays obviously incomplete.
      if (!isClosed(response)) response.end()
      return
    }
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
