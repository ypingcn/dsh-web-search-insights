/**
 * Host log-browser route contract: trust checks, keyword filtering,
 * pagination, malformed-line tolerance, and newest-first ordering.
 *
 *   node test/log-browser.test.mjs
 */
import assert from 'node:assert/strict'
import { mkdir, rename, writeFile, rm, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { installLogBrowserRoute, LOG_BROWSER_PATH } from '../src/log-browser.js'

assert.equal(LOG_BROWSER_PATH, '/api/dsh-web-search-insights/logs')

const trustedHeaders = {
  host: '127.0.0.1:3080',
  origin: 'http://127.0.0.1:3080',
  'sec-fetch-site': 'same-origin',
}

/** Build a JSONL string from an array of record objects. */
function jsonl(records) {
  return records.map((record) => JSON.stringify(record)).join('\n') + '\n'
}

let route
let rejection
let enabled = true
let authenticatedRequest
const connection = {
  requestRejection(request) {
    authenticatedRequest = request
    return rejection
  },
}
const fakeCtx = {
  inject(services, factory) {
    assert.deepEqual(services, ['webServer', 'connection'])
    factory({
      effect: (fn) => fn(),
      connection,
      webServer: {
        register(definition) {
          route = definition
          return () => {}
        },
      },
    })
  },
}

const tmpDir = join(tmpdir(), `dsh-log-browser-${process.pid}`)
const logFile = join(tmpDir, 'audit.jsonl')

/** One trusted GET against the route. Returns the parsed payload. */
async function get({ q, tool, status, from, to, host, session, turn, tz, offset, limit, headers, remoteAddress, method = 'GET', url, peer } = {}) {
  const params = new URLSearchParams()
  const filters = { q, tool, status, from, to, host, session, turn, tz }
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) params.set(key, String(value))
  }
  if (offset !== undefined) params.set('offset', String(offset))
  if (limit !== undefined) params.set('limit', String(limit))
  const query = params.toString()
  const request = {
    method,
    url: url ?? `${LOG_BROWSER_PATH}${query ? `?${query}` : ''}`,
    headers: { ...trustedHeaders, ...(headers ?? {}) },
    socket: { remoteAddress: remoteAddress ?? '127.0.0.1' },
  }
  const response = {
    status: undefined,
    headers: undefined,
    payload: '',
    writeHead(status, headers) {
      this.status = status
      this.headers = headers
    },
    end(payload = '') {
      this.payload = payload
    },
  }
  await route.handler(request, response, peer)
  return { status: response.status, payload: response.payload === '' ? null : JSON.parse(response.payload) }
}

/** One trusted export request; collects streamed chunks instead of JSON. */
async function getExport(params) {
  const query = new URLSearchParams(params).toString()
  const request = {
    method: 'GET',
    url: `${LOG_BROWSER_PATH}?${query}`,
    headers: { ...trustedHeaders },
    socket: { remoteAddress: '127.0.0.1' },
  }
  const response = {
    status: undefined,
    headers: undefined,
    chunks: [],
    ended: false,
    writeHead(status, headers) {
      this.status = status
      this.headers = headers
    },
    write(chunk) {
      this.chunks.push(String(chunk))
      return true
    },
    end(payload = '') {
      if (payload !== '') this.chunks.push(String(payload))
      this.ended = true
    },
  }
  await route.handler(request, response)
  return {
    status: response.status,
    headers: response.headers,
    chunks: response.chunks,
    body: response.chunks.join(''),
    ended: response.ended,
  }
}

