/**
 * Type surface for dsh-web-search-insights.
 */
import type { Context } from '@deepseek-ai/cordis'
import type Schemastery from '@deepseek-ai/schemastery'

export declare const name: 'web-search-insights'

/** One JSONL entry appended by the plugin. */
export interface WebSearchLogRecord {
  v: 1
  /** ISO-8601 UTC time at which the tool call settled. */
  ts: string
  tool: 'web_search'
  callId: string
  rootCallId: string
  sessionId?: string
  provider?: string
  model?: string
  cwd?: string
  /** Wall-clock duration from pre-execute to result, in milliseconds. */
  durationMs?: number
  /** Time spent waiting for policy/approval before dispatch, when available. */
  queueMs?: number
  /** Dispatch-only duration from execute to result, when available. */
  executeMs?: number
  /** Turn number learned from committed session events. */
  turn?: number
  /** Search keywords, in call order. */
  queries: string[]
  /** Requested result limit, when the call supplied one. */
  maxResults?: number
  ok: boolean
  sourceCount?: number
  truncated?: boolean
  sources?: Array<{
    url: string
    title?: string
    publishedAt?: string
  }>
  error?: {
    message: string
    name?: string
    code?: string
  }
}

/** One JSONL entry written for a settled `web_fetch` call. */
export interface WebFetchLogRecord {
  v: 1
  ts: string
  tool: 'web_fetch'
  callId: string
  rootCallId: string
  sessionId?: string
  provider?: string
  model?: string
  cwd?: string
  /** Wall-clock duration from pre-execute to result, in milliseconds. */
  durationMs?: number
  /** Time spent waiting for policy/approval before dispatch, when available. */
  queueMs?: number
  /** Dispatch-only duration from execute to result, when available. */
  executeMs?: number
  /** Turn number learned from committed session events. */
  turn?: number
  /** Requested URL, normalized. */
  url: string
  /** Final URL after redirects, when it differs from `url`. */
  finalUrl?: string
  ok: boolean
  statusCode?: number
  truncated?: boolean
  /** Decoded body kind; content itself is never logged. */
  bodyKind?: 'html' | 'text'
  contentLength?: number
  error?: {
    message: string
    name?: string
    code?: string
  }
}

/** One turn summary written after `turn/end` for cross-session citation statistics. */
export interface TurnLogRecord {
  v: 1
  ts: string
  tool: 'turn'
  kind: 'turn'
  sessionId: string
  turn: number
  searches: number
  returned: number
  cited: number
  local: number
  fetches: number
  fetchFailed: number
  sourceKeys?: string[]
  citedKeys?: string[]
  sessionCited?: number
  sessionReturned?: number
}

export type WebInsightLogRecord = WebSearchLogRecord | WebFetchLogRecord | TurnLogRecord

export interface Config {
  enabled?: boolean
  /** Log directory; the plugin always writes `web-search.jsonl` inside it. */
  directory?: string
  /**
   * @deprecated Full log path from older profiles. Ignored when `directory` is
   * present.
   */
  file?: string
  recordErrors?: boolean
  /** Show the "quick search" conversation view (browser-side switch). */
  quickSearchView?: boolean
  /** Show the right-sidebar "search statistics" tab (browser-side switch). */
  statsPanel?: boolean
  /** Show the turn-tail entry for turns that only fetched pages (browser-side switch). */
  fetchEntry?: boolean
  /** Rotate the active log at this many MB; 0 disables rotation. */
  maxSizeMb?: number
  /** Rotated files to keep; 0 keeps all of them. */
  maxFiles?: number
  /** Delete rotated files older than this many days; 0 disables age cleanup. */
  retentionDays?: number
}

/** Runtime schema, absent when the optional peer dependency cannot be resolved. */
export declare const Config: Schemastery.Schema<Config> | undefined

export interface NormalizedConfig {
  enabled: boolean
  file: string
  recordErrors: boolean
  quickSearchView: boolean
  statsPanel: boolean
  fetchEntry: boolean
  maxSizeMb: number
  maxBytes: number
  maxFiles: number
  retentionDays: number
}

export declare function apply(ctx: Context, config?: Config): () => Promise<void>

export declare function normalizeQueries(queries: unknown): string[]

export interface BuildTiming {
  durationMs?: number
  queueMs?: number
  executeMs?: number
  turn?: number
}

export declare function buildRecord(
  exec: any,
  result: any,
  options: NormalizedConfig,
  timing?: BuildTiming,
): WebInsightLogRecord | undefined

export declare function buildTurnSummary(
  sessionId: string,
  turn: number,
  turnState: any,
  sessionTotals: any,
): TurnLogRecord | undefined

export interface JsonlWriterLogger {
  warn?: (message: string) => void
}

export interface JsonlWriterOptions {
  maxBytes?: number
  maxFiles?: number
  retentionDays?: number
}

/** Counters exposed by the audit writer, surfaced by the stats route. */
export interface JsonlWriterStats {
  /** Records appended successfully. */
  writes: number
  /** Every failed operation (append, serialize, rotate, fsync). */
  failures: number
  /** Records confirmed lost (serialization or append failure). */
  dropped: number
  /** Successful rotations. */
  rotations: number
  /** Current active log path. */
  file: string
}

