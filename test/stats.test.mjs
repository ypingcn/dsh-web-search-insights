/**
 * Host statistics contract: day bucketing, timezone handling, rotated logs,
 * malformed-line tolerance, both keyword modes, and route safety.
 *
 *   node test/stats.test.mjs
 */
import assert from 'node:assert/strict'
import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  aggregateLogs,
  aggregateStatsCore,
  buildDayWindow,
  clampDays,
  installStatsRoute,
  listLogFiles,
  resolveTimeZone,
  scanDeltaStatsCore,
  splitTerms,
  STATS_DURATION_SAMPLES,
  STATS_DURATION_TOP,
  STATS_PATH,
} from '../src/stats.js'

assert.equal(STATS_PATH, '/api/dsh-web-search-insights/stats')

/** Build a JSONL string from an array of record objects. */
function jsonl(records) {
  return records.map((record) => JSON.stringify(record)).join('\n') + '\n'
}

/** One successful web_search record. */
function search(ts, queries, extra = {}) {
  return {
    v: 1,
    ts,
    tool: 'web_search',
    callId: `call-${ts}-${queries.join('-')}`,
    queries,
    ok: true,
    ...extra,
  }
}

const tmpDir = join(tmpdir(), `dsh-stats-${process.pid}`)
const logFile = join(tmpDir, 'web-search.jsonl')
const rotatedFile = join(tmpDir, 'web-search.jsonl.2026-01-02T00-00-00-000Z')
const unrelatedFile = join(tmpDir, 'other.jsonl')

// --- Setup: active log, a rotated sibling, and an unrelated file. ---
await mkdir(tmpDir, { recursive: true })
await writeFile(
  logFile,
  jsonl([
      search('2026-01-01T15:30:00.000Z', ['Alpha', 'alpha beta'], {
        sessionId: 's1',
        sourceCount: 3,
        durationMs: 100,
        executeMs: 80,
        sources: [
          { url: 'https://example.com/a', title: 'Example' },
          { url: 'https://docs.example.org/b', title: 'Docs' },
        ],
      }),
      search('2026-01-01T16:30:00.000Z', ['Alpha'], {
        sessionId: 's1',
        sourceCount: 2,
        durationMs: 5000,
        executeMs: 4000,
        truncated: true,
      }),
      {
        v: 1,
        ts: '2026-01-02T01:00:00.000Z',
        tool: 'web_search',
        callId: 'failed',
        queries: ['failed query'],
        ok: false,
        sessionId: 's2',
        error: { message: 'provider failed' },
      },
      {
        v: 1,
        ts: '2026-01-02T02:00:00.000Z',
        tool: 'web_fetch',
        callId: 'fetch',
        url: 'https://example.test/',
        ok: true,
        durationMs: 200,
        executeMs: 20,
      },
      'not json',
      '',
    ]),
    { mode: 0o600 },
)
await writeFile(
  rotatedFile,
  jsonl([search('2026-01-02T03:00:00.000Z', ['Rotated'], { sessionId: 's3', sourceCount: 1 })]),
)
await writeFile(unrelatedFile, jsonl([search('2026-01-02T04:00:00.000Z', ['unrelated'])]))

// The route uses the real clock, so its fixture must sit inside the current
// window; aggregation tests above pin `now` explicitly instead.
const routeFile = join(tmpDir, 'route.jsonl')
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString()
await writeFile(
  routeFile,
  jsonl([
    search(minutesAgo(120), ['Route A'], { sessionId: 'route-1', sourceCount: 2 }),
    search(minutesAgo(60), ['Route B'], { sessionId: 'route-2', sourceCount: 1 }),
    {
      v: 1,
      ts: minutesAgo(30),
      tool: 'web_search',
      callId: 'route-failed',
      queries: ['Route failed'],
      ok: false,
      sessionId: 'route-3',
      error: { message: 'provider failed' },
    },
  ]),
)

// --- Log discovery ---
{
  const files = await listLogFiles(logFile)
  assert.deepEqual(files.sort(), [logFile, rotatedFile].sort())
  assert.equal((await listLogFiles('')).length, 0)
  assert.equal((await listLogFiles(join(tmpDir, 'missing.jsonl'))).length, 0)
}

// --- Aggregation in Asia/Shanghai across the UTC day boundary ---
const now = Date.parse('2026-01-03T00:00:00Z')
const shanghai = await aggregateLogs([logFile, rotatedFile], {
  days: 7,
  timeZone: 'Asia/Shanghai',
  now,
})