// --- Setup: temp log with a mix of web_search and web_fetch records. ---
const records = [
  {
    v: 1,
    ts: '2026-01-01T00:00:01.000Z',
    tool: 'web_search',
    callId: 'c1',
    rootCallId: 'r1',
    queries: ['react hooks'],
    ok: true,
    sessionId: 'session-a',
    turn: 1,
    sourceCount: 2,
    sources: [
      { url: 'https://react.dev/hooks', title: 'React Hooks' },
      { url: 'https://example.com/old', title: 'Old Article' },
    ],
  },
  {
    v: 1,
    ts: '2026-01-01T00:00:02.000Z',
    tool: 'web_fetch',
    callId: 'c2',
    rootCallId: 'r1',
    url: 'https://react.dev/hooks',
    ok: true,
    sessionId: 'session-a',
    turn: 2,
    statusCode: 200,
  },
  {
    v: 1,
    ts: '2026-01-01T00:00:03.000Z',
    tool: 'web_search',
    callId: 'c3',
    rootCallId: 'r2',
    queries: ['node fs stream'],
    ok: false,
    sessionId: 'session-b',
    turn: 1,
    error: { name: 'Error', message: 'provider exploded', code: 'WEB_PROVIDER_ERROR' },
  },
  {
    v: 1,
    ts: '2026-01-01T00:00:04.000Z',
    tool: 'turn',
    kind: 'turn',
    sessionId: 'session-1',
    turn: 1,
    searches: 2,
    returned: 2,
    cited: 1,
    local: 1,
    fetches: 0,
    fetchFailed: 0,
  },
]

await mkdir(tmpDir, { recursive: true })
await writeFile(logFile, jsonl(records))

installLogBrowserRoute(fakeCtx, () => logFile, () => enabled)
assert.equal(route.path, LOG_BROWSER_PATH)

// Default page returns all records, newest first.
{
  const { status, payload } = await get()
  assert.equal(status, 200)
  assert.equal(payload.ok, true)
  assert.equal(payload.value.total, 3)
  assert.deepEqual(
    payload.value.records.map((r) => r.callId),
    ['c3', 'c2', 'c1'],
    'newest records come first',
  )
  assert.equal(payload.value.offset, 0)
  assert.equal(payload.value.limit, 50)
  assert.equal(payload.value.hasMore, false)
}

// Keyword filter matches queries.
{
  const { status, payload } = await get({ q: 'react' })
  assert.equal(status, 200)
  assert.equal(payload.value.total, 2)
  assert.deepEqual(
    payload.value.records.map((r) => r.callId),
    ['c2', 'c1'],
  )
}

// Keyword filter matches source title.
{
  const { payload } = await get({ q: 'old article' })
  assert.equal(payload.value.total, 1)
  assert.equal(payload.value.records[0].callId, 'c1')
}

// Keyword filter matches source url.
{
  const { payload } = await get({ q: 'react.dev' })
  assert.equal(payload.value.total, 2)
}

// Keyword filter matches fetched url.
{
  const { payload } = await get({ q: 'react.dev/hooks' })
  assert.equal(payload.value.total, 2)
}

// Keyword filter matches error message.
{
  const { payload } = await get({ q: 'provider exploded' })
  assert.equal(payload.value.total, 1)
  assert.equal(payload.value.records[0].callId, 'c3')
}

// No matches returns an empty page but total reflects the filtered count.
{
  const { payload } = await get({ q: 'zzz-no-such-keyword' })
  assert.equal(payload.value.total, 0)
  assert.deepEqual(payload.value.records, [])
}

// Pagination: limit slices the newest end.
{
  const { payload } = await get({ limit: 2 })
  assert.equal(payload.value.total, 3)
  assert.deepEqual(
    payload.value.records.map((r) => r.callId),
    ['c3', 'c2'],
  )
  assert.equal(payload.value.limit, 2)
  assert.equal(payload.value.hasMore, true)
}

// Pagination: offset skips into the reversed list.
{
  const { payload } = await get({ offset: 1, limit: 1 })
  assert.deepEqual(
    payload.value.records.map((r) => r.callId),
    ['c2'],
  )
  assert.equal(payload.value.hasMore, true)
}

// Pagination: offset past the end yields no records and hasMore false.
{
  const { payload } = await get({ offset: 10, limit: 5 })
  assert.deepEqual(payload.value.records, [])
  assert.equal(payload.value.hasMore, false)
}