export declare class JsonlWriter {
  constructor(file: string, logger?: JsonlWriterLogger, options?: JsonlWriterOptions)
  readonly file: string
  configure(options?: JsonlWriterOptions): void
  append(record: WebInsightLogRecord | Record<string, unknown>): void
  /** Counters for diagnostics. */
  stats(): JsonlWriterStats
  /** Wait for every queued append, including ones queued while waiting. */
  flush(): Promise<void>
  /** Flush, then ask the filesystem to persist the active file (best effort). */
  drain(): Promise<void>
}

export declare const webSearchInsightsDefinition: {
  readonly key: 'webSearchInsights'
  readonly stateVersion: 3
  stateSchema: { parse(value: unknown): unknown }
  init(header: unknown, inheritedEventCount: number): any
  apply(state: any, event: any): any
  wire: {
    viewSchema: { parse(value: unknown): unknown }
    view(state: any): any
  }
}

export declare const LOG_BROWSER_PATH: '/api/dsh-web-search-insights/logs'

export declare function installLogBrowserRoute(
  ctx: Context,
  getFile: () => string,
  isEnabled?: () => boolean,
): void

export interface QuickSearchRouteOptions {
  timeoutMs?: number
  maxConcurrent?: number
  /** Global token bucket; a positive capacity/window enables throttling. */
  rateLimit?: { capacity?: number; windowMs?: number }
}

export declare const QUICK_SEARCH_PATH: '/api/dsh-web-search-insights/quick-search'

export declare function installQuickSearchRoute(
  ctx: Context,
  options?: QuickSearchRouteOptions,
  isEnabled?: () => boolean,
): void

/** One day's counters in the statistics panel. */
export interface SearchStatsDay {
  day: string
  calls: number
  queries: number
  sessions: number
  failedCalls: number
  sources: number
}

/** One ranked keyword entry. */
export interface SearchStatsKeyword {
  text: string
  count: number
}

/** HTTP status bucket in the fetch statistics. */
export interface SearchStatsFetchStatus {
  status: string
  count: number
}

/** Source host bucket in the fetch statistics. */
export interface SearchStatsFetchHost {
  host: string
  count: number
}

/** Fetch error-code bucket in the fetch statistics. */
export interface SearchStatsFetchError {
  code: string
  count: number
}

/**
 * Aggregated `web_fetch` usage. Kept separate from the search totals so the
 * existing "search count" meaning never changes.
 */
export interface SearchStatsFetch {
  calls: number
  failedCalls: number
  succeededCalls: number
  failedRate: number
  truncatedCalls: number
  distinctHosts: number
  statuses: SearchStatsFetchStatus[]
  hosts: SearchStatsFetchHost[]
  errors: SearchStatsFetchError[]
  coverage: {
    matchedRecords: number
    earliestDay?: string
  }
}

/** Aggregated search usage returned by the stats route. */
export interface SearchStats {
  /** Lower-cased substring applied to the full keyword table, or ''. */
  keywordFilter: string
  timeZone: string
  from: string
  to: string
  generatedAt: string
  coverage: {
    files: number
    unreadableFiles: number
    matchedRecords: number
    earliestDay?: string
  }
  totals: {
    calls: number
    queries: number
    sessions: number
    failedCalls: number
    sources: number
  }
  daily: SearchStatsDay[]
  keywords: {
    queries: { total: number; distinct: number; overflow: number; items: SearchStatsKeyword[] }
    terms: { total: number; distinct: number; overflow: number; items: SearchStatsKeyword[] }
  }
  fetch: SearchStatsFetch
  quality: {
    funnel: {
      searches: number
      sources: number
      cited: number
      fetches: number
      fetchSucceeded: number
    }
    avgSourcesPerSearch: number
    searchTruncatedCalls: number
    searchTruncatedRate: number
    fetchCoverage: number
    fetchSuccessRate: number
    sourceHosts: SearchStatsFetchHost[]
    duration: {
      /** Exact number of calls that reported a duration. */
      samples: number
      /** Duration samples backing the percentiles (bounded reservoir). */
      retainedSamples: number
      avg: number
      p50: number
      p95: number
      slowCalls: number
      thresholdMs: number
      calls: Array<{ tool: string; ts: string; ms: number; label: string }>
      /** True when `calls` is capped and `samples` is larger. */
      callsTruncated: boolean
    }
    citation: {
      turns: number
      sessions: number
      cited: number
      returned: number
      rate: number
      window: {
        cited: number
        returned: number
        rate: number
      }
    }
  }
  /** Audit-writer health; present when the host exposes it. */
  writer?: JsonlWriterStats
}

export declare const STATS_PATH: '/api/dsh-web-search-insights/stats'

export declare function listLogFiles(activeFile: string): Promise<string[]>

export declare function normalizeKeywordFilter(value: unknown): string

export declare function aggregateLogs(
  files: string[],
  options?: {
    days?: number
    timeZone?: string
    now?: number
    maxKeywords?: number
    keywordFilter?: string
  },
): Promise<SearchStats>

export declare function installStatsRoute(
  ctx: Context,
  getFile: () => string,
  isEnabled?: () => boolean,
  getWriterHealth?: () => JsonlWriterStats | undefined,
): void
