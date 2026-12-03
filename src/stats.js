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
import { readdir, stat } from 'node:fs/promises'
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

/** Source hosts returned in the quality ranking. */
export const STATS_TOP_SOURCE_HOSTS = 20

/** Calls at or above this duration count as slow in the quality block. */
export const STATS_SLOW_CALL_MS = 3_000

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
 * @property {number} searchTruncated
 * @property {Map<string, number>} sourceHosts
 * @property {number[]} durations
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
 * @property {number} searchTruncated
 * @property {Map<string, number>} sourceHosts
 * @property {number[]} durations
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
 *   funnel: { searches: number, sources: number, fetches: number, fetchSucceeded: number },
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
 * }} quality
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

/** @type {Map<string, { at: number, value: AggregateResult }>} */
const cache = new Map()

/** Concurrent misses for the same key share one aggregation pass. */
/** @type {Map<string, Promise<AggregateResult>>} */
const inFlight = new Map()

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
  if (record.ok === false) state.fetchFailed += 1
  if (record.truncated === true) state.fetchTruncated += 1
  if (typeof record.durationMs === 'number' && Number.isFinite(record.durationMs) && record.durationMs >= 0) {
    state.durations.push(record.durationMs)
  }

  const status = Number.isFinite(record.statusCode)
    ? String(record.statusCode)
    : record.ok === false
      ? 'error'
      : 'unknown'
  state.fetchStatuses.set(status, (state.fetchStatuses.get(status) ?? 0) + 1)

  const host = typeof record.url === 'string' ? hostOfUrl(record.url) : ''
  if (host !== '') state.fetchHosts.set(host, (state.fetchHosts.get(host) ?? 0) + 1)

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
 * Read one JSONL file and fold its in-window `web_search` and `web_fetch`
 * records.
 * @param {string} file
 * @param {ScanState} state
 */
async function scanFile(file, state) {
  /** @type {ReturnType<typeof createReadStream> | undefined} */
  let stream
  try {
    await stat(file)
  } catch (error) {
    if (getErrorCode(error) !== 'ENOENT') state.unreadable += 1
    return
  }
  try {
    stream = createReadStream(file, { encoding: 'utf8' })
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
      if (record === null || typeof record !== 'object') continue
      if (record.tool !== 'web_search' && record.tool !== 'web_fetch') continue
      const ts = typeof record.ts === 'string' ? record.ts : ''
      if (ts === '') continue
      const date = new Date(ts)
      if (Number.isNaN(date.getTime())) continue
      if (state.earliestTs === undefined || ts < state.earliestTs) state.earliestTs = ts

      const day = state.dayOf(date)
      if (!state.daySet.has(day)) continue
      if (record.tool === 'web_fetch') {
        foldFetch(record, state)
        continue
      }
      state.matched += 1
      const bucket = state.buckets.get(day)
      if (bucket === undefined) continue
      bucket.calls += 1
      state.totals.calls += 1
      // A failed call still belongs to a session, so it counts toward the
      // session metric even though it contributes no queries or sources.
      if (typeof record.sessionId === 'string' && record.sessionId !== '') {
        state.totals.sessions.add(record.sessionId)
        state.daySessions.get(day)?.add(record.sessionId)
      }
      if (typeof record.durationMs === 'number' && Number.isFinite(record.durationMs) && record.durationMs >= 0) {
        state.durations.push(record.durationMs)
      }
      if (record.truncated === true) state.searchTruncated += 1
      if (record.ok === false) {
        bucket.failedCalls += 1
        state.totals.failedCalls += 1
        continue
      }

      const queries = []
      if (Array.isArray(record.queries)) {
        for (const query of record.queries) {
          const text = normalizeQuery(query)
          if (text !== '') queries.push(text)
        }
      }
      if (queries.length === 0) continue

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
          if (host !== '') state.sourceHosts.set(host, (state.sourceHosts.get(host) ?? 0) + 1)
        }
      }

      for (const text of queries) {
        addKeyword(state.queryMap, text.toLowerCase(), text, 1, state.queryState)
        state.queryOccurrences += 1
      }
    }
  } catch {
    state.unreadable += 1
  } finally {
    if (stream !== undefined) stream.destroy()
  }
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
 * Fold every log file into the statistics payload.
 *
 * @param {string[]} files - log paths, oldest first.
 * @param {{ days?: number, timeZone?: string, now?: number, maxKeywords?: number, keywordFilter?: string }} [options] -
 *   window, timezone, clock, distinct-key cap (tests lower it), and an optional
 *   keyword filter applied to the full retained keyword table.
 * @returns {Promise<ReturnType<typeof shapeResult>>} statistics payload.
 */
