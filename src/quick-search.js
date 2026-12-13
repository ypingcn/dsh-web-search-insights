/**
 * Host half of the "quick search" view: one same-origin HTTP route that
 * resolves a single user keyword through the DSH web search seam.
 *
 * The route is intentionally independent from `tools/result`: manual queries
 * do not enter the JSONL audit log or the session statistics, and they never
 * call a model.
 *
 * Abuse gates, in order: the route 404s when the view is switched off or the
 * plugin is disabled; the host connection service authenticates the request;
 * malformed bodies are rejected; a global token bucket (30 searches per minute)
 * answers 429 with a `retry-after` header; and only then does the request take
 * one of the concurrency slots. A slot is normally released when the provider
 * settles, but a provider that ignores the abort signal is given one extra
 * timeout window before the slot is reclaimed anyway, so a wedged provider can
 * never permanently exhaust the route.
 *
 * @module dsh-web-search-insights/quick-search
 */

/** Exact route path used by the browser half. */
export const QUICK_SEARCH_PATH = '/api/dsh-web-search-insights/quick-search'

/** Result limits the view offers. */
export const QUICK_SEARCH_LIMITS = [5, 10, 15, 20]

/** Default result limit. */
export const QUICK_SEARCH_DEFAULT_LIMIT = 10

/** Longest a single provider call may run before the route answers 504. */
export const QUICK_SEARCH_TIMEOUT_MS = 15_000

/** Concurrent provider calls allowed per host process. */
export const QUICK_SEARCH_MAX_CONCURRENT = 4

/** Searches allowed by the global token bucket before it throttles. */
export const QUICK_SEARCH_RATE_CAPACITY = 30

/** Time needed to refill the token bucket completely. */
export const QUICK_SEARCH_RATE_WINDOW_MS = 60_000

/** Longest accepted keyword, in characters. */
const QUERY_MAX_CHARS = 500

/** Largest accepted request body, in bytes. */
const BODY_MAX_BYTES = 4096

/**
 * Read a string error code from an unknown thrown value.
 * @param {unknown} error
 * @returns {string | undefined}
 */
export function getErrorCode(error) {
  if (error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code
  }
  return undefined
}

/**
 * Build the carrier-neutral trust request an `admit()` admission consumes.
 * @param {import('node:http').IncomingMessage} request
 * @returns {{ headers: import('node:http').IncomingHttpHeaders, method: string | undefined, url: string | undefined, socket: import('node:net').Socket }}
 */
function trustRequestOf(request) {
  return {
    headers: request.headers,
    method: request.method,
    url: request.url,
    socket: request.socket,
  }
}

/**
 * Return the host's authentication rejection, failing closed.
 *
 * DSH 0.3.0 and later admit a route request in the web server and hand the
 * resulting Peer to the handler, so a delivered Peer already proves admission.
 * Earlier releases expose `connection.requestRejection(request)`; the
 * carrier-neutral `connection.admit(request)` covers the same ground.
 *
 * @param {any} connection - the host's connection service.
 * @param {import('node:http').IncomingMessage} request
 * @param {any} [peer] - Peer the web server admitted this request for.
 * @returns {401 | 403 | undefined}
 */
export function getRouteRejection(connection, request, peer) {
  try {
    if (peer !== undefined && peer !== null) return undefined
    if (typeof connection?.requestRejection === 'function') {
      const rejection = connection.requestRejection(request)
      return rejection === undefined ? undefined : rejection === 401 ? 401 : 403
    }
    if (typeof connection?.admit === 'function') {
      const admission = connection.admit(trustRequestOf(request))
      if (admission === undefined || admission.rejection === undefined) return undefined
      return admission.rejection === 401 ? 401 : 403
    }
    return 403
  } catch {
    return 403
  }
}

/**
 * Read a JSON body with a hard size cap.
 * @param {import('node:http').IncomingMessage} request
 * @returns {Promise<any>}
 */