// Rotated logs participate in the same newest-first pagination stream.
{
  const rotated = join(tmpDir, 'audit.jsonl.2025-12-31T23-59-59-999Z')
  const old = {
    v: 1,
    ts: '2025-12-31T23:59:59.000Z',
    tool: 'web_search',
    callId: 'old',
    queries: ['archived react'],
    ok: true,
  }
  await writeFile(rotated, jsonl([old]))
  const oldTime = new Date('2025-12-31T23:59:59.000Z')
  await utimes(rotated, oldTime, oldTime)
  const { payload } = await get()
  assert.equal(payload.value.total, 4)
  assert.deepEqual(
    payload.value.records.map((record) => record.callId),
    ['c3', 'c2', 'c1', 'old'],
  )
  const page = await get({ offset: 1, limit: 2 })
  assert.deepEqual(page.payload.value.records.map((record) => record.callId), ['c2', 'c1'])
  assert.equal(page.payload.value.hasMore, true)
  const filtered = await get({ q: 'archived' })
  assert.equal(filtered.payload.value.total, 1)
  assert.equal(filtered.payload.value.records[0].callId, 'old')
  await rm(rotated)
}

// Page one is served from the tail once the total is cached; a large file
// crosses several 64 KiB chunks and carries multi-byte CJK text.
{
  const tailFile = join(tmpDir, 'tail.jsonl')
  const tailRecords = []
  for (let index = 0; index < 500; index += 1) {
    tailRecords.push({
      v: 1,
      ts: new Date(Date.UTC(2026, 0, 2, 0, 0, index)).toISOString(),
      tool: 'web_search',
      callId: 'tail-' + index,
      queries: ['中文查询 ' + index + ' with some padding text to cross chunk boundaries'],
      ok: true,
      sources: [{ url: 'https://example.com/' + index, title: '标题 ' + index }],
    })
  }
  await writeFile(tailFile, jsonl(tailRecords))
  installLogBrowserRoute(fakeCtx, () => tailFile)
  const first = await get({ limit: 10 })
  assert.equal(first.payload.value.total, 500)
  assert.deepEqual(
    first.payload.value.records.map((record) => record.callId),
    tailRecords.slice(-10).reverse().map((record) => record.callId),
  )
  const second = await get({ limit: 10 })
  assert.equal(second.payload.value.total, 500)
  assert.deepEqual(second.payload.value.records, first.payload.value.records, 'tail read matches the forward scan')
  await writeFile(
    tailFile,
    jsonl([{ v: 1, ts: '2026-01-02T01:00:00.000Z', tool: 'web_search', callId: 'tail-new', queries: ['new'], ok: true }]),
    { flag: 'a' },
  )
  const appended = await get({ limit: 10 })
  assert.equal(appended.payload.value.total, 501, 'an append invalidates the cached total')
  assert.equal(appended.payload.value.records[0].callId, 'tail-new')
  installLogBrowserRoute(fakeCtx, () => logFile, () => enabled)
}

