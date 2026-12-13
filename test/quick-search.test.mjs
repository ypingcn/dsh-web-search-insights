/**
 * Host quick-search route contract: validation, trust checks, and the response
 * envelope the browser view consumes.
 *
 *   node test/quick-search.test.mjs
 */
import assert from 'node:assert/strict'
import {
  QUICK_SEARCH_LIMITS,
  QUICK_SEARCH_PATH,
  installQuickSearchRoute,
  readQuickSearchRequest,
} from '../src/quick-search.js'

assert.deepEqual(QUICK_SEARCH_LIMITS, [5, 10, 15, 20])
assert.equal(QUICK_SEARCH_PATH, '/api/dsh-web-search-insights/quick-search')

assert.deepEqual(readQuickSearchRequest({ query: '  hello  ' }), { query: 'hello', limit: 10 })
assert.deepEqual(readQuickSearchRequest({ query: 'hello', limit: 20 }), { query: 'hello', limit: 20 })
assert.match(readQuickSearchRequest({ query: '   ' }).error, /non-empty/)
assert.match(readQuickSearchRequest({ query: 'hello', limit: 12 }).error, /limit must be one of/)
assert.match(readQuickSearchRequest({ query: 'x'.repeat(501) }).error, /at most/)

let route
let searchRequest
let searchSignal
let searchCalls = 0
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
    assert.deepEqual(services, ['web', 'webServer', 'connection'])
    factory({
      effect: (fn) => fn(),
      connection,
      web: {
        async search(request, signal) {
          searchCalls += 1
          searchRequest = request
          searchSignal = signal
          return {
            sources: [
              { url: 'https://a.test/x', title: 'A', snippet: 'snippet A', publishedAt: '2026-01-02' },
              { url: 'https://b.test/y', extra: 'dropped' },
              { url: 'javascript:alert(1)', title: 'unsafe' },
              { url: 'data:text/html,unsafe', title: 'unsafe' },
              { url: 'ftp://example.test/file', title: 'unsafe' },
              { url: 'not a url', title: 'invalid' },
              null,
            ],
            // The view never renders the provider answer, so it must not be
            // forwarded; the payload assertion below locks that in.
            content: 'provider answer',
            truncated: true,
          }
        },
      },
      webServer: {
        register(definition) {
          route = definition
          return () => {}
        },
      },
    })
  },
}
installQuickSearchRoute(fakeCtx, {}, () => enabled)
assert.equal(route.path, QUICK_SEARCH_PATH)

/** Request/response doubles for one route invocation. */
function exchange(body, overrides = {}) {
  const request = {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3080',
      origin: 'http://127.0.0.1:3080',
      'sec-fetch-site': 'same-origin',
      ...overrides.headers,
    },
    socket: { remoteAddress: overrides.remoteAddress ?? '127.0.0.1' },
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    },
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
  return { request, response }
}

/** Install a fresh route backed by `search`, reusing the shared `route` slot. */
function installWith(search, options = {}) {
  installQuickSearchRoute(
    {
      inject(_services, factory) {
        factory({
          effect: (fn) => fn(),
          connection,
          web: { search },
          webServer: {
            register(definition) {
              route = definition
              return () => {}
            },
          },
        })
      },
    },
    options,
  )
}

{
  const { request, response } = exchange({ query: 'hello', limit: 5 })
  await route.handler(request, response)
  assert.equal(response.status, 200)
  assert.deepEqual(JSON.parse(response.payload), {
    ok: true,
    value: {
      sources: [
        { url: 'https://a.test/x', title: 'A', snippet: 'snippet A', publishedAt: '2026-01-02' },
        { url: 'https://b.test/y' },
      ],
      truncated: true,
    },
  })
  assert.deepEqual(searchRequest, { query: 'hello', maxResults: 5 })
  assert.ok(searchSignal instanceof AbortSignal, 'the seam receives a cancellation signal')
  assert.equal(authenticatedRequest, request, 'the host connection service authenticates the request')
}

// A response that already went away must not be written to.
{
  const { request, response } = exchange({ query: 'hello' })
  response.writableEnded = true
  await route.handler(request, response)
  assert.equal(response.payload, '')
}

{
  const { request, response } = exchange({ query: 'hello', limit: 12 })
  await route.handler(request, response)
  assert.equal(response.status, 400)
  assert.equal(JSON.parse(response.payload).error.code, 'BAD_REQUEST')
}