async function readJsonBody(request) {
  /** @type {Buffer[]} */
  const chunks = []
  let bytes = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    bytes += buffer.byteLength
    if (bytes > BODY_MAX_BYTES) throw new Error('request body is too large')
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return text === '' ? {} : JSON.parse(text)
}

/** @param {import('node:http').ServerResponse | undefined} response @returns {boolean} */
function isClosed(response) {
  return response?.writableEnded === true || response?.destroyed === true
}

/**
 * @param {import('node:http').ServerResponse} response
 * @param {number} status
 * @param {unknown} payload
 * @param {Record<string, string | number>} [headers] - extra response headers.
 */
function sendJson(response, status, payload, headers = {}) {
  if (isClosed(response)) return
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
    ...headers,
  })
  response.end(body)
}

/**
 * @typedef {object} TokenBucket
 * @property {number} capacity - burst size and full-refill token count.
 * @property {number} windowMs - time to refill from empty to full.
 * @property {number} tokens - currently available tokens.
 * @property {number} updatedAt - epoch milliseconds of the last refill.
 */

/**
 * @param {number} capacity - tokens available after a full refill.
 * @param {number} windowMs - milliseconds to refill the whole bucket.
 * @returns {TokenBucket} a full bucket.
 */
function createTokenBucket(capacity, windowMs) {
  return { capacity, windowMs, tokens: capacity, updatedAt: Date.now() }
}

/**
 * Refill lazily, then take one token.
 *
 * @param {TokenBucket} bucket - shared bucket; mutated in place.
 * @param {number} now - current epoch milliseconds.
 * @returns {number | undefined} seconds until a token is available, or
 *   `undefined` when the token was taken (zero capacity means no limiting).
 */
function takeToken(bucket, now) {
  if (bucket.capacity <= 0 || bucket.windowMs <= 0) return undefined
  const perMs = bucket.capacity / bucket.windowMs
  bucket.tokens = Math.min(bucket.capacity, bucket.tokens + (now - bucket.updatedAt) * perMs)
  bucket.updatedAt = now
  if (bucket.tokens >= 1) {
    bucket.tokens -= 1
    return undefined
  }
  // Round up so the advertised wait never undercuts the real refill time.
  return Math.max(1, Math.ceil((1 - bucket.tokens) / perMs / 1000))
}

/**
 * @typedef {object} QuickSearchSource
 * @property {string} url
 * @property {string} [title]
 * @property {string} [snippet]
 * @property {string} [publishedAt]
 */

/**
 * Keep only renderable fields backed by an absolute HTTP(S) URL.
 * @param {unknown} source
 * @returns {QuickSearchSource | undefined}
 */
function projectSource(source) {
  if (source === null || typeof source !== 'object') return undefined
  const value = /** @type {Record<string, unknown>} */ (source)
  if (typeof value.url !== 'string') return undefined
  try {
    const url = new URL(value.url)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  } catch {
    return undefined
  }
  return {
    url: value.url,
    ...(typeof value.title === 'string' && value.title !== '' ? { title: value.title } : {}),
    ...(typeof value.snippet === 'string' && value.snippet !== '' ? { snippet: value.snippet } : {}),
    ...(typeof value.publishedAt === 'string' && value.publishedAt !== ''
      ? { publishedAt: value.publishedAt }
      : {}),
  }
}

/**
 * Validate one search request.
 * @param {unknown} body
 * @returns {{ query: string, limit: number } | { error: string }}
 */
export function readQuickSearchRequest(body) {
  const value = body !== null && typeof body === 'object' ? /** @type {Record<string, unknown>} */ (body) : {}
  const query = typeof value.query === 'string' ? value.query.trim() : ''
  if (query === '') return { error: 'query must be a non-empty string' }
  if (query.length > QUERY_MAX_CHARS) return { error: `query must be at most ${QUERY_MAX_CHARS} characters` }
  const rawLimit = value.limit
  const limit = rawLimit === undefined ? QUICK_SEARCH_DEFAULT_LIMIT : rawLimit
  if (typeof limit !== 'number' || !QUICK_SEARCH_LIMITS.includes(limit)) {
    return { error: `limit must be one of ${QUICK_SEARCH_LIMITS.join(', ')}` }
  }
  return { query, limit }
}

