/**
 * Host half of the search-usage statistics panel.
 *
 * Reads the local JSONL audit log (active file plus rotated siblings) and folds
 * every settled `web_search` record into:
 *
 * - per-day counters: calls, queries, sessions, failures, returned sources;
 * - keyword distributions: whole queries (default) and simple whitespace /
 *   punctuation terms, each as a top-N ranking.
 *
 * `web_fetch` records are folded into a separate counter block (outcomes, HTTP
 * statuses, hosts, error codes) so fetch metrics never change the search
 * totals.
 *
 * The aggregation runs on the host so the browser never downloads the whole
 * log. Results are cached briefly and invalidated by the file list's
 * size/mtime signature, so a fresh append shows up without a manual cache
 * flush.
 *
 * @module dsh-web-search-insights/stats
 */
import { createReadStream } from 'node:fs'
import { open, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { getErrorCode, getRouteRejection } from './quick-search.js'
import { ROTATION_SUFFIX } from './writer.js'
import { hostOfUrl } from './url-utils.js'

/** Exact route path used by the browser half. */
export const STATS_PATH = '/api/dsh-web-search-insights/stats'

/** Default statistics window, in days. */
export const STATS_DEFAULT_DAYS = 30

/** Largest accepted statistics window, in days. */
export const STATS_MAX_DAYS = 365

/** Distinct keyword keys kept per mode before folding into `overflow`. */
export const STATS_MAX_KEYWORDS = 50_000

/** Keywords returned per mode. */
export const STATS_TOP_KEYWORDS = 50

/** Fetch hosts returned in the ranking. */
export const STATS_TOP_HOSTS = 20

/** Fetch error codes returned in the ranking. */
export const STATS_TOP_ERRORS = 10

/** Source hosts returned in the quality ranking; the UI pages the full list. */
export const STATS_TOP_SOURCE_HOSTS = Number.MAX_SAFE_INTEGER

/** Calls at or above this duration count as slow in the quality block. */
export const STATS_SLOW_CALL_MS = 3_000

/**
 * Duration samples retained for percentile estimates. Exact totals (count, sum,
 * slow-call count) are kept separately, so the reservoir only bounds memory; a
 * window with more calls than this reports approximate percentiles instead of
 * growing the payload without limit.
 */
export const STATS_DURATION_SAMPLES = 2_048

/** Slowest calls retained for the per-call drawer list. */
export const STATS_DURATION_TOP = 200

/**
 * Concurrent aggregations allowed per host process. Extra requests wait for a
 * slot instead of stacking cold scans and workers, which is what keeps a burst
 * of `refresh=1` requests from multiplying full scans.
 */
const STATS_MAX_CONCURRENT_SCANS = 2

/**
 * Minimum gap between two forced (cache-bypassing) scans. A burst of refreshed
 * panels therefore reuses one scan instead of firing one full scan each.
 */
const STATS_REFRESH_COOLDOWN_MS = 3_000

/** Result cache lifetime; a manual refresh bypasses it. */
const CACHE_TTL_MS = 60_000

/** Result cache entries kept; older entries are evicted first. */
const CACHE_MAX_ENTRIES = 8

/**
 * One retained keyword and its occurrence count.
 *
 * @typedef {object} KeywordEntry
 * @property {string} text
 * @property {number} count
 */

/** Distinct-key cap and dropped-occurrence counter for one keyword mode. */
/**
 * @typedef {object} KeywordState
 * @property {number} maxKeywords
 * @property {number} overflow
 */

/** Counters accumulated for one calendar day. */
/**
 * @typedef {object} DayBucket
 * @property {string} day
 * @property {number} calls
 * @property {number} queries
 * @property {number} failedCalls
 * @property {number} sources
 */

/** Mutable counters shared by every file in one aggregation pass. */
/**
 * @typedef {object} ScanTotals
 * @property {number} calls
 * @property {number} queries
 * @property {Set<string>} sessions
 * @property {number} failedCalls
 * @property {number} sources
 */

/** State threaded through the JSONL scanner. */
/**
 * @typedef {object} ScanState
 * @property {(date: Date) => string} dayOf
 * @property {Set<string>} daySet
 * @property {Map<string, DayBucket>} buckets
 * @property {Map<string, Set<string>>} daySessions
 * @property {ScanTotals} totals
 * @property {Map<string, KeywordEntry>} queryMap
 * @property {KeywordState} queryState
 * @property {number} queryOccurrences
 * @property {number} termTotal
 * @property {string | undefined} earliestTs
 * @property {string | undefined} fetchEarliestTs
 * @property {number} matched
 * @property {number} unreadable
 * @property {number} fetchCalls
 * @property {number} fetchFailed
 * @property {number} fetchTruncated
 * @property {number} fetchMatched
 * @property {Map<string, number>} fetchStatuses
 * @property {Map<string, number>} fetchHosts
 * @property {Map<string, number>} fetchErrors
 * @property {Map<string, { url: string, count: number }>} fetchUrlMap
 * @property {number} searchTruncated
 * @property {Map<string, number>} sourceHosts
 * @property {Map<string, { calls: number, failed: number, ms: number, timed: number, lastSeen: number }>} hostFetchDetail
 * @property {Map<string, number>} hostLastSeen
 * @property {number[]} durations
 * @property {Array<{ tool: string, ts: string, ms: number, label: string }>} durationCalls
 * @property {number} durationCount
 * @property {number} durationSum
 * @property {number} durationSlow
 * @property {number} turnSummaries
 * @property {number} turnCited
 * @property {number} turnReturned
 * @property {Set<string>} windowSourceKeys
 * @property {Set<string>} windowCitedKeys
 * @property {Map<string, { turn: number, cited: number, returned: number }>} citationSessions
 */

/** Fully normalized input to the wire-payload shaper. */
/**
 * @typedef {object} AggregateInput
 * @property {string} keywordFilter
 * @property {string} timeZone
 * @property {string} from
 * @property {string} to
 * @property {number} now
 * @property {Map<string, DayBucket>} buckets
 * @property {Map<string, Set<string>>} daySessions
 * @property {ScanTotals} totals
 * @property {number} matched
 * @property {number} unreadable
 * @property {number} fileCount
 * @property {string | undefined} earliestTs
 * @property {string | undefined} fetchEarliestTs
 * @property {(date: Date) => string} dayOf
 * @property {Map<string, KeywordEntry>} queryMap
 * @property {number} queryTotal
 * @property {KeywordState} queryState
 * @property {Map<string, KeywordEntry>} termMap
 * @property {number} termTotal
 * @property {KeywordState} termState
 * @property {number} fetchCalls
 * @property {number} fetchFailed
 * @property {number} fetchTruncated
 * @property {number} fetchMatched
 * @property {Map<string, number>} fetchStatuses
 * @property {Map<string, number>} fetchHosts
 * @property {Map<string, number>} fetchErrors
 * @property {Map<string, { url: string, count: number }>} fetchUrlMap
 * @property {number} searchTruncated
 * @property {Map<string, number>} sourceHosts
 * @property {Map<string, { calls: number, failed: number, ms: number, timed: number, lastSeen: number }>} hostFetchDetail
 * @property {Map<string, number>} hostLastSeen
 * @property {number[]} durations
 * @property {Array<{ tool: string, ts: string, ms: number, label: string }>} durationCalls
 * @property {number} durationCount
 * @property {number} durationSum
 * @property {number} durationSlow
 * @property {number} turnSummaries
 * @property {number} turnCited
 * @property {number} turnReturned
 * @property {Set<string>} windowSourceKeys
 * @property {Set<string>} windowCitedKeys
 * @property {Map<string, { turn: number, cited: number, returned: number }>} citationSessions
 * @property {Record<string, number>} [scannedOffsets] - consumed bytes per file,
 *   when the aggregate came from a cold scan
 */

/** One top-N keyword distribution. */
/**
 * @typedef {object} KeywordRanking
 * @property {number} total
 * @property {number} distinct
 * @property {number} overflow
 * @property {KeywordEntry[]} items
 */

/** One day in the wire payload. */
/**
 * @typedef {DayBucket & { sessions: number }} DayResult
 */

/** Statistics payload returned by the host route. */
/**
 * @typedef {object} AggregateResult
 * @property {string} keywordFilter
 * @property {string} timeZone
 * @property {string} from
 * @property {string} to
 * @property {string} generatedAt
 * @property {{ files: number, unreadableFiles: number, matchedRecords: number, earliestDay?: string }} coverage
 * @property {{ calls: number, queries: number, sessions: number, failedCalls: number, sources: number }} totals
 * @property {DayResult[]} daily
 * @property {{ queries: KeywordRanking, terms: KeywordRanking }} keywords
 * @property {{
 *   calls: number,
 *   failedCalls: number,
 *   succeededCalls: number,
 *   failedRate: number,
 *   truncatedCalls: number,
 *   distinctHosts: number,
 *   statuses: Array<{ status: string, count: number }>,
 *   hosts: Array<{ host: string, count: number }>,
 *   errors: Array<{ code: string, count: number }>,
 *   coverage: { matchedRecords: number, earliestDay?: string },
 * }} fetch
 * @property {{
 *   funnel: { searches: number, sources: number, cited: number, fetches: number, fetchSucceeded: number },
 *   avgSourcesPerSearch: number,
 *   searchTruncatedCalls: number,
 *   searchTruncatedRate: number,
 *   fetchCoverage: number,
 *   fetchSuccessRate: number,
 *   sourceHosts: Array<{ host: string, count: number }>,
 *   duration: {
 *     samples: number,
 *     avg: number,
 *     p50: number,
 *     p95: number,
 *     slowCalls: number,
 *     thresholdMs: number,
 *   },
 *   citation: {
 *     turns: number,
 *     sessions: number,
 *     cited: number,
 *     returned: number,
 *     rate: number,
 *     window: { cited: number, returned: number, rate: number },
 *   },
 * }} quality
 * @property {{
 *   queries: { total: number, distinct: number, redundant: number, items: Array<{ text: string, count: number }> },
 *   fetches: { total: number, distinct: number, redundant: number, items: Array<{ url: string, count: number }> },
 * }} duplicates
 * @property {Array<{
 *   host: string,
 *   appearances: number,
 *   sourceUrls: number,
 *   citedUrls: number,
 *   citationRate: number | null,
 *   fetchCalls: number,
 *   fetchFailed: number,
 *   fetchSuccessRate: number | null,
 *   avgFetchMs: number | null,
 *   lastSeen: string | null,
 * }>} hosts
 * @property {{ writes?: number, failures?: number, dropped?: number, rotations?: number, file?: string }} [writer] -
 *   audit-writer health, when the host exposes it
 */

/** Date fields used for the `YYYY-MM-DD` day key. */
/** @type {Intl.DateTimeFormatOptions} */
const DAY_OPTIONS = { year: 'numeric', month: '2-digit', day: '2-digit' }

/** Terms are split on whitespace and common CJK / ASCII punctuation. */
const TERM_SPLIT =
  /[\s,，。、;；:：/|·\-—–_"'“”‘’()（）\[\]{}<>《》!?！？]+/u

/** CJK code points that benefit from word segmentation instead of whitespace splitting. */
const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u

/** Common Chinese function words that add no signal to a keyword ranking. */
/** @type {Set<string>} */
const CJK_STOPWORDS = new Set([
  '一个',
  '一些',
  '一种',
  '一直',
  '什么',
  '今天',
  '今年',
  '他们',
  '你们',
  '其中',
  '哪些',
  '哪个',
  '多少',
  '如何',
  '如果',
  '对于',
  '已经',
  '怎么',
  '怎样',
  '所以',
  '所有',
  '这个',
  '这些',
  '这样',
  '这种',
  '那个',
  '那些',
  '那样',
  '那种',
  '那么',
  '还是',
  '通过',
  '非常',
  '需要',
  '为什么',
  '以及',
  '但是',
  '而且',
  '关于',
  '可以',
  '可能',
  '因为',
  '或者',
  '我们',
  '是否',
  '比较',
  '目前',
  '现在',
  '相关',
  '基于',
  '使用',
  '进行',
  '没有',
  '自己',
  '大家',
  '时候',
  '很多',
  '更多',
])

/** Single CJK characters that should never be merged into a word. */
/** @type {Set<string>} */
const CJK_SINGLE_STOPWORDS = new Set([
  '的',
  '了',
  '和',
  '是',
  '在',
  '有',
  '与',
  '及',
  '或',
  '等',
  '就',
  '都',
  '而',
  '也',
  '很',
  '把',
  '被',
  '让',
  '向',
  '从',
  '对',
  '为',
  '以',
  '于',
  '中',
  '上',
  '下',
  '个',
  '这',
  '那',
  '哪',
  '什',
  '么',
  '吗',
  '呢',
  '吧',
  '啊',
  '我',
  '你',
  '他',
  '她',
  '它',
  '们',
  '不',
  '没',
  '会',
  '能',
  '要',
  '可',
  '请',
  '并',
  '其',
  '之',
  '此',
])

/** Lazily built word segmenter; null when the runtime lacks Intl.Segmenter. */
/** @type {Intl.Segmenter | null | undefined} */
let wordSegmenter

/** Very common English words that add no signal to a keyword ranking. */
/** @type {Set<string>} */
const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'but',
  'by',
  'for',
  'from',
  'had',
  'has',
  'have',
  'how',
  'in',
  'into',
  'is',
  'it',
  'its',
  'not',
  'of',
  'on',
  'or',
  'that',
  'the',
  'their',
  'then',
  'there',
  'these',
  'they',
  'this',
  'to',
  'was',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'with',
])