{
  rejection = 401
  const before = searchCalls
  const { request, response } = exchange({ query: 'hello' })
  await route.handler(request, response)
  assert.equal(response.status, 401)
  assert.equal(JSON.parse(response.payload).error.code, 'UNAUTHORIZED')
  assert.equal(searchCalls, before, 'an unauthenticated request never reaches the provider')
  rejection = undefined
}

{
  rejection = 403
  const { request, response } = exchange({ query: 'hello' })
  await route.handler(request, response)
  assert.equal(response.status, 403)
  assert.equal(JSON.parse(response.payload).error.code, 'FORBIDDEN')
  rejection = undefined
}

// DSH 0.3.0 admits the route request in the web server and passes its Peer.
{
  rejection = 403
  const { request, response } = exchange({ query: 'hello' })
  await route.handler(request, response, { principal: { kind: 'owner' } })
  assert.equal(response.status, 200)
  assert.equal(JSON.parse(response.payload).ok, true)
  rejection = undefined
}

{
  enabled = false
  const before = searchCalls
  const { request, response } = exchange({ query: 'hello' })
  await route.handler(request, response)
  assert.equal(response.status, 404)
  assert.equal(JSON.parse(response.payload).error.code, 'NOT_FOUND')
  assert.equal(searchCalls, before, 'a disabled route never reaches the provider')
  enabled = true
}

{
  const { request, response } = exchange(undefined)
  request.method = 'GET'
  await route.handler(request, response)
  assert.equal(response.status, 405)
}

{
  const failing = {
    inject(services, factory) {
      factory({
        effect: (fn) => fn(),
        connection,
        web: {
          async search() {
            const error = new Error('provider exploded')
            error.code = 'WEB_PROVIDER_ERROR'
            throw error
          },
        },
        webServer: {
          register(definition) {
            route = definition
            return () => {}
          },
        },
      })
    },
  }
  installQuickSearchRoute(failing)
  const { request, response } = exchange({ query: 'hello' })
  await route.handler(request, response)
  assert.equal(response.status, 200)
  assert.deepEqual(JSON.parse(response.payload), {
    ok: false,
    error: { code: 'WEB_PROVIDER_ERROR', message: 'provider exploded' },
  })
}

// A provider that never settles must answer 504 instead of hanging the route.
{
  const hanging = {
    inject(_services, factory) {
      factory({
        effect: (fn) => fn(),
        connection,
        web: { search: () => new Promise(() => {}) },
        webServer: {
          register(definition) {
            route = definition
            return () => {}
          },
        },
      })
    },
  }
  installQuickSearchRoute(hanging, { timeoutMs: 10 })
  const { request, response } = exchange({ query: 'slow' })
  await route.handler(request, response)
  assert.equal(response.status, 504)
  assert.deepEqual(JSON.parse(response.payload), {
    ok: false,
    error: { code: 'QUICK_SEARCH_TIMEOUT', message: 'search timed out after 10ms' },
  })
}

// Requests above the concurrency cap are rejected without touching the provider.
{
  let release
  const blocking = new Promise((resolve) => {
    release = resolve
  })
  const gated = {
    inject(_services, factory) {
      factory({
        effect: (fn) => fn(),
        connection,
        web: {
          async search() {
            await blocking
            return { sources: [], truncated: false }
          },
        },
        webServer: {
          register(definition) {
            route = definition
            return () => {}
          },
        },
      })
    },
  }
  installQuickSearchRoute(gated, { maxConcurrent: 1, timeoutMs: 200 })
  const first = exchange({ query: 'one' })
  const second = exchange({ query: 'two' })
  const firstRun = route.handler(first.request, first.response)
  await new Promise((resolve) => setTimeout(resolve, 5))
  await route.handler(second.request, second.response)
  assert.equal(second.response.status, 429)
  assert.equal(JSON.parse(second.response.payload).error.code, 'TOO_MANY_REQUESTS')
  release()
  await firstRun
  assert.equal(first.response.status, 200)
}