/**
 * Answer one quick-search request through the DSH web seam.
 *
 * @param {any} web - the host's `web` service.
 * @param {any} connection - the host's connection service.
 * @param {() => boolean} isEnabled - live master-switch getter.
 * @param {any} request - incoming request.
 * @param {any} response - outgoing response.
 * @param {{
 *   timeoutMs: number,
 *   maxConcurrent: number,
 *   gate: { active: number },
 *   bucket: TokenBucket,
 * }} limits - per-route timeout, concurrency cap, its shared counter, and the
 *   shared rate-limit bucket.
 * @param {any} [peer] - Peer the web server admitted this request for.
 */
async function handleQuickSearch(web, connection, isEnabled, request, response, limits, peer) {
  if (isClosed(response)) return
  if (!isEnabled()) {
    sendJson(response, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'route is disabled' } })
    return
  }
  if (request.method !== 'POST') {
    response.writeHead(405, { allow: 'POST' })
    response.end()
    return
  }
  const rejection = getRouteRejection(connection, request, peer)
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
  let body
  try {
    body = await readJsonBody(request)
  } catch (error) {
    sendJson(response, 400, {
      ok: false,
      error: { code: 'BAD_REQUEST', message: error instanceof Error ? error.message : String(error) },
    })
    return
  }
  const parsed = readQuickSearchRequest(body)
  if ('error' in parsed) {
    sendJson(response, 400, { ok: false, error: { code: 'BAD_REQUEST', message: parsed.error } })
    return
  }
  // Authentication and validation happen first, so rejected requests never
  // spend a token and a throttled request never occupies a concurrency slot.
  const retryAfterSeconds = takeToken(limits.bucket, Date.now())
  if (retryAfterSeconds !== undefined) {
    sendJson(
      response,
      429,
      {
        ok: false,
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: `at most ${limits.bucket.capacity} searches per ${Math.max(
            1,
            Math.round(limits.bucket.windowMs / 1000),
          )}s`,
        },
      },
      { 'retry-after': String(retryAfterSeconds) },
    )
    return
  }
  if (limits.gate.active >= limits.maxConcurrent) {
    sendJson(response, 429, {
      ok: false,
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: `at most ${limits.maxConcurrent} concurrent searches`,
      },
    })
    return
  }
  limits.gate.active += 1

  const controller = new AbortController()
  let timedOut = false
  /** Whether the slot has been returned; guards the timeout grace path. */
  let released = false
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let graceTimer
  // Idempotent: whichever path gets here first (provider settle or timeout
  // grace) returns the slot, and the other becomes a no-op.
  const releaseSlot = () => {
    if (released) return
    released = true
    if (graceTimer !== undefined) {
      clearTimeout(graceTimer)
      graceTimer = undefined
    }
    limits.gate.active -= 1
  }
  // A prematurely closed response means nobody is listening any more; abort the
  // provider call instead of letting it finish into a dead socket.
  const onClose = () => {
    if (response?.writableEnded !== true) controller.abort()
  }
  if (typeof response?.on === 'function') response.on('close', onClose)

  try {
    const timeout = new Promise((_resolve, reject) => {
      timer = setTimeout(() => {
        timedOut = true
        controller.abort()
        // Some providers ignore the abort signal. Wait one more timeout window
        // for them to settle, then reclaim the slot so the route cannot wedge.
        // The unref'd timer never keeps the host process alive.
        graceTimer = setTimeout(releaseSlot, limits.timeoutMs)
        graceTimer.unref?.()
        const error = new Error(`search timed out after ${limits.timeoutMs}ms`)
        Object.assign(error, { code: 'QUICK_SEARCH_TIMEOUT' })
        reject(error)
      }, limits.timeoutMs)
    })
    // The seam takes the cancellation signal as its second argument. Attach a
    // no-op catch so a provider rejecting after the timeout stays handled.
    const search = Promise.resolve().then(() =>
      web.search({ query: parsed.query, maxResults: parsed.limit }, controller.signal),
    )
    search.catch(() => {})
    search.then(releaseSlot, releaseSlot)
    const result = await Promise.race([search, timeout])
    // The view renders sources only; the provider's synthesized `content` is
    // deliberately not forwarded to keep the response small.
    sendJson(response, 200, {
      ok: true,
      value: {
        sources: Array.isArray(result?.sources)
          ? result.sources
              .map((/** @type {unknown} */ source) => projectSource(source))
              .filter((/** @type {QuickSearchSource | undefined} */ source) => source !== undefined)
          : [],
        truncated: result?.truncated === true,
      },
    })
  } catch (error) {
    sendJson(response, timedOut ? 504 : 200, {
      ok: false,
      error: {
        code: timedOut ? 'QUICK_SEARCH_TIMEOUT' : (getErrorCode(error) ?? 'WEB_PROVIDER_ERROR'),
        message: error instanceof Error ? error.message : String(error),
      },
    })
  } finally {
    // The grace timer deliberately outlives this handler; it is the fallback
    // that reclaims the slot from a provider which ignores the abort.
    if (timer !== undefined) clearTimeout(timer)
    if (typeof response?.off === 'function') response.off('close', onClose)
  }
}