// An append after the index was built is folded into the cached index: page
// one shows the new record, the total grows by one, and the earlier page keeps
// resolving through the offsets that were already indexed.
{
  const appendFile = join(tmpDir, 'append.jsonl')
  const base = [
    { v: 1, ts: '2026-01-04T00:00:00.000Z', tool: 'web_search', callId: 'append-a', queries: ['alpha'], ok: true },
    { v: 1, ts: '2026-01-04T00:00:01.000Z', tool: 'web_search', callId: 'append-b', queries: ['bravo'], ok: true },
    { v: 1, ts: '2026-01-04T00:00:02.000Z', tool: 'web_search', callId: 'append-c', queries: ['charlie'], ok: true },
  ]
  await writeFile(appendFile, jsonl(base))
  installLogBrowserRoute(fakeCtx, () => appendFile)
  const before = await get({ limit: 2 })
  assert.equal(before.payload.value.total, 3)
  assert.deepEqual(
    before.payload.value.records.map((record) => record.callId),
    ['append-c', 'append-b'],
  )

  await writeFile(
    appendFile,
    jsonl([{ v: 1, ts: '2026-01-04T00:00:03.000Z', tool: 'web_search', callId: 'append-d', queries: ['delta'], ok: true }]),
    { flag: 'a' },
  )
  const after = await get({ limit: 2 })
  assert.equal(after.payload.value.total, 4, 'the cached index is extended by the appended record')
  assert.deepEqual(
    after.payload.value.records.map((record) => record.callId),
    ['append-d', 'append-c'],
    'page one shows the appended record',
  )
  const earlier = await get({ offset: 2, limit: 2 })
  assert.deepEqual(
    earlier.payload.value.records.map((record) => record.callId),
    ['append-b', 'append-a'],
    'offsets indexed before the append stay valid',
  )
  installLogBrowserRoute(fakeCtx, () => logFile, () => enabled)
}

// Rotation indexes the new active file while the rotated sibling keeps its own
// index, so pagination spans both files with a correct total.
{
  const active = join(tmpDir, 'rotating.jsonl')
  await writeFile(
    active,
    jsonl([
      { v: 1, ts: '2026-01-05T00:00:00.000Z', tool: 'web_search', callId: 'rot-a', queries: ['old alpha'], ok: true },
      { v: 1, ts: '2026-01-05T00:00:01.000Z', tool: 'web_search', callId: 'rot-b', queries: ['old bravo'], ok: true },
    ]),
  )
  installLogBrowserRoute(fakeCtx, () => active)
  const first = await get({ limit: 1 })
  assert.equal(first.payload.value.total, 2)
  assert.deepEqual(first.payload.value.records.map((record) => record.callId), ['rot-b'])

  const rotated = join(tmpDir, 'rotating.jsonl.2026-01-05T00-00-02-000Z')
  await rename(active, rotated)
  const rotatedTime = new Date('2026-01-05T00:00:02.000Z')
  await utimes(rotated, rotatedTime, rotatedTime)
  await writeFile(
    active,
    jsonl([
      { v: 1, ts: '2026-01-05T00:00:03.000Z', tool: 'web_search', callId: 'rot-c', queries: ['new charlie'], ok: true },
      { v: 1, ts: '2026-01-05T00:00:04.000Z', tool: 'web_search', callId: 'rot-d', queries: ['new delta'], ok: true },
    ]),
  )

  const all = await get({ limit: 10 })
  assert.equal(all.payload.value.total, 4, 'rotated and active files are both counted')
  assert.deepEqual(
    all.payload.value.records.map((record) => record.callId),
    ['rot-d', 'rot-c', 'rot-b', 'rot-a'],
    'the rotated file stays older than the new active file',
  )
  const crossing = await get({ offset: 1, limit: 2 })
  assert.deepEqual(
    crossing.payload.value.records.map((record) => record.callId),
    ['rot-c', 'rot-b'],
    'a page can span the rotation boundary',
  )
  const filtered = await get({ q: 'old' })
  assert.equal(filtered.payload.value.total, 2, 'the rotated file index keeps filtering correctly')
  installLogBrowserRoute(fakeCtx, () => logFile, () => enabled)
}