assert.equal(shanghai.from, '2025-12-28')
assert.equal(shanghai.to, '2026-01-03')
assert.equal(shanghai.daily.length, 7)
assert.deepEqual(shanghai.totals, {
  calls: 4,
  queries: 4,
  sessions: 3,
  failedCalls: 1,
  sources: 6,
})
assert.equal(shanghai.coverage.files, 2)
assert.equal(shanghai.coverage.matchedRecords, 4)
assert.equal(shanghai.coverage.earliestDay, '2026-01-01')

const byDay = Object.fromEntries(shanghai.daily.map((entry) => [entry.day, entry]))
// 15:30Z is 23:30 in Shanghai; 16:30Z is 00:30 the next day.
assert.equal(byDay['2026-01-01'].calls, 1)
assert.equal(byDay['2026-01-01'].queries, 2)
assert.equal(byDay['2026-01-02'].calls, 3)
assert.equal(byDay['2026-01-02'].queries, 2)
assert.equal(byDay['2026-01-02'].failedCalls, 1)
assert.equal(byDay['2026-01-02'].sessions, 3)
// Days with no records are still present as zero rows.
assert.equal(byDay['2025-12-31'].calls, 0)

// --- The same instants bucket differently in UTC ---
const utc = await aggregateLogs([logFile], { days: 7, timeZone: 'UTC', now })
const utcByDay = Object.fromEntries(utc.daily.map((entry) => [entry.day, entry]))
assert.equal(utcByDay['2026-01-01'].calls, 2)
assert.equal(utcByDay['2026-01-01'].queries, 3)
assert.equal(utcByDay['2026-01-02'].calls, 1)
assert.equal(utc.daily.length, 7)

// --- Duplicate queries and fetches ---
assert.equal(shanghai.duplicates.queries.total, 4)
assert.equal(shanghai.duplicates.queries.redundant, 1)
assert.deepEqual(shanghai.duplicates.queries.items, [{ text: 'Alpha', count: 2 }])
assert.equal(shanghai.duplicates.fetches.total, 1)
assert.equal(shanghai.duplicates.fetches.redundant, 0)
assert.deepEqual(shanghai.duplicates.fetches.items, [])

// --- Explicit inclusive date range ---
const customRange = await aggregateLogs([logFile, rotatedFile], {
  from: '2026-01-02',
  to: '2026-01-02',
  timeZone: 'Asia/Shanghai',
  now,
})
assert.equal(customRange.from, '2026-01-02')
assert.equal(customRange.to, '2026-01-02')
assert.deepEqual(customRange.daily.map((entry) => entry.day), ['2026-01-02'])
assert.equal(customRange.totals.calls, 3)
assert.equal(customRange.totals.failedCalls, 1)
assert.equal(customRange.fetch.calls, 1)

// --- Keyword modes ---
assert.deepEqual(shanghai.keywords.queries.items, [
  { text: 'Alpha', count: 2 },
  { text: 'Rotated', count: 1 },
  { text: 'alpha beta', count: 1 },
])
assert.equal(shanghai.keywords.queries.total, 4)
assert.equal(shanghai.keywords.queries.distinct, 3)
assert.deepEqual(shanghai.keywords.terms.items, [
  { text: 'alpha', count: 3 },
  { text: 'beta', count: 1 },
  { text: 'rotated', count: 1 },
])
assert.equal(shanghai.keywords.terms.total, 5)

// --- Chinese terms are segmented into words instead of whole runs ---
assert.deepEqual(splitTerms('人工智能发展趋势 2026'), ['人工', '智能', '发展', '趋势', '2026'])
assert.deepEqual(splitTerms('DeepSeek Harness 插件开发'), ['deepseek', 'harness', '插件', '开发'])
assert.deepEqual(splitTerms('什么是自然语言处理'), ['自然', '语言', '处理'])

// --- Keyword search covers the full retained table, not only the global top N ---
{
  const filterFile = join(tmpDir, 'keyword-filter.jsonl')
  const filterRecords = []
  for (let index = 0; index < 60; index += 1) {
    const suffix = String(index).padStart(2, '0')
    filterRecords.push(
      search(`2026-01-02T00:${suffix}:00.000Z`, [`topic-${suffix}`], { sessionId: 'filter-session' }),
    )
  }
  filterRecords.push(
    search('2026-01-02T01:00:00.000Z', ['zz-target-keyword'], { sessionId: 'filter-session' }),
  )
  await writeFile(filterFile, jsonl(filterRecords))
  const unfiltered = await aggregateLogs([filterFile], { days: 7, timeZone: 'UTC', now })
  assert.equal(unfiltered.keywords.queries.items.length, 50)
  assert.equal(
    unfiltered.keywords.queries.items.some((item) => item.text === 'zz-target-keyword'),
    false,
    'the target sits outside the global top 50',
  )
  const filtered = await aggregateLogs([filterFile], {
    days: 7,
    timeZone: 'UTC',
    now,
    keywordFilter: 'ZZ-TARGET',
  })
  assert.equal(filtered.keywordFilter, 'zz-target')
  assert.deepEqual(filtered.keywords.queries.items, [{ text: 'zz-target-keyword', count: 1 }])
  assert.equal(filtered.keywords.queries.total, 1)
  assert.equal(filtered.keywords.queries.distinct, 1)
}