// A timeout releases the HTTP caller at once; the provider keeps its slot until
// it settles, and a provider that ignores abort loses the slot one more timeout
// window later. Releasing twice is impossible, so the cap can never drift.
{
  let releaseFirst
  const firstBlocked = new Promise((resolve) => {
    releaseFirst = resolve
  })
  const pending = []
  let calls = 0
  installWith(
    () => {
      calls += 1
      if (calls === 1) {
        return firstBlocked.then(() => ({ sources: [], truncated: false }))
      }
      return new Promise((resolve) => pending.push(resolve))
    },
    { maxConcurrent: 1, timeoutMs: 20 },
  )

  const first = exchange({ query: 'one' })
  await route.handler(first.request, first.response)
  assert.equal(first.response.status, 504)
  assert.equal(calls, 1)

  const early = exchange({ query: 'two' })
  await route.handler(early.request, early.response)
  assert.equal(early.response.status, 429, 'the provider still holds the slot during the grace window')

  await new Promise((resolve) => setTimeout(resolve, 50))
  const second = exchange({ query: 'two' })
  const secondRun = route.handler(second.request, second.response)
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(calls, 2, 'the grace release lets the next request reach the provider')
  const third = exchange({ query: 'three' })
  await route.handler(third.request, third.response)
  assert.equal(third.response.status, 429, 'the grace release freed exactly one slot')

  assert.equal(pending.length, 1)
  pending.shift()({ sources: [], truncated: false })
  await secondRun
  assert.equal(second.response.status, 200)

  // The provider that ignored abort finally settles: its late release is a no-op.
  releaseFirst()
  await new Promise((resolve) => setImmediate(resolve))
  const fourth = exchange({ query: 'four' })
  const fourthRun = route.handler(fourth.request, fourth.response)
  await new Promise((resolve) => setTimeout(resolve, 5))
  const fifth = exchange({ query: 'five' })
  await route.handler(fifth.request, fifth.response)
  assert.equal(fifth.response.status, 429, 'a late settle does not free a second slot')
  assert.equal(pending.length, 1)
  pending.shift()({ sources: [], truncated: false })
  await fourthRun
  assert.equal(fourth.response.status, 200)
}

// The token bucket throttles bursts with 429 plus a retry-after header.
{
  let calls = 0
  installWith(
    async () => {
      calls += 1
      return { sources: [], truncated: false }
    },
    { rateLimit: { capacity: 2, windowMs: 60_000 } },
  )
  for (let index = 0; index < 2; index += 1) {
    const allowed = exchange({ query: 'ok' })
    await route.handler(allowed.request, allowed.response)
    assert.equal(allowed.response.status, 200)
  }
  const limited = exchange({ query: 'blocked' })
  await route.handler(limited.request, limited.response)
  assert.equal(limited.response.status, 429)
  assert.equal(JSON.parse(limited.response.payload).error.code, 'TOO_MANY_REQUESTS')
  assert.match(JSON.parse(limited.response.payload).error.message, /per 60s/)
  const retryAfter = Number(limited.response.headers['retry-after'])
  assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1, 'a throttled response advertises retry-after')
  assert.equal(calls, 2, 'a throttled request never reaches the provider')
}

// Authentication runs before the rate limiter, so rejected requests spend no token.
{
  let calls = 0
  installWith(
    async () => {
      calls += 1
      return { sources: [], truncated: false }
    },
    { rateLimit: { capacity: 1, windowMs: 60_000 } },
  )
  rejection = 401
  for (let index = 0; index < 5; index += 1) {
    const denied = exchange({ query: 'denied' })
    await route.handler(denied.request, denied.response)
    assert.equal(denied.response.status, 401)
  }
  rejection = undefined
  assert.equal(calls, 0)
  const allowed = exchange({ query: 'allowed' })
  await route.handler(allowed.request, allowed.response)
  assert.equal(allowed.response.status, 200, 'unauthenticated requests spend no rate-limit token')
  const limited = exchange({ query: 'limited' })
  await route.handler(limited.request, limited.response)
  assert.equal(limited.response.status, 429)
  assert.equal(calls, 1)
}

// A rate-limited request must not occupy a concurrency slot.
{
  let calls = 0
  installWith(
    async () => {
      calls += 1
      return { sources: [], truncated: false }
    },
    { maxConcurrent: 1, rateLimit: { capacity: 1, windowMs: 100 } },
  )
  const first = exchange({ query: 'one' })
  await route.handler(first.request, first.response)
  assert.equal(first.response.status, 200)
  const limited = exchange({ query: 'limited' })
  await route.handler(limited.request, limited.response)
  assert.equal(limited.response.status, 429)
  await new Promise((resolve) => setTimeout(resolve, 150))
  const next = exchange({ query: 'next' })
  await route.handler(next.request, next.response)
  assert.equal(next.response.status, 200, 'a throttled request left the concurrency slot free')
  assert.equal(calls, 2)
}


console.log('quick-search tests passed')