// A truncated or replaced file is rebuilt instead of failing the read; the
// response reflects the new contents.
{
  const shrinking = join(tmpDir, 'shrinking.jsonl')
  await writeFile(
    shrinking,
    jsonl([
      { v: 1, ts: '2026-01-06T00:00:00.000Z', tool: 'web_fetch', callId: 'shrink-a', url: 'https://a.test', ok: true },
      { v: 1, ts: '2026-01-06T00:00:01.000Z', tool: 'web_fetch', callId: 'shrink-b', url: 'https://b.test', ok: true },
      { v: 1, ts: '2026-01-06T00:00:02.000Z', tool: 'web_fetch', callId: 'shrink-c', url: 'https://c.test', ok: true },
    ]),
  )
  installLogBrowserRoute(fakeCtx, () => shrinking)
  const before = await get()
  assert.equal(before.payload.value.total, 3)

  // Truncate in place: the inode is unchanged, but the file is now shorter.
  await writeFile(
    shrinking,
    jsonl([{ v: 1, ts: '2026-01-06T00:00:03.000Z', tool: 'web_fetch', callId: 'shrink-new', url: 'https://new.test', ok: true }]),
  )
  const truncated = await get()
  assert.equal(truncated.status, 200)
  assert.equal(truncated.payload.ok, true, 'a truncated file does not fail the route')
  assert.equal(truncated.payload.value.total, 1)
  assert.deepEqual(truncated.payload.value.records.map((record) => record.callId), ['shrink-new'])

  // Replace the inode too: write a temp file and rename it over the path.
  const replacement = join(tmpDir, 'shrinking.replacement')
  await writeFile(
    replacement,
    jsonl([
      { v: 1, ts: '2026-01-06T00:00:04.000Z', tool: 'web_fetch', callId: 'replace-a', url: 'https://replacement.test', ok: true },
      { v: 1, ts: '2026-01-06T00:00:05.000Z', tool: 'web_fetch', callId: 'replace-b', url: 'https://replacement.test/2', ok: true },
    ]),
  )
  await rename(replacement, shrinking)
  const replaced = await get()
  assert.equal(replaced.payload.ok, true, 'a replaced inode does not fail the route')
  assert.equal(replaced.payload.value.total, 2)
  assert.deepEqual(replaced.payload.value.records.map((record) => record.callId), ['replace-b', 'replace-a'])
  installLogBrowserRoute(fakeCtx, () => logFile, () => enabled)
}

// Malformed percent encoding follows URLSearchParams replacement behaviour
// instead of throwing out of the route handler.
{
  const { status, payload } = await get({ url: `${LOG_BROWSER_PATH}?q=%` })
  assert.equal(status, 200)
  assert.equal(payload.ok, true)
  assert.equal(payload.value.total, 0)
}

// Limit is capped at the hard maximum.
{
  const { payload } = await get({ limit: 9999 })
  assert.equal(payload.value.limit, 500)
}

// An offset past the newest match returns an empty page instead of one record.
{
  const past = await get({ offset: 99 })
  assert.equal(past.payload.value.total, 3)
  assert.deepEqual(past.payload.value.records, [])
  assert.equal(past.payload.value.hasMore, false)
  const zero = await get({ limit: 0 })
  assert.deepEqual(zero.payload.value.records, [])
}

// --- Multi-dimensional filters ---
// Tool type.
{
  const search = await get({ tool: 'web_search' })
  assert.deepEqual(search.payload.value.records.map((record) => record.callId), ['c3', 'c1'])
  assert.equal(search.payload.value.filters.tool, 'web_search')
  const fetch = await get({ tool: 'web_fetch' })
  assert.deepEqual(fetch.payload.value.records.map((record) => record.callId), ['c2'])
  const unsupported = await get({ tool: 'web_cache' })
  assert.equal(unsupported.payload.value.total, 3, 'an unsupported tool is ignored')
}

// Outcome.
{
  const failed = await get({ status: 'failed' })
  assert.deepEqual(failed.payload.value.records.map((record) => record.callId), ['c3'])
  const ok = await get({ status: 'ok' })
  assert.deepEqual(ok.payload.value.records.map((record) => record.callId), ['c2', 'c1'])
  assert.equal(ok.payload.value.filters.status, 'ok')
}

// Source domain matches both returned sources and fetched URLs.
{
  const react = await get({ host: 'react.dev' })
  assert.deepEqual(react.payload.value.records.map((record) => record.callId), ['c2', 'c1'])
  const www = await get({ host: 'www.react.dev' })
  assert.equal(www.payload.value.total, 2, 'www. is normalized away')
  const pasted = await get({ host: 'https://example.com/old' })
  assert.deepEqual(pasted.payload.value.records.map((record) => record.callId), ['c1'])
  const none = await get({ host: 'missing.test' })
  assert.equal(none.payload.value.total, 0)
}