/** Result cache byte budget, an estimate over the retained maps. */
const CACHE_MAX_BYTES = 32 * 1024 * 1024

/** Incremental window states kept for append-only updates. */
const INCREMENTAL_MAX_ENTRIES = 3

/** Estimated byte budget for incremental windows. */
const INCREMENTAL_MAX_BYTES = 32 * 1024 * 1024

/** Worker cold-scan timeout; a timeout falls back to the main thread. */
const WORKER_TIMEOUT_MS = 15_000

/** @type {Map<string, { at: number, value: AggregateInput, bytes: number }>} */
const cache = new Map()

/** Estimated bytes retained by the result cache. */
let cacheBytes = 0

/** Concurrent misses for the same key share one aggregation pass. */
/** @type {Map<string, Promise<AggregateInput>>} */
const inFlight = new Map()

/**
 * Per-window incremental states. Each state carries one mutable ScanState plus
 * the byte offset already consumed from every file.
 * @typedef {object} IncrementalState
 * @property {string} timeZone
 * @property {number} days
 * @property {Map<string, { size: number, mtimeMs: number, ino: number, offset: number }>} files
 * @property {ScanState} state
 * @property {number} bytes
 */

/** @type {Map<string, IncrementalState>} */
const incrementalCache = new Map()

/** Estimated bytes retained by incremental windows. */
let incrementalBytes = 0

/** Windows already prewarmed near local midnight. */
const prewarmKeys = new Set()

/** Sidecar suffix; shares the active log's directory and permissions. */
const PERSIST_SUFFIX = '.stats-index.json'

/** Debounce before writing a changed incremental window to disk. */
const PERSIST_DEBOUNCE_MS = 500

/** Windows already probed for a sidecar, keyed by active file + window. */
const persistentLoaded = new Set()

/** Pending sidecar writes, keyed by sidecar path. */
/** @type {Map<string, ReturnType<typeof setTimeout>>} */
const persistTimers = new Map()

/**
 * One aggregation runs per window at a time. Two requests with different file
 * signatures share the same incremental state, and folding both deltas into it
 * concurrently would count the appended records twice.
 * @type {Map<string, Promise<void>>}
 */
const windowLocks = new Map()

/** Granted aggregation slots; bounded by `STATS_MAX_CONCURRENT_SCANS`. */
let activeScanSlots = 0

/** Requests waiting for an aggregation slot. @type {Array<() => void>} */
const scanSlotWaiters = []

/** Last time a cache-bypassing scan actually started, for the refresh cooldown. */
let lastForcedRefreshAt = 0

/**
 * Run one task with exclusive access to a statistics window.
 * @template T
 * @param {string} key - window key.
 * @param {() => Promise<T>} task - work to serialize.
 * @returns {Promise<T>} the task's result.
 */
function withWindowLock(key, task) {
  const previous = windowLocks.get(key) ?? Promise.resolve()
  const run = previous.then(task, task)
  const gate = run.then(
    () => undefined,
    () => undefined,
  )
  windowLocks.set(key, gate)
  void gate.then(() => {
    if (windowLocks.get(key) === gate) windowLocks.delete(key)
  })
  return run
}

/**
 * Take an aggregation slot, waiting when the process is already saturating.
 * @returns {Promise<void>}
 */
function acquireScanSlot() {
  if (activeScanSlots < STATS_MAX_CONCURRENT_SCANS) {
    activeScanSlots += 1
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    scanSlotWaiters.push(resolve)
  })
}

/** Give an aggregation slot back, handing it straight to the next waiter. */
function releaseScanSlot() {
  const next = scanSlotWaiters.shift()
  if (next !== undefined) {
    next()
    return
  }
  activeScanSlots = Math.max(0, activeScanSlots - 1)
}

/** Host timezone, used when the browser sends none or an invalid one. */
/**
 * @returns {string}
 */
function hostTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/**
 * Validate a browser-supplied IANA timezone, falling back to the host zone.
 *
 * @param {unknown} value - raw `tz` query parameter.
 * @returns {string} a timezone accepted by `Intl.DateTimeFormat`.
 */
export function resolveTimeZone(value) {
  if (typeof value !== 'string' || value.trim() === '') return hostTimeZone()
  const candidate = value.trim()
  try {
    new Intl.DateTimeFormat('en-CA', { ...DAY_OPTIONS, timeZone: candidate }).format(0)
    return candidate
  } catch {
    return hostTimeZone()
  }
}

/** Two-digit zero padding. */
/**
 * @param {number} value
 * @returns {string}
 */
function pad2(value) {
  return value < 10 ? `0${value}` : String(value)
}

/** Build a formatter that maps an instant to a `YYYY-MM-DD` day in a zone. */
/**
 * @param {string} timeZone
 * @returns {(date: Date) => string}
 */
export function dayFormatter(timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', { ...DAY_OPTIONS, timeZone })
  return (/** @type {Date} */ date) => {
    let year = ''
    let month = ''
    let day = ''
    for (const part of formatter.formatToParts(date)) {
      if (part.type === 'year') year = part.value
      else if (part.type === 'month') month = part.value
      else if (part.type === 'day') day = part.value
    }
    return `${year}-${month}-${day}`
  }
}

/**
 * Continuous day labels ending at the current day in `timeZone`.
 *
 * Calendar arithmetic is done in UTC so a DST transition can never duplicate
 * or skip a label; only the starting "today" comes from the target zone.
 *
 * @param {string} timeZone - validated IANA zone.
 * @param {number} days - window length.
 * @param {number} now - epoch milliseconds.
 * @returns {string[]} oldest-first `YYYY-MM-DD` labels.
 */
export function buildDayWindow(timeZone, days, now) {
  const dayOf = dayFormatter(timeZone)
  const [year, month, day] = dayOf(new Date(now)).split('-').map(Number)
  /** @type {string[]} */
  const labels = []
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(year, month - 1, day - offset))
    labels.push(`${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`)
  }
  return labels
}

/**
 * Continuous day labels for an explicit inclusive local-date range.
 *
 * @param {string} from - `YYYY-MM-DD`.
 * @param {string} to - `YYYY-MM-DD`.
 * @returns {string[]} oldest-first labels, empty when either date is invalid.
 */
export function buildDayRange(from, to) {
  if (!isDayString(from) || !isDayString(to) || from > to) return []
  const [fromYear, fromMonth, fromDay] = from.split('-').map(Number)
  const [toYear, toMonth, toDay] = to.split('-').map(Number)
  const end = Date.UTC(toYear, toMonth - 1, toDay)
  /** @type {string[]} */
  const labels = []
  for (let time = Date.UTC(fromYear, fromMonth - 1, fromDay); time <= end; time += 86_400_000) {
    const date = new Date(time)
    labels.push(`${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`)
  }
  return labels
}

/**
 * Validate one strict `YYYY-MM-DD` calendar day.
 * @param {string} value
 * @returns {boolean}
 */
function isDayString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/** Clamp a raw `days` value into the accepted range. */
/**
 * @param {string | number | undefined} value
 * @returns {number}
 */
export function clampDays(value) {
  const parsed = Number.parseInt(/** @type {string} */ (value), 10)
  if (!Number.isFinite(parsed) || parsed <= 0) return STATS_DEFAULT_DAYS
  return Math.min(parsed, STATS_MAX_DAYS)
}

/** NFKC + trim + collapse internal whitespace. */
/**
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeQuery(value) {
  if (typeof value !== 'string') return ''
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ')
}

/**
 * Append one normalized term when it carries signal.
 *
 * @param {string} raw - candidate term.
 * @param {string[]} terms - output list.
 * @returns {void}
 */
function addTerm(raw, terms) {
  const term = raw.normalize('NFKC').toLowerCase()
  if (term.length < 2) return
  if (STOPWORDS.has(term) || CJK_STOPWORDS.has(term)) return
  terms.push(term)
}

/** Return a lazily created Chinese word segmenter, or null when unavailable. */
function cjkSegmenter() {
  if (wordSegmenter !== undefined) return wordSegmenter
  try {
    wordSegmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-Hans', { granularity: 'word' }) : null
  } catch {
    wordSegmenter = null
  }
  return wordSegmenter
}

/**
 * Segment one CJK-containing run into words.
 *
 * ICU dictionaries sometimes return two single-character words for a common
 * two-character term ("插" + "件"), so adjacent singleton CJK characters are
 * merged when neither is a function character. This keeps "插件开发" usable
 * without turning every character into a token.
 *
 * @param {string} raw - one punctuation/whitespace-delimited run.
 * @param {string[]} terms - output list.
 * @returns {void}
 */
function addCjkTerms(raw, terms) {
  const segmenter = cjkSegmenter()
  if (segmenter === null) {
    addTerm(raw, terms)
    return
  }
  /** @type {Array<{ text: string, wordLike: boolean }>} */
  const parts = []
  for (const part of segmenter.segment(raw)) {
    parts.push({ text: part.segment, wordLike: part.isWordLike !== false })
  }
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]
    if (!part.wordLike) continue
    const next = parts[index + 1]
    if (
      part.text.length === 1 &&
      CJK_PATTERN.test(part.text) &&
      !CJK_SINGLE_STOPWORDS.has(part.text) &&
      next !== undefined &&
      next.wordLike &&
      next.text.length === 1 &&
      CJK_PATTERN.test(next.text) &&
      !CJK_SINGLE_STOPWORDS.has(next.text)
    ) {
      addTerm(part.text + next.text, terms)
      index += 1
      continue
    }
    addTerm(part.text, terms)
  }
}

/**
 * Split a normalized query into simple terms.
 *
 * Latin text keeps the whitespace/punctuation split. Runs containing CJK use
 * Intl.Segmenter so Chinese phrases become words instead of one long term;
 * runtimes without Intl.Segmenter fall back to the old whole-run behaviour.
 *
 * @param {string} query - normalized query text.
 * @returns {string[]} lowercase terms, in order, duplicates preserved.
 */
export function splitTerms(query) {
  /** @type {string[]} */
  const terms = []
  for (const raw of query.split(TERM_SPLIT)) {
    if (raw === '') continue
    if (CJK_PATTERN.test(raw)) addCjkTerms(raw, terms)
    else addTerm(raw, terms)
  }
  return terms
}

/**
 * List the active log plus its rotated siblings, oldest first.
 *
 * Only names matching the writer's rotation suffix are considered, so
 * unrelated files in the log directory are never read.
 *
 * @param {string} activeFile - absolute active log path.
 * @returns {Promise<string[]>} existing log paths.
 */