// --- Distinct-key cap folds extra keys into `overflow` occurrences ---
const capped = await aggregateLogs([logFile, rotatedFile], {
  days: 7,
  timeZone: 'Asia/Shanghai',
  now,
  maxKeywords: 1,
})
assert.equal(capped.keywords.queries.distinct, 1)
assert.equal(capped.keywords.queries.overflow, 2)
assert.equal(capped.keywords.queries.items.length, 1)

// --- Empty inputs ---
{
  const empty = await aggregateLogs([], { days: 3, timeZone: 'UTC', now })
  assert.equal(empty.daily.length, 3)
  assert.deepEqual(empty.totals, { calls: 0, queries: 0, sessions: 0, failedCalls: 0, sources: 0 })
  assert.equal(empty.coverage.earliestDay, undefined)
  assert.equal(empty.keywords.queries.total, 0)
  assert.equal(empty.keywords.terms.total, 0)
}

// --- The existing search totals never absorb fetch calls ---
assert.equal(shanghai.fetch.calls, 1, 'the fixture also contains one web_fetch record')
assert.equal(shanghai.fetch.failedCalls, 0)
assert.equal(shanghai.fetch.statuses.length, 1)
assert.equal(shanghai.fetch.statuses[0].status, 'unknown')
assert.equal(shanghai.totals.calls, 4, 'search calls stay search-only')

// --- Quality funnel: search -> returned sources -> fetch -> success ---
assert.deepEqual(shanghai.quality.funnel, {
  searches: 4,
  sources: 6,
  cited: 0,
  fetches: 1,
  fetchSucceeded: 1,
})
assert.equal(shanghai.quality.avgSourcesPerSearch, 1.5)
assert.equal(shanghai.quality.searchTruncatedCalls, 1)
assert.equal(shanghai.quality.searchTruncatedRate, 0.25)
assert.equal(shanghai.quality.fetchCoverage, 0.25)
assert.equal(shanghai.quality.fetchSuccessRate, 1)
assert.deepEqual(
  Object.fromEntries(shanghai.quality.sourceHosts.map((entry) => [entry.host, entry.count])),
  { 'example.com': 1, 'docs.example.org': 1 },
)
assert.equal(shanghai.quality.duration.samples, 3)
assert.equal(shanghai.quality.duration.avg, 1367)
assert.equal(shanghai.quality.duration.p50, 80)
assert.equal(shanghai.quality.duration.p95, 4000)
assert.equal(shanghai.quality.duration.slowCalls, 1)
assert.equal(shanghai.quality.duration.calls.length, 3)
assert.deepEqual(
  shanghai.quality.duration.calls.map((call) => call.ms),
  [4000, 80, 20],
  'duration calls are sorted slowest first',
)
assert.equal(shanghai.quality.duration.calls[0].tool, 'web_search')

// --- Turn summaries provide cross-session citation rates ---
{
  const turnFile = join(tmpDir, 'turns.jsonl')
  await writeFile(
    turnFile,
    jsonl([
      {
        v: 1,
        ts: '2026-01-02T04:00:00.000Z',
        tool: 'turn',
        kind: 'turn',
        sessionId: 'cite-session',
        turn: 1,
        searches: 1,
        returned: 2,
        cited: 1,
        sourceKeys: ['a', 'b'],
        citedKeys: ['a'],
        sessionCited: 1,
        sessionReturned: 2,
      },
      {
        v: 1,
        ts: '2026-01-02T04:05:00.000Z',
        tool: 'turn',
        kind: 'turn',
        sessionId: 'cite-session',
        turn: 2,
        searches: 2,
        returned: 3,
        cited: 3,
        sourceKeys: ['b', 'c', 'd'],
        citedKeys: ['a', 'b', 'c'],
        sessionCited: 3,
        sessionReturned: 5,
      },
      {
        v: 1,
        ts: '2026-01-02T04:10:00.000Z',
        tool: 'turn',
        kind: 'turn',
        sessionId: 'other-session',
        turn: 1,
        searches: 1,
        returned: 2,
        cited: 1,
        sourceKeys: ['e', 'f'],
        citedKeys: ['e'],
        sessionCited: 1,
        sessionReturned: 2,
      },
    ]),
  )
  const citation = await aggregateLogs([turnFile], { days: 7, timeZone: 'UTC', now })
  assert.equal(citation.quality.citation.turns, 3)
  assert.equal(citation.quality.citation.sessions, 2)
  assert.equal(citation.quality.citation.cited, 4, 'the latest turn of a session wins')
  assert.equal(citation.quality.citation.returned, 7)
  assert.ok(Math.abs(citation.quality.citation.rate - 4 / 7) < 1e-9)
  assert.equal(citation.quality.citation.window.cited, 4, 'citation keys are deduplicated across turns')
  assert.equal(citation.quality.citation.window.returned, 6, 'source keys are deduplicated across turns')
  assert.ok(Math.abs(citation.quality.citation.window.rate - 4 / 6) < 1e-9)
  assert.equal(citation.quality.funnel.cited, 4)
}

