/**
 * Host half of the "quick search" view: one same-origin HTTP route that
 * resolves a single user keyword through the DSH web search seam.
 *
 * The route is intentionally independent from `tools/result`: manual queries
 * do not enter the JSONL audit log or the session statistics, and they never
 * call a model.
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
 * Return the host's authentication rejection, failing closed.
 * @param {any} connection
 * @param {import('node:http').IncomingMessage} request
 * @returns {401 | 403 | undefined}
 */
export function getRouteRejection(connection, request) {
  try {
    if (typeof connection?.requestRejection !== 'function') return 403
    const rejection = connection.requestRejection(request)
    return rejection === undefined ? undefined : rejection === 401 ? 401 : 403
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
 * @param {{ timeoutMs: number, maxConcurrent: number, gate: { active: number } }} limits -
 *   per-route timeout, concurrency cap, and its shared counter.
 */
async function handleQuickSearch(web, connection, isEnabled, request, response, limits) {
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
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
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
    // A route timeout only stops waiting. Until the provider actually settles,
    // it still owns resources and must continue to count against the cap.
    const releaseSlot = () => {
      limits.gate.active -= 1
    }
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
    if (timer !== undefined) clearTimeout(timer)
    if (typeof response?.off === 'function') response.off('close', onClose)
  }
}

/**
 * Install the quick-search route when this composition owns a web server and
 * the web service. Both are optional so the plugin still loads elsewhere.
 *
 * @param {any} ctx - host plugin context.
 * @param {{ timeoutMs?: number, maxConcurrent?: number }} [options] - safety
 *   limits; mainly overridden by tests.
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
  const gate = { active: 0 }
  ctx.inject(['web', 'webServer', 'connection'], (/** @type {any} */ scope) => {
    scope.effect(
      () =>
        scope.webServer.register({
          kind: 'exact',
          path: QUICK_SEARCH_PATH,
          handler: (
            /** @type {import('node:http').IncomingMessage} */ request,
            /** @type {import('node:http').ServerResponse} */ response,
          ) =>
            handleQuickSearch(scope.web, scope.connection, isEnabled, request, response, {
              timeoutMs,
              maxConcurrent,
              gate,
            }),
        }),
      'web-search-insights: quick search route',
    )
  })
}