export async function listLogFiles(activeFile) {
  if (typeof activeFile !== 'string' || activeFile === '') return []
  const directory = dirname(activeFile)
  const prefix = `${basename(activeFile)}.`
  /** @type {string[]} */
  let names
  try {
    names = await readdir(directory)
  } catch (error) {
    if (getErrorCode(error) !== 'ENOENT') throw error
    names = []
  }
  /** @type {Array<{ path: string, mtimeMs: number }>} */
  const found = []
  for (const name of names) {
    if (!name.startsWith(prefix)) continue
    if (!ROTATION_SUFFIX.test(name.slice(prefix.length))) continue
    found.push({ path: join(directory, name), mtimeMs: 0 })
  }
  found.push({ path: activeFile, mtimeMs: 0 })
  /** @type {Array<{ path: string, mtimeMs: number }>} */
  const files = []
  for (const entry of found) {
    try {
      const info = await stat(entry.path)
      if (!info.isFile()) continue
      files.push({ path: entry.path, mtimeMs: info.mtimeMs })
    } catch (error) {
      if (getErrorCode(error) !== 'ENOENT') throw error
    }
  }
  files.sort((left, right) => left.mtimeMs - right.mtimeMs || left.path.localeCompare(right.path))
  return files.map((entry) => entry.path)
}

/**
 * Add one keyword occurrence while enforcing the distinct-key cap.
 * @param {Map<string, KeywordEntry>} map
 * @param {string} key
 * @param {string} text
 * @param {number} weight
 * @param {KeywordState} state
 */
function addKeyword(map, key, text, weight, state) {
  const current = map.get(key)
  if (current !== undefined) {
    current.count += weight
    return
  }
  if (map.size >= state.maxKeywords) {
    state.overflow += 1
    return
  }
  map.set(key, { text, count: weight })
}

/**
 * Rank a keyword map and keep the requested top entries.
 *
 * `overflow` counts occurrences whose key was dropped once the distinct-key
 * cap was reached; `distinct` stays the number of keys actually retained, so
 * the panel never implies knowledge it does not have. A non-empty filter is
 * applied to the full retained map before ranking, so a keyword outside the
 * global top N is still reachable through search.
 *
 * @param {Map<string, KeywordEntry>} map
 * @param {number} total
 * @param {number} overflow
 * @param {number} top
 * @param {string} [filter] - lower-cased substring filter.
 * @returns {KeywordRanking}
 */
function rankKeywords(map, total, overflow, top, filter = '') {
  const entries =
    filter === ''
      ? [...map.values()]
      : [...map.values()].filter((entry) => entry.text.toLowerCase().includes(filter))
  const items = entries
    .sort(
      (left, right) =>
        right.count - left.count ||
        (left.text < right.text ? -1 : left.text > right.text ? 1 : 0),
    )
    .slice(0, top)
  const filteredTotal =
    filter === '' ? total : entries.reduce((sum, entry) => sum + entry.count, 0)
  return { total: filteredTotal, distinct: entries.length, overflow, items }
}

/**
 * Prefer the dispatch-only duration when available; older records only have
 * the pre-execute-to-result total.
 * @param {Record<string, any>} record
 * @returns {number | undefined}
 */
function callDuration(record) {
  if (typeof record.executeMs === 'number' && Number.isFinite(record.executeMs) && record.executeMs >= 0) {
    return record.executeMs
  }
  if (typeof record.durationMs === 'number' && Number.isFinite(record.durationMs) && record.durationMs >= 0) {
    return record.durationMs
  }
  return undefined
}

/**
 * Keep the slowest calls for the drawer without retaining every call.
 *
 * The retained list is bounded by `STATS_DURATION_TOP`; when it is full the
 * fastest retained call is replaced, so the list always holds the slowest N
 * calls seen so far. Insertion is O(N) on a full list, which is cheap at
 * N = 200 and avoids a heap plus its ordering losses.
 *
 * @param {ScanState} state
 * @param {{ tool: string, ts: string, ms: number, label: string }} call
 * @returns {void}
 */
function retainDurationCall(state, call) {
  const calls = state.durationCalls
  if (calls.length < STATS_DURATION_TOP) {
    calls.push(call)
    return
  }
  let fastestIndex = 0
  for (let index = 1; index < calls.length; index += 1) {
    if (calls[index].ms < calls[fastestIndex].ms) fastestIndex = index
  }
  if (call.ms > calls[fastestIndex].ms) calls[fastestIndex] = call
}

/**
 * Record one call duration in the bounded reservoirs and the exact totals.
 *
 * @param {ScanState} state
 * @param {number} ms
 * @param {{ tool: string, ts: string, ms: number, label: string }} call
 * @returns {void}
 */
function addDurationSample(state, ms, call) {
  state.durationCount += 1
  state.durationSum += ms
  if (ms >= STATS_SLOW_CALL_MS) state.durationSlow += 1
  if (state.durations.length < STATS_DURATION_SAMPLES) state.durations.push(ms)
  retainDurationCall(state, call)
}

/**
 * Update a host's most recent activity timestamp.
 * @param {ScanState} state
 * @param {string} host
 * @param {string} ts
 * @returns {void}
 */
function touchHostLastSeen(state, host, ts) {
  if (host === '') return
  const at = Date.parse(ts)
  if (!Number.isFinite(at)) return
  const previous = state.hostLastSeen.get(host)
  if (previous === undefined || at > previous) state.hostLastSeen.set(host, at)
}

/**
 * Fold one in-window `web_fetch` record into the fetch counters. Fetch
 * metrics stay separate from search calls so the existing "search count"
 * meaning never changes.
 *
 * @param {Record<string, any>} record
 * @param {ScanState} state
 */
function foldFetch(record, state) {
  state.fetchMatched += 1
  const ts = typeof record.ts === 'string' ? record.ts : ''
  if (ts !== '' && (state.fetchEarliestTs === undefined || ts < state.fetchEarliestTs)) {
    state.fetchEarliestTs = ts
  }
  state.fetchCalls += 1
  const fetchUrl =
    typeof record.url === 'string' && record.url !== ''
      ? record.url
      : typeof record.finalUrl === 'string'
        ? record.finalUrl
        : ''
  if (fetchUrl !== '') {
    const current = state.fetchUrlMap.get(fetchUrl)
    if (current !== undefined) current.count += 1
    else if (state.fetchUrlMap.size < STATS_MAX_KEYWORDS) {
      state.fetchUrlMap.set(fetchUrl, { url: fetchUrl, count: 1 })
    }
  }
  if (record.ok === false) state.fetchFailed += 1
  if (record.truncated === true) state.fetchTruncated += 1
  const duration = callDuration(record)
  if (duration !== undefined) {
    addDurationSample(state, duration, {
      tool: record.tool,
      ts,
      ms: duration,
      label: typeof record.url === 'string' ? record.url.slice(0, 240) : '',
    })
  }

  const status = Number.isFinite(record.statusCode)
    ? String(record.statusCode)
    : record.ok === false
      ? 'error'
      : 'unknown'
  state.fetchStatuses.set(status, (state.fetchStatuses.get(status) ?? 0) + 1)

  const host = typeof record.url === 'string' ? hostOfUrl(record.url) : ''
  if (host !== '') {
    state.fetchHosts.set(host, (state.fetchHosts.get(host) ?? 0) + 1)
    touchHostLastSeen(state, host, ts)
    const detail =
      state.hostFetchDetail.get(host) ?? { calls: 0, failed: 0, ms: 0, timed: 0, lastSeen: 0 }
    detail.calls += 1
    if (record.ok === false) detail.failed += 1
    if (duration !== undefined) {
      detail.ms += duration
      detail.timed += 1
    }
    const at = Date.parse(ts)
    if (Number.isFinite(at) && at > detail.lastSeen) detail.lastSeen = at
    state.hostFetchDetail.set(host, detail)
  }

  if (record.ok === false) {
    const code =
      typeof record.error?.code === 'string' && record.error.code !== ''
        ? record.error.code
        : typeof record.error?.name === 'string' && record.error.name !== ''
          ? record.error.name
          : 'unknown'
    state.fetchErrors.set(code, (state.fetchErrors.get(code) ?? 0) + 1)
  }
}

/**
 * Fold one turn summary into the latest per-session citation state.
 * @param {Record<string, any>} record
 * @param {ScanState} state
 */
function foldTurnSummary(record, state) {
  state.turnSummaries += 1
  const ts = typeof record.ts === 'string' ? record.ts : ''
  const sessionId = typeof record.sessionId === 'string' ? record.sessionId : ''
  if (sessionId === '') return
  const turn = Number.isInteger(record.turn) ? record.turn : 0
  const turnCited = Number.isFinite(record.cited) ? record.cited : 0
  const turnReturned = Number.isFinite(record.returned) ? record.returned : 0
  state.turnCited += turnCited
  state.turnReturned += turnReturned
  if (Array.isArray(record.sourceKeys)) {
    for (const key of record.sourceKeys) {
      if (typeof key === 'string' && key !== '' && state.windowSourceKeys.size < 5000) {
        state.windowSourceKeys.add(key)
        touchHostLastSeen(state, hostOfUrl(key), ts)
      }
    }
  }
  if (Array.isArray(record.citedKeys)) {
    for (const key of record.citedKeys) {
      if (typeof key === 'string' && key !== '' && state.windowCitedKeys.size < 5000) {
        state.windowCitedKeys.add(key)
        touchHostLastSeen(state, hostOfUrl(key), ts)
      }
    }
  }
  let cited = 0
  if (Number.isFinite(record.sessionCited)) cited = record.sessionCited
  else if (Number.isFinite(record.cited)) cited = record.cited
  let returned = 0
  if (Number.isFinite(record.sessionReturned)) returned = record.sessionReturned
  else if (Number.isFinite(record.returned)) returned = record.returned
  const existing = state.citationSessions.get(sessionId)
  if (existing === undefined || turn >= existing.turn) {
    state.citationSessions.set(sessionId, { turn, cited, returned })
  }
}

/**
 * Fold one parsed JSONL record into a scan state.
 * @param {any} record
 * @param {ScanState} state
 * @returns {void}
 */
function foldRecord(record, state) {
  if (record === null || typeof record !== 'object') return
  if (record.tool !== 'web_search' && record.tool !== 'web_fetch' && record.tool !== 'turn') return
  const ts = typeof record.ts === 'string' ? record.ts : ''
  if (ts === '') return
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return
  if (state.earliestTs === undefined || ts < state.earliestTs) state.earliestTs = ts

  const day = state.dayOf(date)
  if (!state.daySet.has(day)) return
  if (record.tool === 'turn') {
    foldTurnSummary(record, state)
    return
  }
  if (record.tool === 'web_fetch') {
    foldFetch(record, state)
    return
  }
  state.matched += 1
  const bucket = state.buckets.get(day)
  if (bucket === undefined) return
  bucket.calls += 1
  state.totals.calls += 1
  // A failed call still belongs to a session, so it counts toward the
  // session metric even though it contributes no queries or sources.
  if (typeof record.sessionId === 'string' && record.sessionId !== '') {
    state.totals.sessions.add(record.sessionId)
    state.daySessions.get(day)?.add(record.sessionId)
  }
  const duration = callDuration(record)
  if (duration !== undefined) {
    const label = Array.isArray(record.queries)
      ? record.queries
          .filter((/** @type {unknown} */ query) => typeof query === 'string' && query.trim() !== '')
          .join(' · ')
          .slice(0, 240)
      : ''
    addDurationSample(state, duration, { tool: record.tool, ts, ms: duration, label })
  }
  if (record.truncated === true) state.searchTruncated += 1
  if (record.ok === false) {
    bucket.failedCalls += 1
    state.totals.failedCalls += 1
    return
  }

  const queries = []
  if (Array.isArray(record.queries)) {
    for (const query of record.queries) {
      const text = normalizeQuery(query)
      if (text !== '') queries.push(text)
    }
  }
  if (queries.length === 0) return

  const sources = Number.isFinite(record.sourceCount)
    ? record.sourceCount
    : Array.isArray(record.sources)
      ? record.sources.length
      : 0
  bucket.queries += queries.length
  bucket.sources += sources
  state.totals.queries += queries.length
  state.totals.sources += sources

  if (Array.isArray(record.sources)) {
    for (const source of record.sources) {
      if (source === null || typeof source !== 'object' || typeof source.url !== 'string') continue
      const host = hostOfUrl(source.url)
      if (host !== '') {
        state.sourceHosts.set(host, (state.sourceHosts.get(host) ?? 0) + 1)
        touchHostLastSeen(state, host, typeof record.ts === 'string' ? record.ts : '')
      }
    }
  }

  for (const text of queries) {
    addKeyword(state.queryMap, text.toLowerCase(), text, 1, state.queryState)
    state.queryOccurrences += 1
  }
}