// --- web_fetch metrics: outcomes, statuses, hosts, and error codes ---
const fetchFile = join(tmpDir, 'fetch.jsonl')
await writeFile(
  fetchFile,
  jsonl([
    {
      v: 1,
      ts: '2026-01-01T15:00:00.000Z',
      tool: 'web_fetch',
      callId: 'fetch-1',
      url: 'https://www.Example.com/a',
      ok: true,
      statusCode: 200,
      sessionId: 'f1',
    },
    {
      v: 1,
      ts: '2026-01-01T16:00:00.000Z',
      tool: 'web_fetch',
      callId: 'fetch-2',
      url: 'https://docs.example.com/b',
      ok: true,
      statusCode: 404,
      truncated: true,
    },
    {
      v: 1,
      ts: '2026-01-02T01:00:00.000Z',
      tool: 'web_fetch',
      callId: 'fetch-3',
      url: 'https://other.test/c',
      ok: false,
      error: { code: 'TIMEOUT', message: 'timed out' },
    },
    {
      v: 1,
      ts: '2026-01-02T02:00:00.000Z',
      tool: 'web_fetch',
      callId: 'fetch-4',
      url: 'https://other.test/d',
      ok: false,
      error: { name: 'FetchError', message: 'socket closed' },
    },
    search('2026-01-02T03:00:00.000Z', ['still a search'], { sourceCount: 1 }),
    search('2025-12-31T12:00:00.000Z', ['earlier than any fetch'], { sourceCount: 0 }),
  ]),
)
const fetchStats = await aggregateLogs([fetchFile], {
  days: 7,
  timeZone: 'Asia/Shanghai',
  now,
})
assert.equal(fetchStats.fetch.calls, 4)
assert.equal(fetchStats.fetch.failedCalls, 2)
assert.equal(fetchStats.fetch.succeededCalls, 2)
assert.equal(fetchStats.fetch.failedRate, 0.5)
assert.equal(fetchStats.fetch.truncatedCalls, 1)
assert.equal(fetchStats.fetch.distinctHosts, 3)
assert.equal(fetchStats.fetch.coverage.matchedRecords, 4)
assert.equal(
  fetchStats.fetch.coverage.earliestDay,
  '2026-01-01',
  'fetch coverage ignores older search records',
)
assert.equal(fetchStats.totals.calls, 2, 'fetch records do not inflate search totals')
assert.deepEqual(
  Object.fromEntries(fetchStats.fetch.statuses.map((entry) => [entry.status, entry.count])),
  { error: 2, '200': 1, '404': 1 },
)
assert.deepEqual(
  Object.fromEntries(fetchStats.fetch.hosts.map((entry) => [entry.host, entry.count])),
  { 'example.com': 1, 'docs.example.com': 1, 'other.test': 2 },
)
assert.deepEqual(
  Object.fromEntries(fetchStats.fetch.errors.map((entry) => [entry.code, entry.count])),
  { TIMEOUT: 1, FetchError: 1 },
)
assert.equal(fetchStats.fetch.statuses[0].status, 'error', 'the most frequent bucket ranks first')

// A window with no fetch records still exposes a stable empty shape.
{
  const empty = await aggregateLogs([], { days: 3, timeZone: 'UTC', now })
  assert.deepEqual(empty.fetch, {
    calls: 0,
    failedCalls: 0,
    succeededCalls: 0,
    failedRate: 0,
    truncatedCalls: 0,
    distinctHosts: 0,
    statuses: [],
    hosts: [],
    errors: [],
    coverage: { matchedRecords: 0 },
  })
}