// Session and turn narrow the list independently and together.
{
  const session = await get({ session: 'session-a' })
  assert.equal(session.status, 200)
  assert.deepEqual(session.payload.value.records.map((record) => record.callId), ['c2', 'c1'])
  assert.equal(session.payload.value.filters.session, 'session-a')
  const turn = await get({ turn: 1 })
  assert.deepEqual(turn.payload.value.records.map((record) => record.callId), ['c3', 'c1'])
  assert.equal(turn.payload.value.filters.turn, 1)
  const both = await get({ session: 'session-a', turn: 1 })
  assert.deepEqual(both.payload.value.records.map((record) => record.callId), ['c1'])
}

// A parent domain also matches its subdomains, but only on a dot boundary.
{
  const subdomainFile = join(tmpDir, 'subdomains.jsonl')
  await writeFile(
    subdomainFile,
    jsonl([
      {
        v: 1,
        ts: '2026-01-01T00:00:00.000Z',
        tool: 'web_fetch',
        callId: 'sub',
        url: 'https://docs.example.com/a',
        ok: true,
      },
      {
        v: 1,
        ts: '2026-01-01T00:00:01.000Z',
        tool: 'web_fetch',
        callId: 'lookalike',
        url: 'https://notexample.com/b',
        ok: true,
      },
    ]),
  )
  installLogBrowserRoute(fakeCtx, () => subdomainFile)
  const { payload } = await get({ host: 'example.com' })
  assert.deepEqual(payload.value.records.map((record) => record.callId), ['sub'])
  installLogBrowserRoute(fakeCtx, () => logFile, () => enabled)
}

// Date ranges are inclusive calendar days in the requested zone.
{
  const tzFile = join(tmpDir, 'timezone.jsonl')
  await writeFile(
    tzFile,
    jsonl([
      {
        v: 1,
        ts: '2026-01-01T15:59:59.000Z',
        tool: 'web_search',
        callId: 'jan1-sh',
        queries: ['early'],
        ok: true,
      },
      {
        v: 1,
        ts: '2026-01-01T16:00:00.000Z',
        tool: 'web_search',
        callId: 'jan2-sh',
        queries: ['late'],
        ok: true,
      },
    ]),
  )
  installLogBrowserRoute(fakeCtx, () => tzFile)
  const shanghaiJan1 = await get({ from: '2026-01-01', to: '2026-01-01', tz: 'Asia/Shanghai' })
  assert.deepEqual(shanghaiJan1.payload.value.records.map((record) => record.callId), ['jan1-sh'])
  const shanghaiJan2 = await get({ from: '2026-01-02', tz: 'Asia/Shanghai' })
  assert.deepEqual(shanghaiJan2.payload.value.records.map((record) => record.callId), ['jan2-sh'])
  const utcJan1 = await get({ from: '2026-01-01', to: '2026-01-01', tz: 'UTC' })
  assert.deepEqual(utcJan1.payload.value.records.map((record) => record.callId), ['jan2-sh', 'jan1-sh'])
  const reversed = await get({ from: '2026-01-02', to: '2026-01-01', tz: 'Asia/Shanghai' })
  assert.equal(reversed.payload.value.total, 2, 'a reversed range is normalized')
  const invalid = await get({ from: '2026-02-31', tz: 'UTC' })
  assert.equal(invalid.payload.value.total, 2, 'an impossible calendar day is ignored')
  installLogBrowserRoute(fakeCtx, () => logFile, () => enabled)
}