/**
 * Read one JSONL file and fold its in-window `web_search`, `web_fetch`,
 * and turn-summary records.
 *
 * Returns the byte offset of the last complete line consumed. The caller seeds
 * the incremental state with that offset instead of re-stamping the file size
 * afterwards: bytes appended while this scan was running are then read by the
 * next delta instead of being silently marked as consumed.
 *
 * The scan stops at the size observed before reading and leaves any unterminated
 * tail line for the next delta, so a record can never be folded twice.
 *
 * @param {string} file
 * @param {ScanState} state
 * @returns {Promise<number | undefined>} consumed bytes, or undefined when unreadable.
 */
async function scanFile(file, state) {
  /** @type {ReturnType<typeof createReadStream> | undefined} */
  let stream
  let info
  try {
    info = await stat(file)
  } catch (error) {
    if (getErrorCode(error) !== 'ENOENT') state.unreadable += 1
    return undefined
  }
  if (!info.isFile()) return undefined
  const size = info.size
  if (size === 0) return 0
  let consumed = 0
  try {
    // The writer always terminates a record with a single `\n`, so a line's
    // UTF-8 byte length plus its terminator is its exact length on disk.
    stream = createReadStream(file, { encoding: 'utf8', end: size - 1 })
    const reader = createInterface({ input: stream, crlfDelay: Infinity })
    for await (const line of reader) {
      const bytes = Buffer.byteLength(line, 'utf8') + 1
      if (consumed + bytes > size) break
      consumed += bytes
      const trimmed = line.trim()
      if (trimmed === '') continue
      let record
      try {
        record = JSON.parse(trimmed)
      } catch {
        continue
      }
      foldRecord(record, state)
    }
  } catch {
    state.unreadable += 1
  } finally {
    if (stream !== undefined) stream.destroy()
  }
  return consumed
}

/**
 * Normalize a keyword filter from a route parameter.
 *
 * @param {unknown} value
 * @returns {string} trimmed, lower-cased filter capped at 200 characters.
 */
export function normalizeKeywordFilter(value) {
  if (typeof value !== 'string') return ''
  return value.trim().toLowerCase().slice(0, 200)
}

/**
 * Create an empty scan state for one time window.
 *
 * @param {string} timeZone
 * @param {string[]} labels
 * @param {number} maxKeywords
 * @returns {ScanState}
 */
function createScanState(timeZone, labels, maxKeywords) {
  const dayOf = dayFormatter(timeZone)
  /** @type {Map<string, DayBucket>} */
  const buckets = new Map(
    labels.map((day) => [
      day,
      { day, calls: 0, queries: 0, failedCalls: 0, sources: 0 },
    ]),
  )
  /** @type {Map<string, Set<string>>} */
  const daySessions = new Map(labels.map((day) => [day, new Set()]))
  return {
    dayOf,
    daySet: new Set(labels),
    buckets,
    daySessions,
    totals: { calls: 0, queries: 0, sessions: new Set(), failedCalls: 0, sources: 0 },
    queryMap: new Map(),
    queryState: { maxKeywords, overflow: 0 },
    queryOccurrences: 0,
    termTotal: 0,
    earliestTs: undefined,
    fetchEarliestTs: undefined,
    matched: 0,
    unreadable: 0,
    fetchCalls: 0,
    fetchFailed: 0,
    fetchTruncated: 0,
    fetchMatched: 0,
    fetchStatuses: new Map(),
    fetchHosts: new Map(),
    fetchErrors: new Map(),
    fetchUrlMap: new Map(),
    searchTruncated: 0,
    sourceHosts: new Map(),
    hostFetchDetail: new Map(),
    hostLastSeen: new Map(),
    durations: [],
    durationCalls: [],
    durationCount: 0,
    durationSum: 0,
    durationSlow: 0,
    turnSummaries: 0,
    turnCited: 0,
    turnReturned: 0,
    windowSourceKeys: new Set(),
    windowCitedKeys: new Set(),
    citationSessions: new Map(),
  }
}

/**
 * Project one scan state into the unfiltered aggregate.
 *
 * @param {ScanState} state
 * @param {number} fileCount
 * @param {{ timeZone: string, labels: string[], now: number }} meta
 * @returns {AggregateInput}
 */
function finalizeStatsState(state, fileCount, meta) {
  /** @type {Map<string, KeywordEntry>} */
  const termMap = new Map()
  const termState = { maxKeywords: state.queryState.maxKeywords, overflow: 0 }
  let termTotal = 0
  for (const entry of state.queryMap.values()) {
    for (const term of splitTerms(entry.text)) {
      addKeyword(termMap, term, term, entry.count, termState)
      termTotal += entry.count
    }
  }
  return {
    keywordFilter: '',
    timeZone: meta.timeZone,
    from: meta.labels[0],
    to: meta.labels[meta.labels.length - 1],
    now: meta.now,
    buckets: state.buckets,
    daySessions: state.daySessions,
    totals: state.totals,
    matched: state.matched,
    unreadable: state.unreadable,
    fileCount,
    earliestTs: state.earliestTs,
    fetchEarliestTs: state.fetchEarliestTs,
    dayOf: state.dayOf,
    queryMap: state.queryMap,
    queryTotal: state.queryOccurrences,
    queryState: state.queryState,
    termMap,
    termTotal,
    termState,
    fetchCalls: state.fetchCalls,
    fetchFailed: state.fetchFailed,
    fetchTruncated: state.fetchTruncated,
    fetchMatched: state.fetchMatched,
    fetchStatuses: state.fetchStatuses,
    fetchHosts: state.fetchHosts,
    fetchErrors: state.fetchErrors,
    fetchUrlMap: state.fetchUrlMap,
    searchTruncated: state.searchTruncated,
    sourceHosts: state.sourceHosts,
    hostFetchDetail: state.hostFetchDetail,
    hostLastSeen: state.hostLastSeen,
    durations: state.durations,
    durationCalls: state.durationCalls,
    durationCount: state.durationCount,
    durationSum: state.durationSum,
    durationSlow: state.durationSlow,
    turnSummaries: state.turnSummaries,
    turnCited: state.turnCited,
    turnReturned: state.turnReturned,
    windowSourceKeys: state.windowSourceKeys,
    windowCitedKeys: state.windowCitedKeys,
    citationSessions: state.citationSessions,
  }
}

/**
 * Exact sample count for an aggregate, falling back to the retained samples for
 * cores produced before the bounded reservoirs existed.
 * @param {any} core
 * @returns {number}
 */
function readDurationCount(core) {
  if (typeof core.durationCount === 'number' && Number.isFinite(core.durationCount)) return core.durationCount
  return Array.isArray(core.durations) ? core.durations.length : 0
}

/**
 * Exact sample sum for an aggregate, with the same legacy fallback.
 * @param {any} core
 * @returns {number}
 */
function readDurationSum(core) {
  if (typeof core.durationSum === 'number' && Number.isFinite(core.durationSum)) return core.durationSum
  if (!Array.isArray(core.durations)) return 0
  let sum = 0
  for (const value of core.durations) if (Number.isFinite(value)) sum += value
  return sum
}

/**
 * Exact slow-call count for an aggregate, with the same legacy fallback.
 * @param {any} core
 * @returns {number}
 */
function readDurationSlow(core) {
  if (typeof core.durationSlow === 'number' && Number.isFinite(core.durationSlow)) return core.durationSlow
  if (!Array.isArray(core.durations)) return 0
  let slow = 0
  for (const value of core.durations) if (Number.isFinite(value) && value >= STATS_SLOW_CALL_MS) slow += 1
  return slow
}

/**
 * Rehydrate an aggregate into a mutable scan state for incremental folds.
 *
 * @param {AggregateInput} core
 * @returns {ScanState}
 */
function stateFromCore(core) {
  return {
    dayOf: dayFormatter(core.timeZone),
    daySet: new Set(core.buckets.keys()),
    buckets: core.buckets,
    daySessions: core.daySessions,
    totals: core.totals,
    queryMap: core.queryMap,
    queryState: core.queryState,
    queryOccurrences: core.queryTotal,
    termTotal: 0,
    earliestTs: core.earliestTs,
    fetchEarliestTs: core.fetchEarliestTs,
    matched: core.matched,
    unreadable: core.unreadable,
    fetchCalls: core.fetchCalls,
    fetchFailed: core.fetchFailed,
    fetchTruncated: core.fetchTruncated,
    fetchMatched: core.fetchMatched,
    fetchStatuses: core.fetchStatuses,
    fetchHosts: core.fetchHosts,
    fetchErrors: core.fetchErrors,
    fetchUrlMap: core.fetchUrlMap ?? new Map(),
    searchTruncated: core.searchTruncated,
    sourceHosts: core.sourceHosts,
    hostFetchDetail: core.hostFetchDetail ?? new Map(),
    hostLastSeen: core.hostLastSeen ?? new Map(),
    durations: core.durations,
    durationCalls: core.durationCalls,
    durationCount: readDurationCount(core),
    durationSum: readDurationSum(core),
    durationSlow: readDurationSlow(core),
    turnSummaries: core.turnSummaries,
    turnCited: core.turnCited,
    turnReturned: core.turnReturned,
    windowSourceKeys: core.windowSourceKeys,
    windowCitedKeys: core.windowCitedKeys,
    citationSessions: core.citationSessions,
  }
}

/**
 * Merge one delta aggregate into a mutable scan state.
 * Used by the worker delta path and by the main-thread fallback.
 *
 * @param {ScanState} state
 * @param {AggregateInput} core
 * @returns {void}
 */
function mergeCoreIntoState(state, core) {
  for (const [day, bucket] of core.buckets) {
    const target = state.buckets.get(day)
    if (target === undefined) continue
    target.calls += bucket.calls
    target.queries += bucket.queries
    target.failedCalls += bucket.failedCalls
    target.sources += bucket.sources
  }
  for (const [day, sessions] of core.daySessions) {
    const target = state.daySessions.get(day)
    if (target === undefined) continue
    for (const session of sessions) target.add(session)
  }
  state.totals.calls += core.totals.calls
  state.totals.queries += core.totals.queries
  state.totals.failedCalls += core.totals.failedCalls
  state.totals.sources += core.totals.sources
  for (const session of core.totals.sessions) state.totals.sessions.add(session)
  for (const [text, entry] of core.queryMap) {
    addKeyword(state.queryMap, text, entry.text, entry.count, state.queryState)
  }
  state.queryState.overflow += core.queryState.overflow
  state.queryOccurrences += core.queryTotal
  state.matched += core.matched
  state.unreadable += core.unreadable
  if (core.earliestTs !== undefined && (state.earliestTs === undefined || core.earliestTs < state.earliestTs)) {
    state.earliestTs = core.earliestTs
  }
  if (
    core.fetchEarliestTs !== undefined &&
    (state.fetchEarliestTs === undefined || core.fetchEarliestTs < state.fetchEarliestTs)
  ) {
    state.fetchEarliestTs = core.fetchEarliestTs
  }
  state.fetchCalls += core.fetchCalls
  state.fetchFailed += core.fetchFailed
  state.fetchTruncated += core.fetchTruncated
  state.fetchMatched += core.fetchMatched
  for (const [key, count] of core.fetchStatuses) state.fetchStatuses.set(key, (state.fetchStatuses.get(key) ?? 0) + count)
  for (const [key, count] of core.fetchHosts) state.fetchHosts.set(key, (state.fetchHosts.get(key) ?? 0) + count)
  for (const [key, count] of core.fetchErrors) state.fetchErrors.set(key, (state.fetchErrors.get(key) ?? 0) + count)
  for (const [url, entry] of core.fetchUrlMap ?? []) {
    const existing = state.fetchUrlMap.get(url)
    if (existing !== undefined) existing.count += entry.count ?? 0
    else if (state.fetchUrlMap.size < STATS_MAX_KEYWORDS) {
      state.fetchUrlMap.set(url, { url: entry.url ?? url, count: entry.count ?? 0 })
    }
  }
  state.searchTruncated += core.searchTruncated
  for (const [host, count] of core.sourceHosts) state.sourceHosts.set(host, (state.sourceHosts.get(host) ?? 0) + count)
  for (const [host, detail] of core.hostFetchDetail ?? []) {
    const existing =
      state.hostFetchDetail.get(host) ?? { calls: 0, failed: 0, ms: 0, timed: 0, lastSeen: 0 }
    existing.calls += detail.calls ?? 0
    existing.failed += detail.failed ?? 0
    existing.ms += detail.ms ?? 0
    existing.timed += detail.timed ?? 0
    existing.lastSeen = Math.max(existing.lastSeen, detail.lastSeen ?? 0)
    state.hostFetchDetail.set(host, existing)
  }
  for (const [host, at] of core.hostLastSeen ?? []) {
    state.hostLastSeen.set(host, Math.max(state.hostLastSeen.get(host) ?? 0, at))
  }
  // Bounded merge: the reservoirs are capped, so a delta can never grow them
  // past the cap (and spreading a huge array would risk a stack overflow).
  state.durationCount += readDurationCount(core)
  state.durationSum += readDurationSum(core)
  state.durationSlow += readDurationSlow(core)
  for (const value of core.durations) {
    if (state.durations.length >= STATS_DURATION_SAMPLES) break
    if (Number.isFinite(value)) state.durations.push(value)
  }
  for (const call of core.durationCalls) retainDurationCall(state, call)
  state.turnSummaries += core.turnSummaries
  state.turnCited += core.turnCited
  state.turnReturned += core.turnReturned
  for (const key of core.windowSourceKeys) {
    if (state.windowSourceKeys.size < 5000) state.windowSourceKeys.add(key)
  }
  for (const key of core.windowCitedKeys) {
    if (state.windowCitedKeys.size < 5000) state.windowCitedKeys.add(key)
  }
  for (const [sessionId, entry] of core.citationSessions) {
    const existing = state.citationSessions.get(sessionId)
    if (existing === undefined || entry.turn >= existing.turn) state.citationSessions.set(sessionId, entry)
  }
}