// --- Helpers ---
assert.deepEqual(splitTerms('The Quick, brown-fox 中文 查询 a'), ['quick', 'brown', 'fox', '中文', '查询'])
assert.deepEqual(splitTerms('  '), [])
assert.equal(resolveTimeZone('UTC'), 'UTC')
assert.equal(resolveTimeZone('Not/AZone'), Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
assert.equal(resolveTimeZone(''), Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
assert.equal(clampDays(undefined), 30)
assert.equal(clampDays('0'), 30)
assert.equal(clampDays('7'), 7)
assert.equal(clampDays('9999'), 365)

// DST: a continuous window around the spring-forward date has no gaps.
{
  const labels = buildDayWindow('America/New_York', 7, Date.parse('2026-03-10T12:00:00Z'))
  assert.deepEqual(labels, [
    '2026-03-04',
    '2026-03-05',
    '2026-03-06',
    '2026-03-07',
    '2026-03-08',
    '2026-03-09',
    '2026-03-10',
  ])
}

// --- Route ---
const trustedHeaders = {
  host: '127.0.0.1:3080',
  origin: 'http://127.0.0.1:3080',
  'sec-fetch-site': 'same-origin',
}

let route
let activeFile = routeFile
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

installStatsRoute(fakeCtx, () => activeFile, () => enabled)
assert.equal(route.path, STATS_PATH)

async function get({ days, tz, refresh, rawQuery, headers, remoteAddress, method = 'GET', peer } = {}) {
  const params = new URLSearchParams()
  if (days !== undefined) params.set('days', String(days))
  if (tz !== undefined) params.set('tz', tz)
  if (refresh !== undefined) params.set('refresh', refresh)
  const query = rawQuery ?? params.toString()
  const request = {
    method,
    url: `${STATS_PATH}${query === '' ? '' : `?${query}`}`,
    headers: { ...trustedHeaders, ...(headers ?? {}) },
    socket: { remoteAddress: remoteAddress ?? '127.0.0.1' },
  }
  const response = {
    status: undefined,
    headers: undefined,
    payload: '',
    writeHead(status, responseHeaders) {
      this.status = status
      this.headers = responseHeaders
    },
    end(payload = '') {
      this.payload = payload
    },
  }
  await route.handler(request, response, peer)
  let payload
  try {
    payload = response.payload === '' ? null : JSON.parse(response.payload)
  } catch {
    payload = undefined
  }
  return {
    status: response.status,
    headers: response.headers,
    payload,
    text: response.payload,
  }
}

{
  const { status, payload } = await get({ days: 7, tz: 'Asia/Shanghai' })
  assert.equal(status, 200)
  assert.equal(payload.ok, true)
  assert.equal(payload.value.totals.calls, 3)
  assert.equal(payload.value.totals.failedCalls, 1)
  assert.equal(payload.value.timeZone, 'Asia/Shanghai')
  assert.equal(payload.value.daily.length, 7)
  assert.equal(payload.headers, undefined)
  assert.equal(typeof payload.value.generatedAt, 'string')
}

{
  const { status, payload } = await get({ days: 0 })
  assert.equal(status, 200)
  assert.equal(payload.value.daily.length, 30)
}

// The keyword filter is applied to the full table before Top N truncation.
{
  const { status, payload } = await get({ rawQuery: `?days=7&q=${encodeURIComponent('ROUTE B')}` })
  assert.equal(status, 200)
  assert.equal(payload.value.keywordFilter, 'route b')
  assert.deepEqual(payload.value.keywords.queries.items, [{ text: 'Route B', count: 1 }])
  assert.equal(payload.value.totals.calls, 3, 'totals stay unfiltered')

  const second = await get({ rawQuery: `?days=7&q=${encodeURIComponent('ROUTE A')}` })
  assert.equal(second.status, 200)
  assert.equal(second.payload.value.keywordFilter, 'route a')
  assert.deepEqual(second.payload.value.keywords.queries.items, [{ text: 'Route A', count: 1 }])
  assert.equal(second.payload.value.totals.calls, 3)
}

{
  const { status, payload } = await get({ tz: 'Not/AZone' })
  assert.equal(status, 200)
  assert.equal(payload.value.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
}

{
  const { status, payload } = await get({ rawQuery: '?days=3&tz=%ZZ&days=30' })
  assert.equal(status, 200)
  assert.equal(payload.value.daily.length, 3)
  assert.equal(payload.value.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
}

// Concurrent requests for one cache key share a single aggregation result.
{
  const results = await Promise.all([
    get({ rawQuery: '?days=7&q=concurrent' }),
    get({ rawQuery: '?days=7&q=concurrent' }),
    get({ rawQuery: '?days=7&q=concurrent' }),
  ])
  for (const result of results) {
    assert.equal(result.status, 200)
    assert.equal(result.payload.ok, true)
    assert.equal(result.payload.value.keywordFilter, 'concurrent')
  }
  assert.deepEqual(results[0].payload.value, results[1].payload.value)
  assert.deepEqual(results[1].payload.value, results[2].payload.value)
}

// --- Snapshot export ---
{
  const { status, headers, payload } = await get({ rawQuery: '?days=7&format=json' })
  assert.equal(status, 200)
  assert.match(headers['content-type'], /^application\/json/)
  assert.match(headers['content-disposition'], /^attachment; filename="web-search-stats-.*\.json"$/)
  assert.equal(payload.ok, undefined, 'a snapshot is the bare value, not the route envelope')
  assert.equal(typeof payload.totals.calls, 'number')
  assert.equal(typeof payload.fetch.failedRate, 'number')
  assert.equal(payload.daily.length, 7)
}
{
  const { status, headers, text, payload } = await get({ rawQuery: '?days=7&format=csv' })
  assert.equal(status, 200)
  assert.match(headers['content-type'], /^text\/csv/)
  assert.match(headers['content-disposition'], /^attachment; filename="web-search-stats-.*\.csv"$/)
  assert.equal(payload, undefined, 'a CSV snapshot is not JSON')
  const lines = text.replace(/^\uFEFF/, '').trim().split('\r\n')
  assert.equal(
    lines[0],
    'type,from,to,time_zone,day,calls,queries,sessions,failed_calls,sources',
  )
  assert.ok(lines[1].startsWith('total,'), 'the window total is the first row')
  assert.equal(lines.length, 9, 'one header + one total + seven days')
}
{
  const rangeFile = join(tmpDir, 'range.jsonl')
  await writeFile(
    rangeFile,
    jsonl([
      search('2026-02-01T12:00:00.000Z', ['Range one'], { sessionId: 'range-1', sourceCount: 1 }),
      search('2026-02-03T12:00:00.000Z', ['Range three'], { sessionId: 'range-2', sourceCount: 2 }),
    ]),
  )
  const previous = activeFile
  activeFile = rangeFile
  try {
    const { status, payload } = await get({
      rawQuery: '?from=2026-02-01&to=2026-02-01&tz=UTC',
    })
    assert.equal(status, 200)
    assert.equal(payload.value.from, '2026-02-01')
    assert.equal(payload.value.to, '2026-02-01')
    assert.deepEqual(payload.value.daily.map((entry) => entry.day), ['2026-02-01'])
    assert.equal(payload.value.totals.calls, 1)
  } finally {
    activeFile = previous
  }
}
{
  const { status, payload } = await get({ rawQuery: '?from=2026-02-01' })
  assert.equal(status, 400)
  assert.equal(payload.error.code, 'INVALID_RANGE')
}
{
  const { status, payload } = await get({ rawQuery: '?format=xml' })
  assert.equal(status, 400)
  assert.equal(payload.error.code, 'INVALID_FORMAT')
}

{
  const { status } = await get({ method: 'POST' })
  assert.equal(status, 405)
}

{
  rejection = 401
  const { status, payload } = await get()
  assert.equal(status, 401)
  assert.equal(payload.error.code, 'UNAUTHORIZED')
  rejection = undefined
}

{
  rejection = 403
  const { status, payload } = await get()
  assert.equal(status, 403)
  assert.equal(payload.error.code, 'FORBIDDEN')
  rejection = undefined
}

// DSH 0.3.0 admits the route request in the web server and passes its Peer,
// so a delivered Peer reaches the handler even when no legacy check exists.
{
  rejection = 403
  const { status, payload } = await get({ peer: { principal: { kind: 'owner' } } })
  assert.equal(status, 200)
  assert.equal(payload.ok, true)
  rejection = undefined
}

{
  enabled = false
  const { status, payload } = await get()
  assert.equal(status, 404)
  assert.equal(payload.error.code, 'NOT_FOUND')
  enabled = true
}

{
  activeFile = join(tmpDir, 'does-not-exist.jsonl')
  const { status, payload } = await get()
  assert.equal(status, 200)
  assert.equal(payload.ok, true)
  assert.equal(payload.value.totals.calls, 0)
  assert.equal(payload.value.daily.length, 30)
  activeFile = routeFile
}

// --- Appending invalidates the cache through the file signature ---
{
  const first = await get({ days: 7, tz: 'Asia/Shanghai' })
  assert.equal(first.payload.value.totals.calls, 3)
  await writeFile(
    routeFile,
    jsonl([search(new Date().toISOString(), ['Fresh keyword'], { sessionId: 'route-4' })]),
    { flag: 'a' },
  )
  const second = await get({ days: 7, tz: 'Asia/Shanghai' })
  assert.equal(second.payload.value.totals.calls, 4)
}

// A response that already ended is not written to.
{
  const request = {
    method: 'GET',
    url: STATS_PATH,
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
  installStatsRoute({ inject: undefined }, () => logFile)
}

// The incremental state is persisted next to the active log after the
// debounce window, so a restart can reuse the file offsets and aggregates.
{
  await new Promise((resolve) => setTimeout(resolve, 700))
  const sidecar = JSON.parse(await readFile(routeFile + '.stats-index.json', 'utf8'))
  assert.equal(sidecar.v, 3)
  assert.equal(typeof sidecar.windowKey, 'string')
  assert.ok(sidecar.state.totals.calls >= 3)
  assert.ok(Array.isArray(sidecar.state.buckets))
  assert.ok(Array.isArray(sidecar.state.fetchUrlMap), 'fetch URL counts persist for duplicate analysis')
}

// --- A cold scan never marks bytes it did not fold as consumed ---
{
  const offsetFile = join(tmpDir, 'offsets.jsonl')
  const firstLine = jsonl([search('2026-03-05T10:00:00.000Z', ['Offset one'])])
  // Leave the second record unterminated: a crash or a concurrent append can
  // expose a partial line, and folding it (or skipping it forever) would be
  // worse than reading it again once it is complete.
  const secondLine = JSON.stringify(search('2026-03-05T10:01:00.000Z', ['Offset two']))
  await writeFile(offsetFile, firstLine + secondLine)
  const options = { days: 2, timeZone: 'UTC', now: Date.parse('2026-03-05T12:00:00.000Z') }
  const cold = await aggregateStatsCore([offsetFile], options)
  assert.equal(cold.totals.calls, 1, 'an unterminated tail line is not folded')
  assert.equal(
    cold.scannedOffsets[offsetFile],
    Buffer.byteLength(firstLine),
    'the reported offset stops at the last complete line',
  )
  await appendFile(offsetFile, '\n')
  const resumed = await aggregateStatsCore([offsetFile], { ...options })
  assert.equal(resumed.totals.calls, 2, 'the terminated line is folded by the next scan')
  assert.equal(resumed.scannedOffsets[offsetFile], Buffer.byteLength(firstLine + secondLine + '\n'))
  // The incremental reader consumes the same window exactly once.
  const delta = await scanDeltaStatsCore(offsetFile, cold.scannedOffsets[offsetFile], options)
  assert.equal(delta.core.totals.calls, 1)
  assert.equal(delta.stamp.offset, Buffer.byteLength(firstLine + secondLine + '\n'))
}

// --- Duration retention is bounded while the totals stay exact ---
{
  const durationFile = join(tmpDir, 'durations.jsonl')
  const total = STATS_DURATION_SAMPLES + 500
  const stamp = new Date(Date.now() - 5_000).toISOString()
  const records = []
  for (let index = 0; index < total; index += 1) {
    records.push(search(stamp, ['Duration ' + index], { executeMs: index }))
  }
  await writeFile(durationFile, jsonl(records))
  const core = await aggregateStatsCore([durationFile], { days: 2, timeZone: 'UTC' })
  assert.equal(core.durationCount, total, 'the exact call count is kept')
  assert.equal(core.durationSum, (total * (total - 1)) / 2, 'the exact sum is kept')
  assert.equal(core.durations.length, STATS_DURATION_SAMPLES, 'samples are capped')
  assert.equal(core.durationCalls.length, STATS_DURATION_TOP, 'the drawer list is capped')
  const slowest = core.durationCalls.map((call) => call.ms).sort((left, right) => left - right)
  assert.equal(slowest[0], total - STATS_DURATION_TOP, 'only the slowest calls are retained')

  activeFile = durationFile
  const { payload } = await get({ rawQuery: '?days=2&tz=UTC' })
  assert.equal(payload.value.quality.duration.samples, total)
  assert.equal(payload.value.quality.duration.retainedSamples, STATS_DURATION_SAMPLES)
  assert.equal(payload.value.quality.duration.calls.length, STATS_DURATION_TOP)
  assert.equal(payload.value.quality.duration.callsTruncated, true)
  assert.equal(payload.value.quality.duration.avg, Math.round(((total - 1) / 2)))
  activeFile = routeFile
}

// --- A burst of distinct windows waits for a scan slot instead of hanging ---
{
  const zones = ['UTC', 'Asia/Shanghai', 'Asia/Tokyo', 'Europe/Berlin', 'America/New_York', 'Australia/Sydney']
  const baseline = (await get({ days: 7, tz: 'UTC' })).payload.value.totals.calls
  const results = await Promise.all(zones.map((tz, index) => get({ days: 7 + index, tz })))
  for (const result of results) {
    assert.equal(result.status, 200)
    assert.equal(result.payload.ok, true)
    assert.equal(result.payload.value.totals.calls, baseline, 'every window sees the same records')
  }
}

// --- Concurrent requests for one window fold an append exactly once ---
{
  const concurrentFile = join(tmpDir, 'concurrent.jsonl')
  const base = new Date(Date.now() - 60_000).toISOString()
  const extra = new Date(Date.now() - 30_000).toISOString()
  await writeFile(concurrentFile, jsonl([search(base, ['Concurrent base'])]))
  activeFile = concurrentFile
  const first = get({ days: 2, tz: 'UTC' })
  await writeFile(concurrentFile, jsonl([search(extra, ['Concurrent extra'])]), { flag: 'a' })
  const second = get({ days: 2, tz: 'UTC' })
  const settled = await Promise.all([first, second])
  for (const result of settled) assert.equal(result.payload.ok, true)
  const after = await get({ days: 2, tz: 'UTC' })
  assert.equal(after.payload.value.totals.calls, 2, 'the appended record is folded exactly once')
  activeFile = routeFile
}

// --- A refresh cannot force a second full scan inside the cooldown ---
{
  const forced = await get({ rawQuery: '?days=7&tz=UTC&refresh=1' })
  assert.equal(forced.payload.ok, true)
  await new Promise((resolve) => setTimeout(resolve, 5))
  const cooled = await get({ rawQuery: '?days=7&tz=UTC&refresh=1' })
  assert.equal(
    cooled.payload.value.generatedAt,
    forced.payload.value.generatedAt,
    'a second refresh inside the cooldown reuses the finished scan',
  )
}

// --- Host insights aggregate source, citation and fetch health per domain ---
{
  const hostFile = join(tmpDir, 'hosts.jsonl')
  await writeFile(
    hostFile,
    jsonl([
      search('2026-01-02T04:00:00.000Z', ['host one'], {
        sessionId: 'host-session',
        sourceCount: 2,
        sources: [
          { url: 'https://www.Example.com/a', title: 'A' },
          { url: 'https://other.test/b', title: 'B' },
        ],
      }),
      {
        v: 1,
        ts: '2026-01-02T04:05:00.000Z',
        tool: 'turn',
        kind: 'turn',
        sessionId: 'host-session',
        turn: 1,
        searches: 1,
        returned: 2,
        cited: 1,
        sourceKeys: ['https://www.example.com/a', 'https://other.test/b'],
        citedKeys: ['https://www.example.com/a'],
      },
      {
        v: 1,
        ts: '2026-01-02T04:10:00.000Z',
        tool: 'web_fetch',
        callId: 'host-fetch-ok',
        url: 'https://www.example.com/a',
        ok: true,
        executeMs: 100,
      },
      {
        v: 1,
        ts: '2026-01-02T04:11:00.000Z',
        tool: 'web_fetch',
        callId: 'host-fetch-fail',
        url: 'https://other.test/b',
        ok: false,
        durationMs: 300,
        error: { code: 'TIMEOUT' },
      },
      search('2026-01-02T04:20:00.000Z', ['host two'], {
        sessionId: 'host-session',
        sourceCount: 1,
        sources: [{ url: 'https://other.test/b', title: 'B' }],
      }),
    ]),
  )
  const result = await aggregateLogs([hostFile], {
    days: 2,
    timeZone: 'UTC',
    now: Date.parse('2026-01-02T12:00:00.000Z'),
  })
  const hosts = new Map(result.hosts.map((row) => [row.host, row]))
  const example = hosts.get('example.com')
  const other = hosts.get('other.test')
  assert.ok(example, 'www sources are normalized under the bare host')
  assert.ok(other, 'fetch-only hosts also appear')
  assert.equal(example.appearances, 1, 'source appearances are counted per source entry')
  assert.equal(example.sourceUrls, 1, 'turn summaries provide the returned URL count')
  assert.equal(example.citedUrls, 1, 'cited URLs are counted per host')
  assert.equal(example.citationRate, 1, 'citation rate is cited/returned per host')
  assert.equal(example.fetchCalls, 1)
  assert.equal(example.fetchFailed, 0)
  assert.equal(example.fetchSuccessRate, 1)
  assert.equal(example.avgFetchMs, 100)
  assert.equal(example.lastSeen, '2026-01-02T04:10:00.000Z')
  assert.equal(other.appearances, 2, 'repeated sources count each occurrence')
  assert.equal(other.citationRate, 0, 'un-cited hosts keep a zero citation rate')
  assert.equal(other.fetchFailed, 1)
  assert.equal(other.fetchSuccessRate, 0)
  assert.equal(other.avgFetchMs, 300)
  assert.equal(other.lastSeen, '2026-01-02T04:20:00.000Z')
  assert.equal(result.hosts[0].host, 'other.test', 'hosts sort by appearances')
}

await rm(tmpDir, { recursive: true, force: true })
console.log('stats tests passed')