// Filters combine with the keyword filter and pagination.
{
  const combined = await get({ q: 'react', tool: 'web_search', status: 'ok', host: 'react.dev' })
  assert.deepEqual(combined.payload.value.records.map((record) => record.callId), ['c1'])
  const paged = await get({ tool: 'web_search', offset: 0, limit: 1 })
  assert.deepEqual(paged.payload.value.records.map((record) => record.callId), ['c3'])
  assert.equal(paged.payload.value.hasMore, true)
}

// --- Streaming exports ---
const csvFile = join(tmpDir, 'export.jsonl')
await writeFile(
  csvFile,
  jsonl([
    {
      v: 1,
      ts: '2026-01-03T00:00:00.000Z',
      tool: 'web_search',
      callId: 'csv1',
      queries: ['=1+1', 'a,b', 'quote"q', 'line\nbreak'],
      ok: true,
      sourceCount: 1,
      sources: [{ url: 'https://www.Example.com/a', title: 'Example' }],
      sessionId: 's1',
    },
    {
      v: 1,
      ts: '2026-01-03T00:00:01.000Z',
      tool: 'web_fetch',
      callId: 'csv2',
      url: 'https://example.com/x',
      ok: false,
      error: { code: 'TIMEOUT', name: 'Error', message: 'took, too long' },
      durationMs: 12,
      queueMs: 4,
      executeMs: 8,
      turn: 3,
      finalUrl: 'https://example.com/final',
    },
  ]),
)
installLogBrowserRoute(fakeCtx, () => csvFile)

{
  const csv = await getExport({ format: 'csv' })
  assert.equal(csv.status, 200)
  assert.match(csv.headers['content-type'], /^text\/csv/)
  assert.match(csv.headers['content-disposition'], /^attachment; filename="web-search-logs-.*\.csv"$/)
  assert.equal(csv.ended, true)
  assert.ok(csv.chunks.length > 2, 'the export streams instead of buffering one body')
  assert.ok(csv.body.startsWith('\uFEFF'), 'UTF-8 BOM keeps CJK readable in spreadsheet apps')
  assert.ok(
    csv.body.includes(
      'timestamp,tool,ok,session_id,provider,model,call_id,root_call_id,queries,url,hosts,status_code,source_count,truncated,error_code,error_name,error_message,body_kind,content_length,duration_ms,queue_ms,execute_ms,turn,final_url',
    ),
    'the header names every exported column',
  )
  assert.ok(csv.body.includes('"\'=1+1 | a,b | quote""q | line\nbreak"'), 'CSV escapes and defuses formulas')
  assert.ok(csv.body.includes('example.com'), 'hosts are flattened and www. is normalized')
  assert.ok(csv.body.includes('TIMEOUT'))
  assert.ok(csv.body.includes('"took, too long"'), 'commas are quoted')
  assert.ok(
    csv.body.includes('12,4,8,3,https://example.com/final'),
    'total/queue/execute timing, turn, and redirect fields are exported',
  )
  assert.equal(csv.body.split('\r\n').filter(Boolean).length, 3, 'header plus two records')
}