/**
 * Fold every log file into the unfiltered aggregate behind the stats payload.
 *
 * The route caches this core by file signature and applies a keyword filter at
 * shape time, so changing `q` never rescans the log.
 *
 * @param {string[]} files - log paths, oldest first.
 * @param {{ days?: number, from?: string, to?: string, timeZone?: string, now?: number, maxKeywords?: number }} [options] -
 *   window (or explicit inclusive dates), timezone, clock, and the distinct-key cap (tests lower it).
 * @returns {Promise<AggregateInput>} unfiltered aggregate.
 */
export async function aggregateStatsCore(files, options = {}) {
  const days = clampDays(options.days ?? STATS_DEFAULT_DAYS)
  const timeZone = resolveTimeZone(options.timeZone)
  const now = typeof options.now === 'number' && Number.isFinite(options.now) ? options.now : Date.now()
  const maxKeywords =
    typeof options.maxKeywords === 'number' &&
    Number.isInteger(options.maxKeywords) &&
    options.maxKeywords > 0
      ? options.maxKeywords
      : STATS_MAX_KEYWORDS

  const range =
    typeof options.from === 'string' && typeof options.to === 'string'
      ? buildDayRange(options.from, options.to)
      : []
  const labels = range.length > 0 ? range : buildDayWindow(timeZone, days, now)
  const state = createScanState(timeZone, labels, maxKeywords)
  /** @type {Record<string, number>} */
  const scannedOffsets = {}
  for (const file of files) {
    const consumed = await scanFile(file, state)
    if (typeof consumed === 'number') scannedOffsets[file] = consumed
  }
  const core = finalizeStatsState(state, files.length, { timeZone, labels, now })
  // Consumed offsets travel with the aggregate so the route can seed its
  // incremental state without racing an append (see `seedIncremental`).
  core.scannedOffsets = scannedOffsets
  return core
}

/**
 * Rough retained size of one aggregate, used for the cache byte budget.
 * @param {AggregateInput} core
 * @returns {number}
 */
function estimateCoreBytes(core) {
  let bytes = 8192
  bytes += core.buckets.size * 96
  bytes += core.daySessions.size * 64
  bytes += (core.durations?.length ?? 0) * 8
  bytes += (core.durationCalls?.length ?? 0) * 128
  for (const call of core.durationCalls ?? []) bytes += Buffer.byteLength(String(call.label ?? ''), 'utf8')
  bytes += core.queryMap.size * 80
  bytes += core.termMap.size * 80
  bytes += core.fetchStatuses.size * 80
  bytes += core.fetchHosts.size * 80
  bytes += core.fetchErrors.size * 80
  bytes += (core.fetchUrlMap?.size ?? 0) * 80
  bytes += core.sourceHosts.size * 80
  bytes += (core.hostFetchDetail?.size ?? 0) * 96
  bytes += (core.hostLastSeen?.size ?? 0) * 48
  bytes += core.citationSessions.size * 96
  bytes += core.windowSourceKeys.size * 64
  bytes += core.windowCitedKeys.size * 64
  bytes += core.totals.sessions.size * 48
  for (const sessions of core.daySessions.values()) bytes += sessions.size * 32
  for (const entry of core.queryMap.values()) bytes += Buffer.byteLength(entry.text, 'utf8') + 48
  for (const entry of core.termMap.values()) bytes += Buffer.byteLength(entry.text, 'utf8') + 48
  return bytes
}

/** Read and fold only the complete lines appended since `offset`. */
/**
 * @param {string} file
 * @param {number} offset
 * @param {ScanState} state
 * @returns {Promise<{ size: number, mtimeMs: number, ino: number, offset: number } | undefined>}
 */
async function readIncrementalDelta(file, offset, state) {
  let info
  try {
    info = await stat(file)
  } catch {
    return undefined
  }
  if (!info.isFile() || info.size < offset) return undefined
  if (info.size === offset) {
    return { size: info.size, mtimeMs: info.mtimeMs, ino: info.ino ?? 0, offset }
  }
  /** @type {import('node:fs/promises').FileHandle | undefined} */
  let handle
  try {
    handle = await open(file, 'r')
    const length = info.size - offset
    const buffer = Buffer.allocUnsafe(length)
    let read = 0
    while (read < length) {
      const { bytesRead } = await handle.read(buffer, read, length - read, offset + read)
      if (bytesRead === 0) break
      read += bytesRead
    }
    const lastNewline = buffer.subarray(0, read).lastIndexOf(0x0a)
    if (lastNewline < 0) {
      return { size: info.size, mtimeMs: info.mtimeMs, ino: info.ino ?? 0, offset }
    }
    const lines = buffer.subarray(0, lastNewline).toString('utf8').split('\n')
    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed === '') continue
      let record
      try {
        record = JSON.parse(trimmed)
      } catch {
        continue
      }
      foldRecord(record, state)
    }
    return {
      size: info.size,
      mtimeMs: info.mtimeMs,
      ino: info.ino ?? 0,
      offset: offset + lastNewline + 1,
    }
  } catch {
    state.unreadable += 1
    return undefined
  } finally {
    if (handle !== undefined) {
      try {
        await handle.close()
      } catch {
        /* best effort */
      }
    }
  }
}

/**
 * Scan one file's appended bytes into a delta aggregate.
 * The worker uses this directly; the main thread uses it as a fallback.
 *
 * @param {string} file
 * @param {number} offset
 * @param {{ days?: number, from?: string, to?: string, timeZone?: string, now?: number, maxKeywords?: number }} [options]
 * @returns {Promise<{ core: AggregateInput, stamp: { size: number, mtimeMs: number, ino: number, offset: number } } | undefined>}
 */
export async function scanDeltaStatsCore(file, offset, options = {}) {
  const days = clampDays(options.days ?? STATS_DEFAULT_DAYS)
  const timeZone = resolveTimeZone(options.timeZone)
  const now = typeof options.now === 'number' && Number.isFinite(options.now) ? options.now : Date.now()
  const maxKeywords =
    typeof options.maxKeywords === 'number' &&
    Number.isInteger(options.maxKeywords) &&
    options.maxKeywords > 0
      ? options.maxKeywords
      : STATS_MAX_KEYWORDS
  const range =
    typeof options.from === 'string' && typeof options.to === 'string'
      ? buildDayRange(options.from, options.to)
      : []
  const labels = range.length > 0 ? range : buildDayWindow(timeZone, days, now)
  const state = createScanState(timeZone, labels, maxKeywords)
  const stamp = await readIncrementalDelta(file, offset, state)
  if (stamp === undefined) return undefined
  const core = finalizeStatsState(state, 1, { timeZone, labels, now })
  return { core, stamp }
}

/** Build a file stamp map for a cold incremental state. */
/**
 * @param {string[]} files
 * @returns {Promise<Map<string, { size: number, mtimeMs: number, ino: number, offset: number }>>}
 */
async function stampFiles(files) {
  /** @type {Map<string, { size: number, mtimeMs: number, ino: number, offset: number }>} */
  const stamps = new Map()
  for (const file of files) {
    try {
      const info = await stat(file)
      if (info.isFile()) {
        stamps.set(file, {
          size: info.size,
          mtimeMs: info.mtimeMs,
          ino: info.ino ?? 0,
          offset: info.size,
        })
      }
    } catch {
      /* a vanished file is handled on the next rebuild */
    }
  }
  return stamps
}

/** Serialize one incremental window into a JSON-safe sidecar value. */
/**
 * @param {string} windowKey
 * @param {IncrementalState} entry
 * @returns {Record<string, any>}
 */
function serializeIncremental(windowKey, entry) {
  return {
    v: 3,
    windowKey,
    timeZone: entry.timeZone,
    days: entry.days,
    files: [...entry.files.entries()],
    state: {
      buckets: [...entry.state.buckets.entries()],
      daySessions: [...entry.state.daySessions.entries()].map(([day, sessions]) => [
        day,
        [...sessions],
      ]),
      totals: { ...entry.state.totals, sessions: [...entry.state.totals.sessions] },
      queryMap: [...entry.state.queryMap.entries()].map(([key, value]) => [
        key,
        value.text,
        value.count,
      ]),
      queryState: entry.state.queryState,
      queryOccurrences: entry.state.queryOccurrences,
      earliestTs: entry.state.earliestTs,
      fetchEarliestTs: entry.state.fetchEarliestTs,
      matched: entry.state.matched,
      unreadable: entry.state.unreadable,
      fetchCalls: entry.state.fetchCalls,
      fetchFailed: entry.state.fetchFailed,
      fetchTruncated: entry.state.fetchTruncated,
      fetchMatched: entry.state.fetchMatched,
      fetchStatuses: [...entry.state.fetchStatuses.entries()],
      fetchHosts: [...entry.state.fetchHosts.entries()],
      fetchErrors: [...entry.state.fetchErrors.entries()],
      fetchUrlMap: [...entry.state.fetchUrlMap.entries()],
      searchTruncated: entry.state.searchTruncated,
      sourceHosts: [...entry.state.sourceHosts.entries()],
      hostFetchDetail: [...entry.state.hostFetchDetail.entries()],
      hostLastSeen: [...entry.state.hostLastSeen.entries()],
      durations: entry.state.durations,
      durationCalls: entry.state.durationCalls,
      durationCount: entry.state.durationCount,
      durationSum: entry.state.durationSum,
      durationSlow: entry.state.durationSlow,
      turnSummaries: entry.state.turnSummaries,
      turnCited: entry.state.turnCited,
      turnReturned: entry.state.turnReturned,
      windowSourceKeys: [...entry.state.windowSourceKeys],
      windowCitedKeys: [...entry.state.windowCitedKeys],
      citationSessions: [...entry.state.citationSessions.entries()],
    },
  }
}

/** Rehydrate one incremental window from a sidecar value. */
/**
 * @param {Record<string, any>} data
 * @param {string} windowKey
 * @returns {IncrementalState | undefined}
 */