export async function aggregateLogs(files, options = {}) {
  const days = clampDays(options.days ?? STATS_DEFAULT_DAYS)
  const timeZone = resolveTimeZone(options.timeZone)
  const now = typeof options.now === 'number' && Number.isFinite(options.now) ? options.now : Date.now()
  const keywordFilter = normalizeKeywordFilter(options.keywordFilter)
  const maxKeywords =
    typeof options.maxKeywords === 'number' &&
    Number.isInteger(options.maxKeywords) &&
    options.maxKeywords > 0
      ? options.maxKeywords
      : STATS_MAX_KEYWORDS

  const dayOf = dayFormatter(timeZone)
  const labels = buildDayWindow(timeZone, days, now)
  /** @type {Map<string, DayBucket>} */
  const buckets = new Map(
    labels.map((day) => [
      day,
      { day, calls: 0, queries: 0, failedCalls: 0, sources: 0 },
    ]),
  )
  /** @type {Map<string, Set<string>>} */
  const daySessions = new Map(labels.map((day) => [day, new Set()]))

  /** @type {ScanState} */
  const state = {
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
    searchTruncated: 0,
    sourceHosts: new Map(),
    durations: [],
  }

  for (const file of files) await scanFile(file, state)

  // Terms are derived from the retained whole queries, weighted by how often
  // each query appeared, so one scan serves both modes.
  /** @type {Map<string, KeywordEntry>} */
  const termMap = new Map()
  const termState = { maxKeywords, overflow: 0 }
  for (const entry of state.queryMap.values()) {
    for (const term of splitTerms(entry.text)) {
      addKeyword(termMap, term, term, entry.count, termState)
      state.termTotal += entry.count
    }
  }

  return shapeResult({
    keywordFilter,
    timeZone,
    from: labels[0],
    to: labels[labels.length - 1],
    now,
    buckets,
    daySessions,
    totals: state.totals,
    matched: state.matched,
    unreadable: state.unreadable,
    fileCount: files.length,
    earliestTs: state.earliestTs,
    fetchEarliestTs: state.fetchEarliestTs,
    dayOf,
    queryMap: state.queryMap,
    queryTotal: state.queryOccurrences,
    queryState: state.queryState,
    termMap,
    termTotal: state.termTotal,
    termState,
    fetchCalls: state.fetchCalls,
    fetchFailed: state.fetchFailed,
    fetchTruncated: state.fetchTruncated,
    fetchMatched: state.fetchMatched,
    fetchStatuses: state.fetchStatuses,
    fetchHosts: state.fetchHosts,
    fetchErrors: state.fetchErrors,
    searchTruncated: state.searchTruncated,
    sourceHosts: state.sourceHosts,
    durations: state.durations,
  })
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
 * Summarize call durations without retaining the raw sample list.
 *
 * @param {number[]} values
 * @returns {{ samples: number, avg: number, p50: number, p95: number, slowCalls: number, thresholdMs: number }}
 */
function durationSummary(values) {
  if (values.length === 0) {
    return { samples: 0, avg: 0, p50: 0, p95: 0, slowCalls: 0, thresholdMs: STATS_SLOW_CALL_MS }
  }
  const sorted = [...values].sort((left, right) => left - right)
  const at = (/** @type {number} */ ratio) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))]
  const total = sorted.reduce((sum, value) => sum + value, 0)
  return {
    samples: sorted.length,
    avg: Math.round(total / sorted.length),
    p50: Math.round(at(0.5)),
    p95: Math.round(at(0.95)),
    slowCalls: sorted.filter((value) => value >= STATS_SLOW_CALL_MS).length,
    thresholdMs: STATS_SLOW_CALL_MS,
  }
}

/** @param {AggregateInput} result @returns {AggregateResult} */
function shapeResult(result) {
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
    quality: {
      funnel: {
        searches: result.totals.calls,
        sources: result.totals.sources,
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
      duration: durationSummary(result.durations),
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

/** @param {string} key @param {AggregateResult} value */
function remember(key, value) {
  cache.set(key, { at: Date.now(), value })
  while (cache.size > CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
}

/**
 * Answer one statistics request.
 *
 * @param {() => string} getFile - returns the current active log path.
 * @param {any} connection - the host's connection service.
 * @param {() => boolean} isEnabled - live master-switch getter.
 * @param {import('node:http').IncomingMessage} request - incoming request.
 * @param {import('node:http').ServerResponse} response - outgoing response.
 */
async function handleStats(getFile, connection, isEnabled, request, response) {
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
  try {
    const days = clampDays(paramOf(request, 'days') || undefined)
    const timeZone = resolveTimeZone(paramOf(request, 'tz'))
    const keywordFilter = normalizeKeywordFilter(paramOf(request, 'q'))
    const refresh = paramOf(request, 'refresh') === '1'
    const format = paramOf(request, 'format').trim()
    if (format !== '' && format !== 'json') {
      sendJson(response, 400, {
        ok: false,
        error: { code: 'INVALID_FORMAT', message: 'format must be json' },
      })
      return
    }
    const files = await listLogFiles(getFile())
    const signature = await signatureOf(files)
    const key = `${days}|${timeZone}|${keywordFilter}|${signature}`
    const hit = cache.get(key)
    let value
    if (!refresh && hit !== undefined && Date.now() - hit.at < CACHE_TTL_MS) {
      value = hit.value
    } else {
      // A burst of panels opening at once must not launch one full scan per
      // request. The first miss owns the work; the rest await the same result.
      let pending = inFlight.get(key)
      if (pending === undefined) {
        pending = aggregateLogs(files, { days, timeZone, keywordFilter })
          .then((result) => {
            remember(key, result)
            return result
          })
          .finally(() => {
            inFlight.delete(key)
          })
        inFlight.set(key, pending)
      }
      value = await pending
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
 */
export function installStatsRoute(ctx, getFile, isEnabled = () => true) {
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
          ) => handleStats(getter, scope.connection, isEnabled, request, response),
        }),
      'web-search-insights: stats route',
    )
  })
}