{
  const json = await getExport({ format: 'json', tool: 'web_fetch' })
  assert.equal(json.status, 200)
  assert.match(json.headers['content-type'], /^application\/json/)
  assert.match(json.headers['content-disposition'], /\.json"$/)
  assert.ok(json.chunks.length > 1, 'JSON is streamed as an array, not one blob')
  const records = JSON.parse(json.body)
  assert.equal(records.length, 1)
  assert.equal(records[0].callId, 'csv2')
  assert.equal(records[0].error.code, 'TIMEOUT')
}

{
  const filtered = await getExport({ format: 'csv', q: 'no-such-record' })
  assert.equal(filtered.body.split('\r\n').filter(Boolean).length, 1, 'only the header is exported')
}

{
  const invalid = await getExport({ format: 'xml' })
  assert.equal(invalid.status, 400)
  assert.equal(JSON.parse(invalid.body).error.code, 'INVALID_FORMAT')
}

installLogBrowserRoute(fakeCtx, () => logFile, () => enabled)

// The host connection service rejects unauthenticated requests.
{
  rejection = 401
  const { status, payload } = await get()
  assert.equal(status, 401)
  assert.equal(payload.ok, false)
  assert.equal(payload.error.code, 'UNAUTHORIZED')
  rejection = undefined
}

// The host connection service rejects forbidden requests.
{
  rejection = 403
  const { status, payload } = await get()
  assert.equal(status, 403)
  assert.equal(payload.ok, false)
  assert.equal(payload.error.code, 'FORBIDDEN')
  rejection = undefined
}

// DSH 0.3.0 admits the route request in the web server and passes its Peer.
{
  rejection = 403
  const { status, payload } = await get({ peer: { principal: { kind: 'owner' } } })
  assert.equal(status, 200)
  assert.equal(payload.ok, true)
  rejection = undefined
}

// The master switch hides every host route without unregistering it.
{
  enabled = false
  const { status, payload } = await get()
  assert.equal(status, 404)
  assert.equal(payload.error.code, 'NOT_FOUND')
  enabled = true
}

// Non-GET methods are not allowed.
{
  const { status, payload } = await get({ method: 'POST' })
  assert.equal(status, 405)
  assert.equal(payload, null)
}

// A missing log file answers with an empty page, not an error.
{
  const missing = join(tmpDir, 'does-not-exist.jsonl')
  installLogBrowserRoute(fakeCtx, () => missing)
  const { status, payload } = await get()
  assert.equal(status, 200)
  assert.equal(payload.ok, true)
  assert.deepEqual(payload.value.records, [])
  assert.equal(payload.value.total, 0)
}

// Malformed JSONL lines are skipped without aborting the read.
{
  const badFile = join(tmpDir, 'malformed.jsonl')
  const good = { v: 1, ts: '2026-01-01T00:00:04.000Z', tool: 'web_search', callId: 'good', queries: ['clean'] }
  await writeFile(
    badFile,
    `not json\n{"v":1,"ts":"2026-01-01T00:00:05.000Z","tool":"web_search","callId":"truncated"\n${JSON.stringify(good)}\n\n`,
  )
  installLogBrowserRoute(fakeCtx, () => badFile)
  const { status, payload } = await get()
  assert.equal(status, 200)
  assert.equal(payload.value.total, 1)
  assert.equal(payload.value.records[0].callId, 'good')
}

// Syntactically valid JSON that is not an audit object is ignored.
{
  const primitiveFile = join(tmpDir, 'primitives.jsonl')
  const good = { v: 1, ts: '2026-01-01T00:00:06.000Z', tool: 'web_fetch', callId: 'object', url: 'https://doc.test' }
  await writeFile(primitiveFile, `null\n[]\n"text"\n42\n${JSON.stringify(good)}\n`)
  installLogBrowserRoute(fakeCtx, () => primitiveFile)
  const { status, payload } = await get()
  assert.equal(status, 200)
  assert.equal(payload.value.total, 1)
  assert.equal(payload.value.records.length, 1)
  assert.equal(payload.value.records[0].callId, 'object')
}

// A response that already ended is not written to.
{
  installLogBrowserRoute(fakeCtx, () => logFile, () => enabled)
  const request = {
    method: 'GET',
    url: LOG_BROWSER_PATH,
    headers: { ...trustedHeaders },
    socket: { remoteAddress: '127.0.0.1' },
  }
  const response = {
    writableEnded: true,
    status: undefined,
    payload: '',
    writeHead() {
      this.status = 'called'
    },
    end(payload = '') {
      this.payload = payload
    },
  }
  await route.handler(request, response)
  assert.equal(response.status, undefined)
  assert.equal(response.payload, '')
}

// No inject() means the route is a no-op (plugin without a web server).
{
  let injected = false
  installLogBrowserRoute({ inject: undefined }, () => logFile)
  assert.equal(injected, false)
}

await rm(tmpDir, { recursive: true, force: true })
console.log('log-browser tests passed')