function deserializeIncremental(data, windowKey) {
  if (data === null || typeof data !== 'object' || data.v !== 3 || data.windowKey !== windowKey) {
    return undefined
  }
  const raw = data.state
  if (raw === null || typeof raw !== 'object' || typeof data.timeZone !== 'string') return undefined
  const dayOf = dayFormatter(data.timeZone)
  const buckets = new Map(
    (/** @type {Array<[string, any]>} */ (Array.isArray(raw.buckets) ? raw.buckets : [])).map(
      ([day, bucket]) => [day, { ...bucket }],
    ),
  )
  const daySessions = new Map(
    (/** @type {Array<[string, string[]]>} */ (Array.isArray(raw.daySessions) ? raw.daySessions : [])).map(
      ([day, sessions]) => [day, new Set(Array.isArray(sessions) ? sessions : [])],
    ),
  )
  const totalsRaw = raw.totals ?? {}
  /** @type {ScanState} */
  const state = {
    dayOf,
    daySet: new Set(buckets.keys()),
    buckets,
    daySessions,
    totals: {
      calls: totalsRaw.calls ?? 0,
      queries: totalsRaw.queries ?? 0,
      failedCalls: totalsRaw.failedCalls ?? 0,
      sources: totalsRaw.sources ?? 0,
      sessions: new Set(Array.isArray(totalsRaw.sessions) ? totalsRaw.sessions : []),
    },
    queryMap: new Map(
      (/** @type {Array<[string, string, number]>} */ (Array.isArray(raw.queryMap) ? raw.queryMap : [])).map(
        ([key, text, count]) => [key, { text, count }],
      ),
    ),
    queryState: raw.queryState ?? { maxKeywords: STATS_MAX_KEYWORDS, overflow: 0 },
    queryOccurrences: raw.queryOccurrences ?? 0,
    termTotal: 0,
    earliestTs: raw.earliestTs,
    fetchEarliestTs: raw.fetchEarliestTs,
    matched: raw.matched ?? 0,
    unreadable: raw.unreadable ?? 0,
    fetchCalls: raw.fetchCalls ?? 0,
    fetchFailed: raw.fetchFailed ?? 0,
    fetchTruncated: raw.fetchTruncated ?? 0,
    fetchMatched: raw.fetchMatched ?? 0,
    fetchStatuses: new Map(Array.isArray(raw.fetchStatuses) ? raw.fetchStatuses : []),
    fetchHosts: new Map(Array.isArray(raw.fetchHosts) ? raw.fetchHosts : []),
    fetchErrors: new Map(Array.isArray(raw.fetchErrors) ? raw.fetchErrors : []),
    fetchUrlMap: new Map(Array.isArray(raw.fetchUrlMap) ? raw.fetchUrlMap : []),
    searchTruncated: raw.searchTruncated ?? 0,
    sourceHosts: new Map(Array.isArray(raw.sourceHosts) ? raw.sourceHosts : []),
    hostFetchDetail: new Map(Array.isArray(raw.hostFetchDetail) ? raw.hostFetchDetail : []),
    hostLastSeen: new Map(Array.isArray(raw.hostLastSeen) ? raw.hostLastSeen : []),
    durations: Array.isArray(raw.durations) ? raw.durations : [],
    durationCalls: Array.isArray(raw.durationCalls) ? raw.durationCalls : [],
    durationCount: readDurationCount(raw),
    durationSum: readDurationSum(raw),
    durationSlow: readDurationSlow(raw),
    turnSummaries: raw.turnSummaries ?? 0,
    turnCited: raw.turnCited ?? 0,
    turnReturned: raw.turnReturned ?? 0,
    windowSourceKeys: new Set(Array.isArray(raw.windowSourceKeys) ? raw.windowSourceKeys : []),
    windowCitedKeys: new Set(Array.isArray(raw.windowCitedKeys) ? raw.windowCitedKeys : []),
    citationSessions: new Map(Array.isArray(raw.citationSessions) ? raw.citationSessions : []),
  }
  const files = new Map(Array.isArray(data.files) ? data.files : [])
  return {
    timeZone: data.timeZone,
    days: data.days,
    files,
    state,
    bytes: 1024,
  }
}

/**
 * Load one window from the sidecar next to the active log.
 * @param {string} activeFile
 * @param {string} windowKey
 * @returns {Promise<IncrementalState | undefined>}
 */
async function loadPersistedIncremental(activeFile, windowKey) {
  try {
    const text = await readFile(activeFile + PERSIST_SUFFIX, 'utf8')
    const data = JSON.parse(text)
    const entry = deserializeIncremental(data, windowKey)
    if (entry !== undefined) entry.bytes = Math.max(1024, Math.ceil(text.length * 2))
    return entry
  } catch {
    return undefined
  }
}

/**
 * Debounced, atomic sidecar write for one incremental window.
 * @param {string} activeFile
 * @param {string} windowKey
 * @param {IncrementalState} entry
 * @returns {void}
 */
function schedulePersistIncremental(activeFile, windowKey, entry) {
  const path = activeFile + PERSIST_SUFFIX
  const pending = persistTimers.get(path)
  if (pending !== undefined) clearTimeout(pending)
  const timer = setTimeout(() => {
    persistTimers.delete(path)
    const temporary = path + '.' + process.pid + '.tmp'
    try {
      const body = JSON.stringify(serializeIncremental(windowKey, entry))
      void writeFile(temporary, body, { encoding: 'utf8', mode: 0o600 })
        .then(() => rename(temporary, path))
        .catch(() => {})
    } catch {
      /* persistence is best effort */
    }
  }, PERSIST_DEBOUNCE_MS)
  persistTimers.set(path, timer)
}

/** Seed or replace one incremental state from a cold aggregate. */
/**
 * @param {string} key
 * @param {AggregateInput} core
 * @param {string[]} files
 * @param {string} timeZone
 * @param {number} days
 * @returns {Promise<void>}
 */
async function seedIncremental(key, core, files, timeZone, days) {
  const state = stateFromCore(core)
  const stamps = await stampFiles(files)
  // Prefer the offsets the cold scan actually consumed: re-stamping the current
  // size would mark records appended during the scan as already folded and drop
  // them from every later delta.
  const scanned = core.scannedOffsets
  if (scanned !== undefined && typeof scanned === 'object') {
    for (const [file, offset] of Object.entries(scanned)) {
      const stamp = stamps.get(file)
      if (stamp === undefined) continue
      if (!Number.isInteger(offset) || offset < 0 || offset > stamp.size) continue
      stamp.offset = offset
    }
  }
  const bytes = estimateCoreBytes(core)
  const previous = incrementalCache.get(key)
  if (previous !== undefined) incrementalBytes -= previous.bytes
  incrementalCache.set(key, { timeZone, days, files: stamps, state, bytes })
  incrementalBytes += bytes
  trimIncremental()
}

/** Evict incremental windows beyond the entry or byte budget. */
function trimIncremental() {
  while (
    incrementalCache.size > INCREMENTAL_MAX_ENTRIES ||
    incrementalBytes > INCREMENTAL_MAX_BYTES
  ) {
    const oldest = incrementalCache.keys().next().value
    if (oldest === undefined) break
    const entry = incrementalCache.get(oldest)
    if (entry !== undefined) incrementalBytes -= entry.bytes
    incrementalCache.delete(oldest)
  }
}

/** Remove one incremental window and its byte accounting. */
/** @param {string} key */
function forgetIncremental(key) {
  const entry = incrementalCache.get(key)
  if (entry !== undefined) incrementalBytes -= entry.bytes
  incrementalCache.delete(key)
}

/**
 * Near local midnight, warm the next day's window so a long-lived panel does
 * not pay a cold scan immediately after the date rolls.
 *
 * @param {string} activeFile
 * @param {string[]} files
 * @param {number} days
 * @param {string} timeZone
 * @param {number} now
 * @returns {Promise<void>}
 */
async function prewarmNextWindow(activeFile, files, days, timeZone, now) {
  let hour
  try {
    hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone,
        hour: '2-digit',
        hour12: false,
      }).format(new Date(now)),
    )
  } catch {
    return
  }
  if (!Number.isFinite(hour) || hour < 23) return
  const futureNow = now + 24 * 60 * 60 * 1000
  const labels = buildDayWindow(timeZone, days, futureNow)
  const windowKey = `${days}|${timeZone}|${labels[0]}|${labels[labels.length - 1]}`
  if (prewarmKeys.has(windowKey) || incrementalCache.has(windowKey)) return
  prewarmKeys.add(windowKey)
  while (prewarmKeys.size > 10) {
    const oldest = prewarmKeys.values().next().value
    if (oldest === undefined) break
    prewarmKeys.delete(oldest)
  }
  const core = await runStatsCoreInWorker(files, { days, timeZone, now: futureNow })
  if (core === undefined) return
  await seedIncremental(windowKey, core, files, timeZone, days)
  // The sidecar only holds the current window; do not overwrite it here.
}

/** Update an incremental state from appended/new files, or fail for a rebuild. */
/**
 * @param {IncrementalState} entry
 * @param {string[]} files
 * @param {string} timeZone
 * @param {number} days
 * @param {string[]} labels
 * @param {number} now
 * @returns {Promise<AggregateInput | undefined>}
 */
async function updateIncremental(entry, files, timeZone, days, labels, now) {
  if (entry.timeZone !== timeZone || entry.days !== days) return undefined
  const seen = new Set()
  /** @type {Array<{ file: string, offset: number }>} */
  const jobs = []
  for (const file of files) {
    seen.add(file)
    const previous = entry.files.get(file)
    if (previous === undefined) {
      jobs.push({ file, offset: 0 })
      continue
    }
    let info
    try {
      info = await stat(file)
    } catch {
      return undefined
    }
    if (!info.isFile() || info.size < previous.offset || (info.ino ?? 0) !== previous.ino) {
      return undefined
    }
    if (info.size === previous.size && info.mtimeMs === previous.mtimeMs) continue
    if (info.size === previous.size) return undefined
    jobs.push({ file, offset: previous.offset })
  }
  for (const file of entry.files.keys()) {
    if (!seen.has(file)) return undefined
  }
  if (jobs.length > 0) {
    let deltas = await runStatsDeltaInWorker(jobs, { days, timeZone, now })
    if (deltas === undefined) {
      deltas = []
      for (const job of jobs) {
        const scanned = await scanDeltaStatsCore(job.file, job.offset, { days, timeZone, now })
        if (scanned === undefined) return undefined
        deltas.push(scanned)
      }
    }
    if (deltas.length !== jobs.length) return undefined
    for (let index = 0; index < jobs.length; index += 1) {
      const scanned = deltas[index]
      mergeCoreIntoState(entry.state, scanned.core)
      entry.files.set(jobs[index].file, scanned.stamp)
    }
  }
  const core = finalizeStatsState(entry.state, files.length, { timeZone, labels, now })
  const bytes = estimateCoreBytes(core)
  incrementalBytes += bytes - entry.bytes
  entry.bytes = bytes
  trimIncremental()
  return core
}

/** Run the cold aggregate in a worker, falling back when workers are unavailable. */
/**
 * @param {string[]} files
 * @param {{ days?: number, from?: string, to?: string, timeZone: string, now: number }} options
 * @returns {Promise<AggregateInput | undefined>}
 */
async function runStatsCoreInWorker(files, options) {
  /** @type {typeof import('node:worker_threads').Worker | undefined} */
  let Worker
  try {
    const workerThreads = await import('node:worker_threads')
    Worker = workerThreads.Worker
  } catch {
    return undefined
  }
  if (typeof Worker !== 'function') return undefined
  return await new Promise((resolve) => {
    let settled = false
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer
    /** @type {import('node:worker_threads').Worker | undefined} */
    let worker
    const finish = (/** @type {AggregateInput | undefined} */ value) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      try {
        worker?.terminate()
      } catch {
        /* best effort */
      }
      resolve(value)
    }
    try {
      worker = new Worker(new URL('./stats-worker.js', import.meta.url), {
        workerData: { files, options },
        execArgv: [],
      })
    } catch {
      finish(undefined)
      return
    }
    timer = setTimeout(() => finish(undefined), WORKER_TIMEOUT_MS)
    worker.once('message', (/** @type {any} */ message) => {
      if (message !== null && typeof message === 'object' && message.ok === true && message.core) {
        const core = /** @type {AggregateInput} */ (message.core)
        core.dayOf = dayFormatter(core.timeZone)
        finish(core)
      } else {
        finish(undefined)
      }
    })
    worker.once('error', () => finish(undefined))
    worker.once('exit', () => finish(undefined))
  })
}

/** Run appended-byte deltas in a worker; returns undefined on timeout/failure. */
/**
 * @param {Array<{ file: string, offset: number }>} jobs
 * @param {{ days: number, timeZone: string, now: number }} options
 * @returns {Promise<Array<{ core: AggregateInput, stamp: any }> | undefined>}
 */