/**
 * @param {unknown} value
 * @returns {number | undefined} a positive integer, if `value` is one.
 */
function readPositiveInt(value) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}

/**
 * Install the quick-search route when this composition owns a web server and
 * the web service. Both are optional so the plugin still loads elsewhere.
 *
 * @param {any} ctx - host plugin context.
 * @param {{
 *   timeoutMs?: number,
 *   maxConcurrent?: number,
 *   rateLimit?: { capacity?: number, windowMs?: number },
 * }} [options] - safety limits; mainly overridden by tests.
 * @param {() => boolean} [isEnabled] - live master-switch getter.
 */
export function installQuickSearchRoute(ctx, options = {}, isEnabled = () => true) {
  if (typeof ctx?.inject !== 'function') return
  const timeoutMs =
    typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : QUICK_SEARCH_TIMEOUT_MS
  const maxConcurrent =
    typeof options.maxConcurrent === 'number' &&
    Number.isInteger(options.maxConcurrent) &&
    options.maxConcurrent > 0
      ? options.maxConcurrent
      : QUICK_SEARCH_MAX_CONCURRENT
  const rateLimit = options.rateLimit ?? {}
  const rateCapacity = readPositiveInt(rateLimit.capacity) ?? QUICK_SEARCH_RATE_CAPACITY
  const rateWindowMs =
    typeof rateLimit.windowMs === 'number' && Number.isFinite(rateLimit.windowMs) && rateLimit.windowMs > 0
      ? rateLimit.windowMs
      : QUICK_SEARCH_RATE_WINDOW_MS
  const gate = { active: 0 }
  // One bucket per installed route: every request to this host shares it.
  const bucket = createTokenBucket(rateCapacity, rateWindowMs)
  ctx.inject(['web', 'webServer', 'connection'], (/** @type {any} */ scope) => {
    scope.effect(
      () =>
        scope.webServer.register({
          kind: 'exact',
          path: QUICK_SEARCH_PATH,
          handler: (
            /** @type {import('node:http').IncomingMessage} */ request,
            /** @type {import('node:http').ServerResponse} */ response,
            /** @type {any} [peer] */ peer,
          ) =>
            handleQuickSearch(scope.web, scope.connection, isEnabled, request, response, {
              timeoutMs,
              maxConcurrent,
              gate,
              bucket,
            }, peer),
        }),
      'web-search-insights: quick search route',
    )
  })
}