async function runStatsDeltaInWorker(jobs, options) {
  if (jobs.length === 0) return []
  /** @type {typeof import('node:worker_threads').Worker | undefined} */
  let Worker
  try {
    const workerThreads = await import('node:worker_threads')
    Worker = workerThreads.Worker
  } catch {
    return undefined
  }
  if (typeof Worker !== 'function') return undefined
  return await new Promise((resolve) => {
    let settled = false
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer
    /** @type {import('node:worker_threads').Worker | undefined} */
    let worker
    const finish = (/** @type {any[] | undefined} */ value) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      try {
        worker?.terminate()
      } catch {
        /* best effort */
      }
      resolve(value)
    }
    try {
      worker = new Worker(new URL('./stats-worker.js', import.meta.url), {
        workerData: { mode: 'delta', jobs, options },
        execArgv: [],
      })
    } catch {
      finish(undefined)
      return
    }
    timer = setTimeout(() => finish(undefined), WORKER_TIMEOUT_MS)
    worker.once('message', (/** @type {any} */ message) => {
      if (message !== null && typeof message === 'object' && message.ok === true && Array.isArray(message.results)) {
        for (const result of message.results) {
          if (result?.core && typeof result.core.timeZone === 'string') {
            result.core.dayOf = dayFormatter(result.core.timeZone)
          }
        }
        finish(message.results)
      } else {
        finish(undefined)
      }
    })
    worker.once('error', () => finish(undefined))
    worker.once('exit', () => finish(undefined))
  })
}

/**
 * Fold every log file into the public statistics payload.
 *
 * @param {string[]} files - log paths, oldest first.
 * @param {{ days?: number, from?: string, to?: string, timeZone?: string, now?: number, maxKeywords?: number, keywordFilter?: string }} [options] -
 *   window (or explicit inclusive dates), timezone, clock, distinct-key cap (tests lower it), and an optional
 *   keyword filter applied to the full retained keyword table.
 * @returns {Promise<AggregateResult>} statistics payload.
 */
export async function aggregateLogs(files, options = {}) {
  const core = await aggregateStatsCore(files, options)
  return shapeResult({ ...core, keywordFilter: normalizeKeywordFilter(options.keywordFilter) })
}

/** Rank map entries by descending count, then ascending key. */
/**
 * @param {Map<string, number>} map
 * @param {number} limit
 * @returns {Array<[string, number]>}
 */
function rankCounts(map, limit) {
  return [...map.entries()]
    .sort(([leftKey, leftCount], [rightKey, rightCount]) => {
      return (
        rightCount - leftCount ||
        (leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0)
      )
    })
    .slice(0, limit)
}

/**
 * Summarize keys that appear more than once in a counted map.
 *
 * @param {Map<string, { count: number, text?: string, url?: string }>} map
 * @param {number} top
 * @param {(entry: { count: number, text?: string, url?: string }) => any} toItem
 * @returns {{ distinct: number, redundant: number, items: any[] }}
 */
function duplicateSummary(map, top, toItem) {
  const items = []
  let redundant = 0
  for (const entry of map.values()) {
    if (entry.count > 1) {
      redundant += entry.count - 1
      items.push(entry)
    }
  }
  items.sort(
    (left, right) =>
      right.count - left.count ||
      String(left.url ?? left.text).localeCompare(String(right.url ?? right.text)),
  )
  return { distinct: map.size, redundant, items: items.slice(0, top).map(toItem) }
}

/**
 * Summarize call durations from the bounded samples plus the exact counters.
 *
 * `samples` stays the true call count so the panel's numbers keep their meaning;
 * `retainedSamples` tells the UI how many observations back the percentiles.
 *
 * @param {number[]} values - retained duration samples (may be a reservoir).
 * @param {number} count - exact number of calls with a duration.
 * @param {number} sum - exact sum of those durations.
 * @param {number} slow - exact number of calls at or above the slow threshold.
 * @returns {{ samples: number, retainedSamples: number, avg: number, p50: number, p95: number, slowCalls: number, thresholdMs: number }}
 */
function durationSummary(values, count, sum, slow) {
  const samples = Number.isFinite(count) ? count : values.length
  if (values.length === 0 || samples === 0) {
    return {
      samples: 0,
      retainedSamples: 0,
      avg: 0,
      p50: 0,
      p95: 0,
      slowCalls: 0,
      thresholdMs: STATS_SLOW_CALL_MS,
    }
  }
  const sorted = [...values].sort((left, right) => left - right)
  const at = (/** @type {number} */ ratio) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))]
  const total = Number.isFinite(sum) ? sum : sorted.reduce((acc, value) => acc + value, 0)
  return {
    samples,
    retainedSamples: sorted.length,
    avg: Math.round(total / samples),
    p50: Math.round(at(0.5)),
    p95: Math.round(at(0.95)),
    slowCalls: Number.isFinite(slow) ? slow : sorted.filter((value) => value >= STATS_SLOW_CALL_MS).length,
    thresholdMs: STATS_SLOW_CALL_MS,
  }
}

/**
 * Aggregate per-domain source, citation and fetch health for the host tab.
 * @param {AggregateInput} result
 */
function shapeHosts(result) {
  /** @type {Map<string, any>} */
  const rows = new Map()
  /** @param {string} host */
  const ensure = (host) => {
    let row = rows.get(host)
    if (row === undefined) {
      row = { host, appearances: 0, sourceUrls: 0, citedUrls: 0, fetchCalls: 0, fetchFailed: 0, fetchMs: 0, fetchTimed: 0, lastSeen: 0 }
      rows.set(host, row)
    }
    return row
  }
  for (const [host, count] of result.sourceHosts ?? []) ensure(host).appearances += count
  for (const [host, count] of result.fetchHosts ?? []) ensure(host).fetchCalls += count
  for (const [host, detail] of result.hostFetchDetail ?? []) {
    const row = ensure(host)
    row.fetchFailed += detail.failed ?? 0
    row.fetchMs += detail.ms ?? 0
    row.fetchTimed += detail.timed ?? 0
    if ((detail.lastSeen ?? 0) > row.lastSeen) row.lastSeen = detail.lastSeen
  }
  for (const [host, at] of result.hostLastSeen ?? []) ensure(host).lastSeen = Math.max(ensure(host).lastSeen, at)
  for (const key of result.windowSourceKeys ?? []) {
    const host = hostOfUrl(key)
    if (host !== '') ensure(host).sourceUrls += 1
  }
  for (const key of result.windowCitedKeys ?? []) {
    const host = hostOfUrl(key)
    if (host !== '') ensure(host).citedUrls += 1
  }
  return [...rows.values()]
    .map((row) => ({
      host: row.host,
      appearances: row.appearances,
      sourceUrls: row.sourceUrls,
      citedUrls: row.citedUrls,
      citationRate: row.sourceUrls > 0 ? row.citedUrls / row.sourceUrls : null,
      fetchCalls: row.fetchCalls,
      fetchFailed: row.fetchFailed,
      fetchSuccessRate: row.fetchCalls > 0 ? (row.fetchCalls - row.fetchFailed) / row.fetchCalls : null,
      avgFetchMs: row.fetchTimed > 0 ? Math.round(row.fetchMs / row.fetchTimed) : null,
      lastSeen: row.lastSeen > 0 ? new Date(row.lastSeen).toISOString() : null,
    }))
    .sort(
      (left, right) =>
        right.appearances - left.appearances ||
        right.fetchCalls - left.fetchCalls ||
        (left.host < right.host ? -1 : left.host > right.host ? 1 : 0),
    )
}

/** @param {AggregateInput} result @returns {AggregateResult} */
function shapeResult(result) {
  const citationSessions = [...result.citationSessions.values()]
  const citationCited = citationSessions.reduce((sum, entry) => sum + entry.cited, 0)
  const citationReturned = citationSessions.reduce((sum, entry) => sum + entry.returned, 0)
  const hasWindowKeys = result.windowSourceKeys.size > 0 || result.windowCitedKeys.size > 0
  const windowCited = hasWindowKeys ? result.windowCitedKeys.size : result.turnCited
  const windowReturned = hasWindowKeys ? result.windowSourceKeys.size : result.turnReturned
  const duplicates = {
    queries: {
      total: result.queryTotal,
      ...duplicateSummary(result.queryMap, 10, (entry) => ({
        text: entry.text,
        count: entry.count,
      })),
    },
    fetches: {
      total: result.fetchCalls,
      ...duplicateSummary(result.fetchUrlMap ?? new Map(), 10, (entry) => ({
        url: entry.url,
        count: entry.count,
      })),
    },
  }
  return {
    keywordFilter: result.keywordFilter,
    timeZone: result.timeZone,
    from: result.from,
    to: result.to,
    generatedAt: new Date(result.now).toISOString(),
    coverage: {
      files: result.fileCount,
      unreadableFiles: result.unreadable,
      matchedRecords: result.matched,
      ...(result.earliestTs !== undefined
        ? { earliestDay: result.dayOf(new Date(result.earliestTs)) }
        : {}),
    },
    totals: {
      calls: result.totals.calls,
      queries: result.totals.queries,
      sessions: result.totals.sessions.size,
      failedCalls: result.totals.failedCalls,
      sources: result.totals.sources,
    },
    daily: [...result.buckets.values()].map((bucket) => ({
      day: bucket.day,
      calls: bucket.calls,
      queries: bucket.queries,
      sessions: result.daySessions.get(bucket.day)?.size ?? 0,
      failedCalls: bucket.failedCalls,
      sources: bucket.sources,
    })),
    keywords: {
      queries: rankKeywords(
        result.queryMap,
        result.queryTotal,
        result.queryState.overflow,
        STATS_TOP_KEYWORDS,
        result.keywordFilter,
      ),
      terms: rankKeywords(
        result.termMap,
        result.termTotal,
        result.termState.overflow,
        STATS_TOP_KEYWORDS,
        result.keywordFilter,
      ),
    },
    fetch: {
      calls: result.fetchCalls,
      failedCalls: result.fetchFailed,
      succeededCalls: result.fetchCalls - result.fetchFailed,
      failedRate: result.fetchCalls === 0 ? 0 : result.fetchFailed / result.fetchCalls,
      truncatedCalls: result.fetchTruncated,
      distinctHosts: result.fetchHosts.size,
      statuses: rankCounts(result.fetchStatuses, Number.MAX_SAFE_INTEGER).map(
        ([status, count]) => ({ status, count }),
      ),
      hosts: rankCounts(result.fetchHosts, STATS_TOP_HOSTS).map(([host, count]) => ({
        host,
        count,
      })),
      errors: rankCounts(result.fetchErrors, STATS_TOP_ERRORS).map(([code, count]) => ({
        code,
        count,
      })),
      coverage: {
        matchedRecords: result.fetchMatched,
        ...(result.fetchEarliestTs !== undefined
          ? { earliestDay: result.dayOf(new Date(result.fetchEarliestTs)) }
          : {}),
      },
    },
    hosts: shapeHosts(result),
    duplicates,
    quality: {
      funnel: {
        searches: result.totals.calls,
        sources: result.totals.sources,
        cited: windowCited,
        fetches: result.fetchCalls,
        fetchSucceeded: result.fetchCalls - result.fetchFailed,
      },
      avgSourcesPerSearch:
        result.totals.calls === 0 ? 0 : result.totals.sources / result.totals.calls,
      searchTruncatedCalls: result.searchTruncated,
      searchTruncatedRate:
        result.totals.calls === 0 ? 0 : result.searchTruncated / result.totals.calls,
      fetchCoverage: result.totals.calls === 0 ? 0 : result.fetchCalls / result.totals.calls,
      fetchSuccessRate:
        result.fetchCalls === 0 ? 0 : (result.fetchCalls - result.fetchFailed) / result.fetchCalls,
      sourceHosts: rankCounts(result.sourceHosts, STATS_TOP_SOURCE_HOSTS).map(([host, count]) => ({
        host,
        count,
      })),
      duration: /** @type {any} */ ({
        ...durationSummary(
          result.durations,
          readDurationCount(result),
          readDurationSum(result),
          readDurationSlow(result),
        ),
        calls: [...result.durationCalls].sort(
          (left, right) => right.ms - left.ms || left.ts.localeCompare(right.ts),
        ),
        callsTruncated: readDurationCount(result) > result.durationCalls.length,
      }),
      citation: {
        turns: result.turnSummaries,
        sessions: citationSessions.length,
        cited: citationCited,
        returned: citationReturned,
        rate:
          citationReturned === 0 ? 0 : Math.min(1, citationCited / citationReturned),
        window: {
          cited: windowCited,
          returned: windowReturned,
          rate: windowReturned === 0 ? 0 : Math.min(1, windowCited / windowReturned),
        },
      },
    },
  }
}

/**
 * Read one request query parameter as a decoded string.
 * @param {import('node:http').IncomingMessage} request
 * @param {string} name
 * @returns {string}
 */
function paramOf(request, name) {
  const url = request?.url ?? ''
  const index = url.indexOf('?')
  if (index < 0) return ''
  return new URLSearchParams(url.slice(index + 1)).get(name) ?? ''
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

/** Stable column order for the daily statistics CSV export. */
const STATS_CSV_COLUMNS = [
  'type',
  'from',
  'to',
  'time_zone',
  'day',
  'calls',
  'queries',
  'sessions',
  'failed_calls',
  'sources',
]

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
 * Flatten the window totals and daily buckets into a spreadsheet-friendly CSV.
 * The JSON snapshot remains the full-fidelity export.
 *
 * @param {Record<string, any>} value - shaped statistics result.
 * @returns {string}
 */
function statsCsv(value) {
  const totals = value.totals ?? {}
  const rows = [STATS_CSV_COLUMNS.join(',')]
  /** @param {string} type @param {string} day @param {Record<string, any>} bucket */
  const push = (type, day, bucket) => {
    rows.push(
      [
        type,
        value.from,
        value.to,
        value.timeZone,
        day,
        bucket.calls,
        bucket.queries,
        bucket.sessions,
        bucket.failedCalls,
        bucket.sources,
      ]
        .map(csvCell)
        .join(','),
    )
  }
  push('total', '', {
    calls: totals.calls,
    queries: totals.queries,
    sessions: totals.sessions,
    failedCalls: totals.failedCalls,
    sources: totals.sources,
  })
  for (const day of Array.isArray(value.daily) ? value.daily : []) {
    push('day', day.day, day)
  }
  // The BOM keeps Excel from decoding UTF-8 CJK text as the local codepage.
  return `\uFEFF${rows.join('\r\n')}\r\n`
}

/**
 * Build a cheap identity for the current log file set.
 *
 * Size and mtime catch appends and rotations; the inode also catches a file
 * replaced with the same size and millisecond timestamp (for example by a
 * backup restore). The file list itself is part of the key so adding a rotated
 * sibling always invalidates the result.
 *
 * @param {string[]} files
 * @returns {Promise<string>}
 */
async function signatureOf(files) {
  /** @type {string[]} */
  const parts = [String(files.length)]
  for (const file of files) {
    try {
      const info = await stat(file)
      parts.push(`${file}:${info.size}:${info.mtimeMs}:${info.ino ?? 0}`)
    } catch {
      parts.push(`${file}:missing`)
    }
  }
  return parts.join('|')
}

/** @param {string} key @param {AggregateInput} value */
function remember(key, value) {
  const bytes = estimateCoreBytes(value)
  const previous = cache.get(key)
  if (previous !== undefined) cacheBytes -= previous.bytes
  cache.set(key, { at: Date.now(), value, bytes })
  cacheBytes += bytes
  while (cache.size > CACHE_MAX_ENTRIES || cacheBytes > CACHE_MAX_BYTES) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    const entry = cache.get(oldest)
    if (entry !== undefined) cacheBytes -= entry.bytes
    cache.delete(oldest)
  }
}

/**
 * Answer one statistics request.
 *
 * @param {() => string} getFile - returns the current active log path.
 * @param {any} connection - the host's connection service.
 * @param {() => boolean} isEnabled - live master-switch getter.
 * @param {(() => Record<string, any> | undefined) | undefined} getWriterHealth - audit-writer counters.
 * @param {import('node:http').IncomingMessage} request - incoming request.
 * @param {import('node:http').ServerResponse} response - outgoing response.
 * @param {any} [peer] - Peer the web server admitted this request for.
 */
async function handleStats(getFile, connection, isEnabled, getWriterHealth, request, response, peer) {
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
  try {
    const days = clampDays(paramOf(request, 'days') || undefined)
    const timeZone = resolveTimeZone(paramOf(request, 'tz'))
    const keywordFilter = normalizeKeywordFilter(paramOf(request, 'q'))
    const rawFrom = paramOf(request, 'from').trim()
    const rawTo = paramOf(request, 'to').trim()
    let from = isDayString(rawFrom) ? rawFrom : ''
    let to = isDayString(rawTo) ? rawTo : ''
    if (rawFrom !== '' || rawTo !== '') {
      if (from === '' || to === '') {
        sendJson(response, 400, {
          ok: false,
          error: { code: 'INVALID_RANGE', message: 'from and to must both be valid YYYY-MM-DD dates' },
        })
        return
      }
      if (from > to) {
        const swap = from
        from = to
        to = swap
      }
      const length = buildDayRange(from, to).length
      if (length === 0 || length > STATS_MAX_DAYS) {
        sendJson(response, 400, {
          ok: false,
          error: { code: 'INVALID_RANGE', message: `range must be at most ${STATS_MAX_DAYS} days` },
        })
        return
      }
    }
    const customRange = from !== '' && to !== ''
    const format = paramOf(request, 'format').trim()
    if (format !== '' && format !== 'json' && format !== 'csv') {
      sendJson(response, 400, {
        ok: false,
        error: { code: 'INVALID_FORMAT', message: 'format must be json or csv' },
      })
      return
    }
    const activeFile = getFile()
    const files = await listLogFiles(activeFile)
    const signature = await signatureOf(files)
    const now = Date.now()
    const labels = customRange ? buildDayRange(from, to) : buildDayWindow(timeZone, days, now)
    const windowKey = customRange
      ? `range|${timeZone}|${from}|${to}`
      : `${days}|${timeZone}|${labels[0]}|${labels[labels.length - 1]}`
    const persistKey = activeFile + '|' + windowKey
    // The filter is applied after the scan: changing q reuses the same core.
    const key = `${windowKey}|${signature}`
    // A refresh bypasses the cache, but at most once per cooldown: a burst of
    // refreshed panels must not turn into a burst of full scans.
    const refresh =
      paramOf(request, 'refresh') === '1' && Date.now() - lastForcedRefreshAt >= STATS_REFRESH_COOLDOWN_MS
    const hit = cache.get(key)
    let core
    if (!refresh && hit !== undefined && Date.now() - hit.at < CACHE_TTL_MS) {
      core = hit.value
    } else {
      // A burst of identical requests shares one aggregation. Forced scans take
      // their own slot, so a refresh never silently returns a cached-path result.
      const flightKey = (refresh ? 'refresh|' : 'cached|') + key
      let pending = inFlight.get(flightKey)
      if (pending === undefined) {
        pending = (async () => {
          let result
          if (customRange) {
            await acquireScanSlot()
            try {
              result = await withWindowLock(windowKey, async () => {
                if (refresh) lastForcedRefreshAt = Date.now()
                const cold = await runStatsCoreInWorker(files, { from, to, timeZone, now })
                if (cold !== undefined) return cold
                return aggregateStatsCore(files, { from, to, timeZone, now })
              })
            } finally {
              releaseScanSlot()
            }
            remember(key, result)
            return result
          }
          if (!refresh && !incrementalCache.has(windowKey) && !persistentLoaded.has(persistKey)) {
            persistentLoaded.add(persistKey)
            const persisted = await loadPersistedIncremental(activeFile, windowKey)
            if (persisted !== undefined) {
              incrementalCache.set(windowKey, persisted)
              incrementalBytes += persisted.bytes
              trimIncremental()
            }
          }
          if (!refresh) {
            const incremental = incrementalCache.get(windowKey)
            if (incremental !== undefined) {
              try {
                // Serialize per window: two requests with different signatures
                // can reach the same incremental state, and folding both deltas
                // into it concurrently would count records twice. The state is
                // re-read inside the lock because the previous holder may have
                // replaced it (rebuild + reseed) while this request waited.
                result = await withWindowLock(windowKey, () => {
                  const current = incrementalCache.get(windowKey) ?? incremental
                  return updateIncremental(current, files, timeZone, days, labels, now)
                })
              } catch {
                result = undefined
              }
              if (result === undefined) forgetIncremental(windowKey)
            }
          }
          if (result === undefined) {
            // Bound cold scans and worker starts to one slot per window pair so
            // an unauthenticated burst (or an automated refresh loop) cannot
            // stack full scans; the request waits instead of failing.
            await acquireScanSlot()
            try {
              result = await withWindowLock(windowKey, async () => {
                if (refresh) lastForcedRefreshAt = Date.now()
                const cold = await runStatsCoreInWorker(files, { days, timeZone, now })
                if (cold !== undefined) return cold
                return aggregateStatsCore(files, { days, timeZone, now })
              })
            } finally {
              releaseScanSlot()
            }
            await seedIncremental(windowKey, result, files, timeZone, days)
          }
          const entry = incrementalCache.get(windowKey)
          if (entry !== undefined) schedulePersistIncremental(activeFile, windowKey, entry)
          remember(key, result)
          if (!refresh) {
            // Prewarming is a full scan too, so it waits for a slot instead of
            // quietly adding an unbounded scan next to the request that spawned it.
            void (async () => {
              await acquireScanSlot()
              try {
                await prewarmNextWindow(activeFile, files, days, timeZone, now)
              } catch {
                /* prewarming is an optimization only */
              } finally {
                releaseScanSlot()
              }
            })()
          }
          return result
        })()
          .finally(() => {
            inFlight.delete(flightKey)
          })
        inFlight.set(flightKey, pending)
      }
      core = await pending
    }
    const value = shapeResult({ ...core, keywordFilter })
    // Audit-log writers are best-effort; surfacing their counters turns a silent
    // gap in the log into something the panel can show.
    if (typeof getWriterHealth === 'function') {
      try {
        const health = getWriterHealth()
        if (health !== null && typeof health === 'object') value.writer = health
      } catch {
        /* health is advisory only */
      }
    }
    if (format === 'json') {
      // A snapshot is the bare statistics value, not the route envelope, so
      // it can be archived and compared directly.
      sendJson(response, 200, value, {
        'content-disposition': `attachment; filename="web-search-stats-${exportStamp()}.json"`,
        'x-content-type-options': 'nosniff',
      })
      return
    }
    if (format === 'csv') {
      if (isClosed(response)) return
      const body = statsCsv(value)
      response.writeHead(200, {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="web-search-stats-${exportStamp()}.csv"`,
        'cache-control': 'no-store',
        'content-length': Buffer.byteLength(body),
        'x-content-type-options': 'nosniff',
      })
      response.end(body)
      return
    }
    sendJson(response, 200, { ok: true, value })
  } catch (error) {
    sendJson(response, 200, {
      ok: false,
      error: {
        code: getErrorCode(error) ?? 'STATS_READ_ERROR',
        message: error instanceof Error ? error.message : String(error),
      },
    })
  }
}

/**
 * Install the statistics route when this composition owns a web server.
 *
 * @param {any} ctx - host plugin context.
 * @param {() => string} getFile - returns the current active log path.
 * @param {() => boolean} [isEnabled] - live master-switch getter.
 * @param {(() => { writes?: number, failures?: number, dropped?: number, rotations?: number, file?: string } | undefined)} [getWriterHealth] -
 *   optional audit-writer counter getter, surfaced in the payload.
 */
export function installStatsRoute(ctx, getFile, isEnabled = () => true, getWriterHealth) {
  if (typeof ctx?.inject !== 'function') return
  const getter = typeof getFile === 'function' ? getFile : () => ''
  ctx.inject(['webServer', 'connection'], (/** @type {any} */ scope) => {
    scope.effect(
      () =>
        scope.webServer.register({
          kind: 'exact',
          path: STATS_PATH,
          handler: (
            /** @type {import('node:http').IncomingMessage} */ request,
            /** @type {import('node:http').ServerResponse} */ response,
            /** @type {any} [peer] */ peer,
          ) => handleStats(getter, scope.connection, isEnabled, getWriterHealth, request, response, peer),
        }),
      'web-search-insights: stats route',
    )
  })
}
